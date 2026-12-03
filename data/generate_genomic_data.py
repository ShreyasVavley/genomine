import argparse
import os
import random
import sys
import time
from pathlib import Path
from typing import Any

import pandas as pd
from pyspark.sql import functions as F
from pyspark.sql.types import ArrayType, StringType, StructField, StructType

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from spark_engine.spark_session import get_spark_session


DEFAULT_SAMPLES = 15000
DEFAULT_SEED = 42
DATA_DIR = Path(os.environ.get("GENOMINE_DATA_DIR", str(PROJECT_ROOT / "data")))
DEFAULT_PARQUET_PATH = str(DATA_DIR / "cohort.parquet")
DEFAULT_CSV_PATH = str(DATA_DIR / "cohort.csv")

DRIVER_GENES = [
    "TP53", "BRCA1", "BRCA2", "KRAS", "EGFR", "PIK3CA", "BRAF", "PTEN", "APC", "MYC",
    "IDH1", "ALK", "RB1", "CDKN2A", "ATM", "CHEK2", "PALB2", "ERBB2", "MET", "RET",
    "ROS1", "NRAS", "HRAS", "SMAD4", "VHL", "NF1", "NF2", "FGFR1", "FGFR2", "FGFR3",
    "JAK2", "NOTCH1", "CTNNB1", "ARID1A", "STK11", "KEAP1", "FBXW7", "MLH1", "MSH2",
    "MSH6", "PMS2", "BRIP1", "RAD51C", "BAP1", "SF3B1", "NPM1", "FLT3", "DNMT3A",
    "TET2", "ASXL1", "TERT", "MDM2", "CCND1", "CDK4",
]

EXPRESSION_STATES = [
    "EGFR_UP", "TP53_LOSS", "MYC_AMP", "PTEN_LOSS", "HER2_UP", "BRCA1_DOWN",
    "KRAS_ACTIVE", "CDKN2A_LOSS", "PIK3CA_UP", "ALK_FUSION", "VEGF_UP", "MDM2_UP",
]

PHENOTYPES = [
    "Subtype_Basal",
    "Subtype_Luminal",
    "Subtype_HER2",
    "Subtype_MSI_High",
    "Drug_Resistant",
    "Metastatic",
    "Early_Stage",
]

ALL_BACKGROUND_GENOMIC_ITEMS = DRIVER_GENES + EXPRESSION_STATES


def _sample_patient_transaction(idx: int, rng: random.Random) -> tuple[str, str, list[str]]:
    sample_id = f"TCGA_{idx + 1:06d}"
    items: set[str] = set()
    primary_phenotype = "Early_Stage"

    u = rng.random()
    if u < 0.22:
        primary_phenotype = "Subtype_Basal"
        items.add("Subtype_Basal")
        if rng.random() < 0.78:
            items.add("TP53")
        if rng.random() < 0.72:
            items.add("TP53_LOSS")
        if rng.random() < 0.65:
            items.add("BRCA1")
        if rng.random() < 0.58:
            items.add("BRCA1_DOWN")
        if rng.random() < 0.42:
            items.add("PTEN_LOSS")
            if rng.random() < 0.70:
                items.add("Drug_Resistant")
        if rng.random() < 0.35:
            items.add("MYC_AMP")
    elif u < 0.46:
        primary_phenotype = "Subtype_Luminal"
        items.add("Subtype_Luminal")
        if rng.random() < 0.76:
            items.add("PIK3CA")
        if rng.random() < 0.66:
            items.add("PIK3CA_UP")
        if rng.random() < 0.48:
            items.add("CCND1")
        if rng.random() < 0.34:
            items.add("BRCA2")
        if rng.random() < 0.20:
            items.add("Early_Stage")
    elif u < 0.64:
        primary_phenotype = "Drug_Resistant"
        items.add("Drug_Resistant")
        if rng.random() < 0.74:
            items.add("EGFR")
        if rng.random() < 0.68:
            items.add("EGFR_UP")
        if rng.random() < 0.55:
            items.add("TP53")
        if rng.random() < 0.44:
            items.add("MET")
        if rng.random() < 0.40:
            items.add("ALK")
            items.add("ALK_FUSION")
        if rng.random() < 0.35:
            items.add("Metastatic")
    elif u < 0.80:
        primary_phenotype = "Metastatic"
        items.add("Metastatic")
        if rng.random() < 0.75:
            items.add("KRAS")
        if rng.random() < 0.66:
            items.add("KRAS_ACTIVE")
        if rng.random() < 0.62:
            items.add("APC")
        if rng.random() < 0.48:
            items.add("SMAD4")
        if rng.random() < 0.36:
            items.add("VEGF_UP")
    elif u < 0.90:
        primary_phenotype = "Subtype_HER2"
        items.add("Subtype_HER2")
        if rng.random() < 0.80:
            items.add("ERBB2")
        if rng.random() < 0.74:
            items.add("HER2_UP")
        if rng.random() < 0.52:
            items.add("MYC")
            items.add("MYC_AMP")
        if rng.random() < 0.38:
            items.add("PIK3CA")
    elif u < 0.96:
        primary_phenotype = "Subtype_MSI_High"
        items.add("Subtype_MSI_High")
        if rng.random() < 0.76:
            items.add("MLH1")
        if rng.random() < 0.70:
            items.add("MSH2")
        if rng.random() < 0.55:
            items.add("BRAF")
        if rng.random() < 0.48:
            items.add("PTEN")
    else:
        primary_phenotype = "Early_Stage"
        items.add("Early_Stage")
        if rng.random() < 0.68:
            items.add("IDH1")
        if rng.random() < 0.52:
            items.add("TERT")
        if rng.random() < 0.35:
            items.add("BRAF")

    noise_count = rng.randint(1, 3)
    for noise_item in rng.sample(ALL_BACKGROUND_GENOMIC_ITEMS, noise_count):
        items.add(noise_item)

    return sample_id, primary_phenotype, sorted(items)


def generate_genomic_cohort(
    num_samples: int = DEFAULT_SAMPLES,
    seed: int = DEFAULT_SEED,
    parquet_path: str = DEFAULT_PARQUET_PATH,
    csv_path: str = DEFAULT_CSV_PATH,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    rng = random.Random(seed)

    records = [_sample_patient_transaction(i, rng) for i in range(num_samples)]

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    csv_df = pd.DataFrame(
        [
            {
                "Sample_ID": sid,
                "Primary_Phenotype": pheno,
                "Items": "|".join(item_list),
            }
            for sid, pheno, item_list in records
        ]
    )
    csv_df.to_csv(csv_path, index=False)

    spark = get_spark_session("GenoMineCohortGenerator")
    try:
        spark_df = (
            spark.read.option("header", "true")
            .csv(csv_path)
            .withColumn("items", F.split(F.col("Items"), r"\|"))
            .select("Sample_ID", "Primary_Phenotype", "items")
            .repartition(4, "Primary_Phenotype")
        )
        spark_df.write.mode("overwrite").partitionBy("Primary_Phenotype").parquet(parquet_path)

        pq_df = spark.read.parquet(parquet_path)
        total_tx = pq_df.count()
        unique_items = pq_df.select(F.explode("items").alias("item")).distinct().count()
        avg_len_row = pq_df.select(F.avg(F.size("items")).alias("avg_len")).collect()[0]
        avg_len = float(avg_len_row["avg_len"] or 0.0)
        sparsity = round(1.0 - (avg_len / max(unique_items, 1)), 4)

        phenotype_counts = [
            {"phenotype": r["Primary_Phenotype"], "count": int(r["count"])}
            for r in pq_df.groupBy("Primary_Phenotype").count().orderBy(F.desc("count")).collect()
        ]
        sample_preview = [
            {
                "Sample_ID": r["Sample_ID"],
                "Primary_Phenotype": r["Primary_Phenotype"],
                "items": list(r["items"]),
            }
            for r in pq_df.limit(8).collect()
        ]

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "total_transactions": int(total_tx),
            "unique_items": int(unique_items),
            "avg_items_per_transaction": round(avg_len, 2),
            "sparsity": sparsity,
            "parquet_partitions": pq_df.rdd.getNumPartitions(),
            "parquet_path": parquet_path,
            "csv_path": csv_path,
            "generation_time_ms": elapsed_ms,
            "seed": seed,
            "phenotype_distribution": phenotype_counts,
            "sample_preview": sample_preview,
        }
    finally:
        spark.stop()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate GenoMine genomic cohort dataset.")
    parser.add_argument("--samples", type=int, default=DEFAULT_SAMPLES)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--parquet-out", type=str, default=DEFAULT_PARQUET_PATH)
    parser.add_argument("--csv-out", type=str, default=DEFAULT_CSV_PATH)
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    summary = generate_genomic_cohort(
        num_samples=args.samples,
        seed=args.seed,
        parquet_path=args.parquet_out,
        csv_path=args.csv_out,
    )
    print(
        f"[GenoMine] Generated {summary['total_transactions']:,} transactions | "
        f"{summary['unique_items']} unique genomic items | "
        f"sparsity={summary['sparsity']} | {summary['generation_time_ms']} ms"
    )
