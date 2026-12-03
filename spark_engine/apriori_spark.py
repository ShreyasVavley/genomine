import json
import math
import sys
import time
from collections import defaultdict
from itertools import combinations
from pathlib import Path
from typing import Any

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.types import ArrayType, StringType, StructField, StructType

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from spark_engine.spark_session import get_spark_session


DEFAULT_PARQUET_PATH = str(PROJECT_ROOT / "data" / "cohort.parquet")
CANDIDATE_JSON_SCHEMA = ArrayType(
    StructType(
        [
            StructField("anchor", StringType(), False),
            StructField("cand", ArrayType(StringType()), False),
        ]
    )
)


def load_transactions_df(spark: SparkSession, data_path: str = DEFAULT_PARQUET_PATH) -> DataFrame:
    if data_path.endswith(".csv") or data_path.endswith(".tsv"):
        sep = "\t" if data_path.endswith(".tsv") else ","
        raw_df = spark.read.option("header", "true").option("sep", sep).csv(data_path)
        if "Items" in raw_df.columns:
            return raw_df.withColumn("items", F.split(F.col("Items"), r"\|")).select("Sample_ID", "items")
        if "items" in raw_df.columns:
            return raw_df.withColumn("items", F.split(F.col("items"), r"\|")).select("Sample_ID", "items")
        item_col = "Gene_Mutation" if "Gene_Mutation" in raw_df.columns else raw_df.columns[1]
        return raw_df.groupBy("Sample_ID").agg(F.collect_set(F.col(item_col)).alias("items"))
    return spark.read.parquet(data_path).select("Sample_ID", "items")


def _generate_candidates(prev_frequent: list[tuple[str, ...]], k: int) -> tuple[list[tuple[str, ...]], int]:
    prev_set = set(prev_frequent)
    prefix_groups: dict[tuple[str, ...], list[str]] = defaultdict(list)
    for itemset in prev_frequent:
        prefix_groups[itemset[:-1]].append(itemset[-1])

    raw_candidates: set[tuple[str, ...]] = set()
    for prefix, tails in prefix_groups.items():
        tails_sorted = sorted(tails)
        n = len(tails_sorted)
        for i in range(n):
            for j in range(i + 1, n):
                raw_candidates.add(prefix + (tails_sorted[i], tails_sorted[j]))

    pruned: list[tuple[str, ...]] = []
    for cand in sorted(raw_candidates):
        if all(sub in prev_set for sub in combinations(cand, k - 1)):
            pruned.append(cand)

    pruned_count = len(raw_candidates) - len(pruned)
    return pruned, pruned_count


def _build_candidate_df(spark: SparkSession, candidates: list[tuple[str, ...]], item_freq: dict[str, int]) -> DataFrame:
    payload = [
        {
            "anchor": min(cand, key=lambda x: item_freq.get(x, 10**9)),
            "cand": list(cand),
        }
        for cand in candidates
    ]
    return (
        spark.range(1)
        .select(F.explode(F.from_json(F.lit(json.dumps(payload)), CANDIDATE_JSON_SCHEMA)).alias("entry"))
        .select(F.col("entry.anchor").alias("anchor"), F.col("entry.cand").alias("cand"))
    )


def run_distributed_apriori(
    data_path: str = DEFAULT_PARQUET_PATH,
    min_support: float = 0.05,
    min_confidence: float = 0.40,
    min_lift: float = 1.20,
    max_len: int = 4,
    target_phenotype: str | None = None,
    spark: SparkSession | None = None,
) -> dict[str, Any]:
    own_spark = spark is None
    session = spark or get_spark_session("GenoMineDistributedApriori")
    t_total_start = time.perf_counter()

    try:
        raw_df = load_transactions_df(session, data_path)
        tx_df = (
            raw_df.select(
                F.array_distinct(F.filter(F.col("items"), lambda x: x.isNotNull() & (F.length(x) > 0))).alias("items")
            )
            .filter(F.size("items") > 0)
            .cache()
        )
        total_transactions = tx_df.count()
        num_partitions = tx_df.rdd.getNumPartitions()

        if total_transactions == 0:
            raise ValueError("Dataset contains zero valid transactions.")

        min_support_count = max(1, math.ceil(min_support * total_transactions))
        sc = session.sparkContext

        t_k1 = time.perf_counter()
        k1_rows = tx_df.select(F.explode("items").alias("item")).groupBy("item").count().collect()
        frequent_k1 = {
            (str(r["item"]),): int(r["count"])
            for r in k1_rows
            if int(r["count"]) >= min_support_count
        }
        item_freq_map = {item[0]: cnt for item, cnt in frequent_k1.items()}

        all_frequent: dict[tuple[str, ...], int] = dict(frequent_k1)
        iteration_stats: list[dict[str, Any]] = [
            {
                "k": 1,
                "candidates_generated": len(k1_rows),
                "candidates_pruned": len(k1_rows) - len(frequent_k1),
                "frequent_itemsets": len(frequent_k1),
                "stage_ms": round((time.perf_counter() - t_k1) * 1000.0, 2),
            }
        ]

        freq_items_list = sorted(item_freq_map.keys())
        if freq_items_list and max_len >= 2:
            freq_lit_arr = F.array(*[F.lit(item) for item in freq_items_list])
            filtered_tx_df = (
                tx_df.select(F.array_intersect(F.col("items"), freq_lit_arr).alias("items"))
                .filter(F.size("items") >= 2)
                .cache()
            )
        else:
            filtered_tx_df = None

        current_frequent = sorted(frequent_k1.keys())
        k = 2
        while current_frequent and k <= max_len and filtered_tx_df is not None:
            t_k = time.perf_counter()
            candidates, pruned_cnt = _generate_candidates(current_frequent, k)
            if not candidates:
                break

            cand_df = _build_candidate_df(session, candidates, item_freq_map)
            tx_k = (
                filtered_tx_df.filter(F.size("items") >= k)
                .select(F.col("items"), F.explode("items").alias("anchor"))
            )
            matched_rows = (
                tx_k.join(F.broadcast(cand_df), on="anchor", how="inner")
                .filter(F.forall(F.col("cand"), lambda elem: F.array_contains(F.col("items"), elem)))
                .groupBy("cand")
                .count()
                .filter(F.col("count") >= min_support_count)
                .collect()
            )

            freq_k = {tuple(sorted(r["cand"])): int(r["count"]) for r in matched_rows}
            all_frequent.update(freq_k)
            current_frequent = sorted(freq_k.keys())

            iteration_stats.append(
                {
                    "k": k,
                    "candidates_generated": len(candidates) + pruned_cnt,
                    "candidates_pruned": pruned_cnt,
                    "frequent_itemsets": len(freq_k),
                    "stage_ms": round((time.perf_counter() - t_k) * 1000.0, 2),
                }
            )
            k += 1

        if filtered_tx_df is not None:
            filtered_tx_df.unpersist()
        tx_df.unpersist()

        rules: list[dict[str, Any]] = []
        target_filter = (
            target_phenotype.strip()
            if target_phenotype and target_phenotype.strip() not in ("", "ALL")
            else None
        )

        for itemset, union_cnt in all_frequent.items():
            if len(itemset) < 2:
                continue
            support_xy = union_cnt / total_transactions
            item_set = set(itemset)
            for r_len in range(1, len(itemset)):
                for ant_tuple in combinations(itemset, r_len):
                    ant_sorted = tuple(sorted(ant_tuple))
                    cons_sorted = tuple(sorted(item_set - set(ant_sorted)))
                    if target_filter and target_filter not in cons_sorted:
                        continue

                    ant_cnt = all_frequent.get(ant_sorted)
                    cons_cnt = all_frequent.get(cons_sorted)
                    if not ant_cnt or not cons_cnt:
                        continue

                    support_y = cons_cnt / total_transactions
                    confidence = union_cnt / ant_cnt
                    lift = confidence / support_y if support_y > 0 else 0.0
                    conviction = (
                        999.0
                        if confidence >= 0.9999
                        else (1.0 - support_y) / max(1e-9, 1.0 - confidence)
                    )

                    if confidence >= min_confidence and lift >= min_lift:
                        rules.append(
                            {
                                "antecedent": list(ant_sorted),
                                "consequent": list(cons_sorted),
                                "antecedent_str": " + ".join(ant_sorted),
                                "consequent_str": " + ".join(cons_sorted),
                                "support": round(support_xy, 4),
                                "support_count": union_cnt,
                                "confidence": round(confidence, 4),
                                "lift": round(lift, 4),
                                "conviction": round(min(conviction, 999.0), 4),
                                "itemset_size": len(itemset),
                            }
                        )

        rules.sort(key=lambda r: (-r["lift"], -r["confidence"], -r["support"]))
        frequent_itemsets_list = [
            {
                "items": list(iset),
                "items_str": " + ".join(iset),
                "k": len(iset),
                "support_count": cnt,
                "support": round(cnt / total_transactions, 4),
            }
            for iset, cnt in sorted(all_frequent.items(), key=lambda x: (-len(x[0]), -x[1]))
        ]

        elapsed_ms = round((time.perf_counter() - t_total_start) * 1000.0, 2)
        return {
            "rules": rules,
            "frequent_itemsets": frequent_itemsets_list[:200],
            "telemetry": {
                "engine": "Distributed Apriori (PySpark Broadcast-Join)",
                "execution_time_ms": elapsed_ms,
                "total_transactions": total_transactions,
                "min_support_count": min_support_count,
                "spark_partitions": num_partitions,
                "spark_threads": sc.defaultParallelism,
                "total_candidates": sum(s["candidates_generated"] for s in iteration_stats),
                "total_pruned": sum(s["candidates_pruned"] for s in iteration_stats),
                "total_frequent_itemsets": len(all_frequent),
                "total_rules_extracted": len(rules),
                "iteration_stats": iteration_stats,
            },
        }
    finally:
        if own_spark:
            session.stop()


if __name__ == "__main__":
    res = run_distributed_apriori(min_support=0.05, min_confidence=0.40, min_lift=1.2, max_len=4)
    print("Apriori Telemetry:", res["telemetry"])
    for r in res["rules"][:10]:
        print(
            f"  {r['antecedent_str']} => {r['consequent_str']} | "
            f"sup={r['support']} conf={r['confidence']} lift={r['lift']} conv={r['conviction']}"
        )
