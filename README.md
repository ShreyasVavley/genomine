---
title: GenoMine
emoji: 🧬
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 8000
pinned: false
---

# GenoMine — Distributed Genomics Association Rule Mining Engine

A distributed Big Data association rule mining platform built with **Apache Spark (PySpark)**, **FastAPI**, and **Next.js 14 (TypeScript + Tailwind CSS)** to discover statistically significant co-occurring genomic mutations, expression states, and clinical phenotype associations across large patient cohorts.

## Project Structure

```text
├── data/
│   └── generate_genomic_data.py       # Generates 15,000-sample cohort -> partitioned Parquet & CSV
├── spark_engine/
│   ├── spark_session.py               # Local[*] / HDFS-compatible SparkSession factory
│   ├── apriori_spark.py               # Distributed PySpark Apriori (Ck -> Lk, Support/Conf/Lift/Conviction)
│   └── fpgrowth_benchmark.py          # PySpark MLlib FPGrowth comparative benchmark
├── backend/
│   └── main.py                        # FastAPI server for dataset generation, upload, mining & CSV/JSON export
├── frontend/                          # Next.js 14 App Router ("Midnight Obsidian" UI + Recharts)
├── Dockerfile
├── render.yaml
├── requirements.txt
└── README.md
```

## Quickstart

### 1. Install Python & Frontend Dependencies
```bash
pip install -r requirements.txt
cd frontend
npm install
cd ..
```

### 2. Generate Default Genomic Cohort (15,000 Samples -> Partitioned Parquet & CSV)
```bash
python data/generate_genomic_data.py
```

### 3. Start the FastAPI Backend Server
```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### 4. Start the Next.js 14 Frontend Dashboard
In a second terminal:
```bash
cd frontend
npm run dev
```

Open **http://localhost:3000** (or **http://127.0.0.1:3000**) in your browser.
API interactive documentation is available at **http://127.0.0.1:8000/docs**.

## Production Deployment (Hugging Face Spaces Free 16 GB / Docker / Render)

- **Hugging Face Spaces (16 GB RAM Free, `$0`, no credit card):** Create a Docker Space using this repository (`sdk: docker`, `app_port: 8000`).
- **Single-container Docker run:**
```bash
docker build -t genomine .
docker run -p 8000:8000 -e PORT=8000 genomine
```
- **Render Blueprint:** Connect this GitHub repository to Render (`New -> Blueprint`). Note that PySpark requires `spark.driver.memory >= 512m` plus JVM/Python overhead (~750 MB–1.2 GB RSS), so Render's **Standard (2 GB RAM)** plan is configured in `render.yaml`.
