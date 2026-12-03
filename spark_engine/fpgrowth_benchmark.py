import sys
import time
from pathlib import Path
from typing import Any

from pyspark.ml.fpm import FPGrowth
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from spark_engine.apriori_spark import DEFAULT_PARQUET_PATH, load_transactions_df
from spark_engine.spark_session import get_spark_session


def run_fpgrowth_benchmark(
    data_path: str = DEFAULT_PARQUET_PATH,
    min_support: float = 0.05,
    min_confidence: float = 0.40,
    min_lift: float = 1.20,
    max_len: int = 4,
    target_phenotype: str | None = None,
    spark: SparkSession | None = None,
) -> dict[str, Any]:
    own_spark = spark is None
    session = spark or get_spark_session("GenoMineFPGrowthBenchmark")
    t_start = time.perf_counter()

    try:
        df = load_transactions_df(session, data_path).withColumn(
            "items", F.array_distinct(F.col("items"))
        ).filter(F.size("items") > 0).cache()
        total_tx = df.count()
        num_partitions = df.rdd.getNumPartitions()

        fp = FPGrowth(itemsCol="items", minSupport=min_support, minConfidence=min_confidence)
        model = fp.fit(df)

        freq_df = model.freqItemsets.filter(F.size("items") <= max_len)
        freq_count = freq_df.count()

        rules_df = model.associationRules.filter(F.col("lift") >= min_lift)
        target_filter = target_phenotype.strip() if target_phenotype and target_phenotype.strip() not in ("", "ALL") else None
        if target_filter:
            rules_df = rules_df.filter(F.array_contains(F.col("consequent"), target_filter))

        rules_count = rules_df.count()
        df.unpersist()

        elapsed_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
        return {
            "engine": "PySpark MLlib FPGrowth",
            "execution_time_ms": elapsed_ms,
            "total_transactions": total_tx,
            "spark_partitions": num_partitions,
            "spark_threads": session.sparkContext.defaultParallelism,
            "frequent_itemsets_count": int(freq_count),
            "rules_count": int(rules_count),
        }
    finally:
        if own_spark:
            session.stop()


if __name__ == "__main__":
    out = run_fpgrowth_benchmark(min_support=0.05, min_confidence=0.40, min_lift=1.2, max_len=4)
    print("FPGrowth Benchmark:", out)
