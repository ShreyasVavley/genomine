import os
import sys
import urllib.request
from pathlib import Path

from pyspark.sql import SparkSession


PROJECT_ROOT = Path(__file__).resolve().parent.parent
BARE_LOCAL_FS_JAR_URL = (
    "https://repo1.maven.org/maven2/com/globalmentor/"
    "hadoop-bare-naked-local-fs/0.1.0/hadoop-bare-naked-local-fs-0.1.0.jar"
)


def _configure_windows_hadoop(builder: SparkSession.Builder) -> SparkSession.Builder:
    if os.name != "nt" or os.environ.get("HADOOP_HOME"):
        return builder

    candidates = [
        Path.home() / ".ivy2.5.2" / "jars" / "com.globalmentor_hadoop-bare-naked-local-fs-0.1.0.jar",
        Path.home() / ".ivy2" / "jars" / "com.globalmentor_hadoop-bare-naked-local-fs-0.1.0.jar",
        PROJECT_ROOT / ".cache" / "hadoop-bare-naked-local-fs-0.1.0.jar",
    ]
    jar_path = next((p for p in candidates if p.exists()), None)
    if jar_path is None:
        jar_path = candidates[-1]
        jar_path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(BARE_LOCAL_FS_JAR_URL, jar_path)

    return (
        builder.config("spark.driver.extraClassPath", str(jar_path))
        .config("spark.hadoop.fs.file.impl", "com.globalmentor.apache.hadoop.fs.BareLocalFileSystem")
    )


def get_spark_session(app_name: str = "GenoMineSparkEngine") -> SparkSession:
    os.environ.setdefault("PYSPARK_PYTHON", sys.executable)
    os.environ.setdefault("PYSPARK_DRIVER_PYTHON", sys.executable)

    builder = (
        SparkSession.builder.appName(app_name)
        .config("spark.sql.parquet.compression.codec", "snappy")
        .config("spark.driver.memory", os.environ.get("SPARK_DRIVER_MEMORY", "4g" if os.name == "nt" else "1024m"))
        .config("spark.sql.shuffle.partitions", os.environ.get("SPARK_SHUFFLE_PARTITIONS", "8"))
        .config("spark.sql.adaptive.enabled", "true")
        .config("spark.ui.enabled", os.environ.get("SPARK_UI_ENABLED", "true"))
    )
    if not os.environ.get("SPARK_MASTER"):
        builder = builder.master("local[*]")
    else:
        builder = builder.master(os.environ["SPARK_MASTER"])

    builder = _configure_windows_hadoop(builder)
    spark = builder.getOrCreate()
    spark.sparkContext.setLogLevel("WARN")
    return spark
