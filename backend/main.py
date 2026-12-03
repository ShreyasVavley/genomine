import csv
import io
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from data.generate_genomic_data import (
    DEFAULT_CSV_PATH,
    DEFAULT_PARQUET_PATH,
    PHENOTYPES,
    generate_genomic_cohort,
)
from spark_engine.apriori_spark import load_transactions_df, run_distributed_apriori
from spark_engine.fpgrowth_benchmark import run_fpgrowth_benchmark
from spark_engine.spark_session import get_spark_session


DATA_DIR = Path(os.environ.get("GENOMINE_DATA_DIR", str(PROJECT_ROOT / "data")))


class GenerateDatasetRequest(BaseModel):
    num_samples: int = Field(default=15000, ge=500, le=150000)
    seed: int = Field(default=42, ge=0)


class MineRequest(BaseModel):
    min_support: float = Field(default=0.05, ge=0.01, le=0.50)
    min_confidence: float = Field(default=0.40, ge=0.05, le=0.99)
    min_lift: float = Field(default=1.20, ge=1.00, le=20.0)
    max_len: int = Field(default=4, ge=2, le=5)
    target_phenotype: str = Field(default="ALL")
    run_benchmark: bool = Field(default=True)


class AppState:
    spark: SparkSession | None = None
    active_parquet_path: str = DEFAULT_PARQUET_PATH
    active_csv_path: str = DEFAULT_CSV_PATH
    last_rules: list[dict[str, Any]] = []
    last_mine_response: dict[str, Any] | None = None


state = AppState()


def get_active_spark() -> SparkSession:
    if state.spark is None:
        state.spark = get_spark_session("GenoMineAPIServer")
    return state.spark


def compute_dataset_stats(spark: SparkSession, parquet_path: str, csv_path: str) -> dict[str, Any]:
    if not Path(parquet_path).exists():
        raise FileNotFoundError(f"Dataset not found at '{parquet_path}'.")

    pq_df = spark.read.parquet(parquet_path)
    total_tx = pq_df.count()
    unique_items = pq_df.select(F.explode("items").alias("item")).distinct().count()
    avg_len_row = pq_df.select(F.avg(F.size("items")).alias("avg_len")).collect()[0]
    avg_len = float(avg_len_row["avg_len"] or 0.0)
    sparsity = round(1.0 - (avg_len / max(unique_items, 1)), 4)

    if "Primary_Phenotype" in pq_df.columns:
        pheno_counts = [
            {"phenotype": str(r["Primary_Phenotype"]), "count": int(r["count"])}
            for r in pq_df.groupBy("Primary_Phenotype").count().orderBy(F.desc("count")).collect()
        ]
    else:
        pheno_counts = []

    preview_cols = [c for c in ("Sample_ID", "Primary_Phenotype", "items") if c in pq_df.columns]
    sample_preview = [
        {
            "Sample_ID": str(r["Sample_ID"]),
            "Primary_Phenotype": str(r["Primary_Phenotype"]) if "Primary_Phenotype" in preview_cols else "Custom",
            "items": list(r["items"]),
        }
        for r in pq_df.select(*preview_cols).limit(12).collect()
    ]

    top_items = [
        {
            "item": str(r["item"]),
            "count": int(r["count"]),
            "support_pct": round((int(r["count"]) / max(total_tx, 1)) * 100.0, 2),
        }
        for r in pq_df.select(F.explode("items").alias("item"))
        .groupBy("item")
        .count()
        .orderBy(F.desc("count"))
        .limit(15)
        .collect()
    ]

    return {
        "total_transactions": int(total_tx),
        "unique_items": int(unique_items),
        "avg_items_per_transaction": round(avg_len, 2),
        "sparsity": sparsity,
        "parquet_partitions": pq_df.rdd.getNumPartitions(),
        "parquet_path": parquet_path,
        "csv_path": csv_path,
        "phenotype_distribution": pheno_counts,
        "top_items": top_items,
        "available_phenotypes": ["ALL"] + [p["phenotype"] for p in pheno_counts if p["phenotype"] != "Custom"] or ["ALL"] + PHENOTYPES,
        "sample_preview": sample_preview,
    }


def build_network_graph(rules: list[dict[str, Any]], max_edges: int = 28) -> dict[str, Any]:
    top_rules = rules[:max_edges]
    node_scores: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []
    phenotype_set = set(PHENOTYPES)

    for idx, rule in enumerate(top_rules):
        ant = rule["antecedent_str"]
        cons = rule["consequent_str"]
        for item in rule["antecedent"] + rule["consequent"]:
            kind = "phenotype" if (item in phenotype_set or item.startswith("Subtype_")) else ("expression" if "_" in item else "mutation")
            if item not in node_scores:
                node_scores[item] = {"id": item, "label": item, "kind": kind, "max_lift": rule["lift"], "degree": 0}
            node_scores[item]["degree"] += 1
            node_scores[item]["max_lift"] = max(node_scores[item]["max_lift"], rule["lift"])

        for src in rule["antecedent"]:
            for dst in rule["consequent"]:
                edges.append(
                    {
                        "id": f"e_{idx}_{src}_{dst}",
                        "source": src,
                        "target": dst,
                        "rule_label": f"{ant} => {cons}",
                        "support": rule["support"],
                        "confidence": rule["confidence"],
                        "lift": rule["lift"],
                    }
                )

    unique_edges: dict[tuple[str, str], dict[str, Any]] = {}
    for e in edges:
        key = (e["source"], e["target"])
        if key not in unique_edges or e["lift"] > unique_edges[key]["lift"]:
            unique_edges[key] = e

    nodes = sorted(node_scores.values(), key=lambda n: (-n["degree"], -n["max_lift"]))
    return {
        "nodes": nodes[:24],
        "edges": sorted(unique_edges.values(), key=lambda e: -e["lift"])[:32],
    }


@asynccontextmanager
async def lifespan(_app: FastAPI):
    spark = get_active_spark()
    if not Path(state.active_parquet_path).exists():
        api_generate_dataset(GenerateDatasetRequest())
    yield
    if state.spark is not None:
        state.spark.stop()
        state.spark = None


app = FastAPI(
    title="GenoMine — Distributed Genomics Association Rule Mining Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    spark = get_active_spark()
    return {
        "status": "ok",
        "spark_active": spark is not None,
        "spark_threads": spark.sparkContext.defaultParallelism,
        "dataset_ready": Path(state.active_parquet_path).exists(),
        "active_parquet_path": state.active_parquet_path,
    }


@app.get("/api/dataset/stats")
def get_dataset_stats() -> dict[str, Any]:
    spark = get_active_spark()
    try:
        return compute_dataset_stats(spark, state.active_parquet_path, state.active_csv_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/dataset/preview")
def get_dataset_preview(
    limit: int = Query(default=50, ge=5, le=200),
    phenotype: str = Query(default="ALL"),
    search: str = Query(default=""),
) -> dict[str, Any]:
    if not Path(state.active_parquet_path).exists():
        raise HTTPException(status_code=404, detail="No active dataset found.")

    spark = get_active_spark()
    df = spark.read.parquet(state.active_parquet_path)
    if phenotype and phenotype != "ALL" and "Primary_Phenotype" in df.columns:
        df = df.filter(F.col("Primary_Phenotype") == phenotype)

    q = search.strip()
    if q:
        q_lower = q.lower()
        df = df.filter(
            F.lower(F.col("Sample_ID")).contains(q_lower)
            | F.exists(F.col("items"), lambda x: F.lower(x).contains(q_lower))
        )

    matched_count = df.count()
    cols = [c for c in ("Sample_ID", "Primary_Phenotype", "items") if c in df.columns]
    rows = [
        {
            "Sample_ID": str(r["Sample_ID"]),
            "Primary_Phenotype": str(r["Primary_Phenotype"]) if "Primary_Phenotype" in cols else "Custom",
            "items": list(r["items"]),
            "item_count": len(r["items"]),
        }
        for r in df.select(*cols).orderBy("Sample_ID").limit(limit).collect()
    ]
    return {"matched_count": int(matched_count), "returned_count": len(rows), "records": rows}


@app.get("/api/dataset/download")
def download_dataset_csv():
    csv_file = Path(state.active_csv_path)
    if not csv_file.exists():
        raise HTTPException(status_code=404, detail="Dataset CSV not found.")
    return StreamingResponse(
        open(csv_file, "rb"),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={csv_file.name}"},
    )


@app.post("/api/dataset/generate")
def api_generate_dataset(request: GenerateDatasetRequest) -> dict[str, Any]:
    spark = get_active_spark()
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    parquet_path = DEFAULT_PARQUET_PATH
    csv_path = DEFAULT_CSV_PATH

    import random
    import time
    from data.generate_genomic_data import _sample_patient_transaction

    t0 = time.perf_counter()
    rng = random.Random(request.seed)
    records = [_sample_patient_transaction(i, rng) for i in range(request.num_samples)]
    pd.DataFrame(
        [{"Sample_ID": sid, "Primary_Phenotype": pheno, "Items": "|".join(items)} for sid, pheno, items in records]
    ).to_csv(csv_path, index=False)

    spark_df = (
        spark.read.option("header", "true")
        .csv(csv_path)
        .withColumn("items", F.split(F.col("Items"), r"\|"))
        .select("Sample_ID", "Primary_Phenotype", "items")
        .repartition(4, "Primary_Phenotype")
    )
    spark_df.write.mode("overwrite").partitionBy("Primary_Phenotype").parquet(parquet_path)

    state.active_parquet_path = parquet_path
    state.active_csv_path = csv_path
    stats = compute_dataset_stats(spark, parquet_path, csv_path)
    stats["generation_time_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    stats["seed"] = request.seed
    return stats


@app.post("/api/dataset/upload")
async def api_upload_dataset(file: UploadFile = File(...)) -> dict[str, Any]:
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    filename = (file.filename or "uploaded.csv").lower()
    sep = "\t" if (filename.endswith(".tsv") or filename.endswith(".vcf")) else ","

    try:
        text = raw_bytes.decode("utf-8")
        lines = [ln for ln in text.splitlines() if not ln.startswith("##")]
        if not lines:
            raise ValueError("No data rows found after filtering metadata headers.")
        df = pd.read_csv(io.StringIO("\n".join(lines)), sep=sep)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse uploaded dataset: {exc}") from exc

    if df.empty or len(df.columns) < 2:
        raise HTTPException(status_code=400, detail="File must contain at least 2 columns (e.g. Sample_ID and Items or Gene_Mutation).")

    sample_col = "Sample_ID" if "Sample_ID" in df.columns else df.columns[0]
    if "Items" in df.columns or "items" in df.columns:
        items_col = "Items" if "Items" in df.columns else "items"
        norm_df = pd.DataFrame(
            {
                "Sample_ID": df[sample_col].astype(str),
                "Primary_Phenotype": df["Primary_Phenotype"].astype(str) if "Primary_Phenotype" in df.columns else "Custom_Cohort",
                "Items": df[items_col].astype(str).str.replace(",", "|", regex=False),
            }
        )
    else:
        mut_col = "Gene_Mutation" if "Gene_Mutation" in df.columns else df.columns[1]
        pheno_col = "Phenotype" if "Phenotype" in df.columns else None
        grouped: dict[str, set[str]] = {}
        primary_map: dict[str, str] = {}
        for _, row in df.iterrows():
            sid = str(row[sample_col]).strip()
            mut = str(row[mut_col]).strip()
            if not sid or not mut or mut == "nan":
                continue
            grouped.setdefault(sid, set()).add(mut)
            if pheno_col and str(row[pheno_col]).strip() not in ("", "nan"):
                ph = str(row[pheno_col]).strip()
                grouped[sid].add(ph)
                primary_map[sid] = ph
            else:
                primary_map.setdefault(sid, "Custom_Cohort")
        norm_df = pd.DataFrame(
            [
                {
                    "Sample_ID": sid,
                    "Primary_Phenotype": primary_map.get(sid, "Custom_Cohort"),
                    "Items": "|".join(sorted(vals)),
                }
                for sid, vals in grouped.items()
            ]
        )

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    custom_csv = str(DATA_DIR / "uploaded_cohort.csv")
    custom_parquet = str(DATA_DIR / "uploaded_cohort.parquet")
    norm_df.to_csv(custom_csv, index=False)

    spark = get_active_spark()
    spark_df = (
        spark.read.option("header", "true")
        .csv(custom_csv)
        .withColumn("items", F.split(F.col("Items"), r"\|"))
        .select("Sample_ID", "Primary_Phenotype", "items")
        .repartition(4, "Primary_Phenotype")
    )
    spark_df.write.mode("overwrite").partitionBy("Primary_Phenotype").parquet(custom_parquet)

    state.active_parquet_path = custom_parquet
    state.active_csv_path = custom_csv
    return compute_dataset_stats(spark, custom_parquet, custom_csv)


@app.post("/api/mine")
def api_mine_rules(request: MineRequest) -> dict[str, Any]:
    if not Path(state.active_parquet_path).exists():
        raise HTTPException(status_code=404, detail="No active genomic dataset found. Generate or upload a cohort first.")

    spark = get_active_spark()
    apriori_res = run_distributed_apriori(
        data_path=state.active_parquet_path,
        min_support=request.min_support,
        min_confidence=request.min_confidence,
        min_lift=request.min_lift,
        max_len=request.max_len,
        target_phenotype=request.target_phenotype,
        spark=spark,
    )

    benchmark_res: dict[str, Any] | None = None
    if request.run_benchmark:
        benchmark_res = run_fpgrowth_benchmark(
            data_path=state.active_parquet_path,
            min_support=request.min_support,
            min_confidence=request.min_confidence,
            min_lift=request.min_lift,
            max_len=request.max_len,
            target_phenotype=request.target_phenotype,
            spark=spark,
        )

    rules = apriori_res["rules"]
    state.last_rules = rules
    response = {
        "parameters": request.model_dump(),
        "rules": rules,
        "frequent_itemsets": apriori_res["frequent_itemsets"],
        "network_graph": build_network_graph(rules),
        "apriori_telemetry": apriori_res["telemetry"],
        "fpgrowth_benchmark": benchmark_res,
    }
    state.last_mine_response = response
    return response


@app.get("/api/export/rules")
def api_export_rules(format: Literal["csv", "json"] = Query(default="csv")):
    if not state.last_rules:
        raise HTTPException(status_code=404, detail="No mined rules available yet. Run POST /api/mine first.")

    if format == "json":
        payload = pd.DataFrame(state.last_rules).to_json(orient="records", indent=2)
        return StreamingResponse(
            io.BytesIO(payload.encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": "attachment; filename=genomine_rules.json"},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["Antecedent", "Consequent", "Support", "Support_Count", "Confidence", "Lift", "Conviction", "Itemset_Size"]
    )
    for r in state.last_rules:
        writer.writerow(
            [
                r["antecedent_str"],
                r["consequent_str"],
                r["support"],
                r["support_count"],
                r["confidence"],
                r["lift"],
                r["conviction"],
                r["itemset_size"],
            ]
        )

    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=genomine_rules.csv"},
    )


STATIC_OUT_DIR = PROJECT_ROOT / "frontend" / "out"
if STATIC_OUT_DIR.exists():
    app.mount("/", StaticFiles(directory=str(STATIC_OUT_DIR), html=True), name="frontend")
