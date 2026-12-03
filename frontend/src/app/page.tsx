"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Cpu,
  Database,
  Dna,
  Flame,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Upload,
} from "lucide-react";
import { AnalyticsCharts } from "@/components/AnalyticsCharts";
import { DatasetExplorer } from "@/components/DatasetExplorer";
import { NetworkGraph } from "@/components/NetworkGraph";
import { RulesTable } from "@/components/RulesTable";
import {
  fetchDatasetStats,
  fetchHealth,
  generateDataset,
  mineAssociationRules,
  uploadDataset,
} from "@/lib/api";
import { DatasetStats, HealthStatus, MineResponse } from "@/lib/types";

export default function GenoMineDashboard() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [datasetStats, setDatasetStats] = useState<DatasetStats | null>(null);
  const [mineData, setMineData] = useState<MineResponse | null>(null);

  const [minSupport, setMinSupport] = useState<number>(0.05);
  const [minConfidence, setMinConfidence] = useState<number>(0.4);
  const [minLift, setMinLift] = useState<number>(1.2);
  const [maxLen, setMaxLen] = useState<number>(4);
  const [targetPhenotype, setTargetPhenotype] = useState<string>("ALL");
  const [runBenchmark, setRunBenchmark] = useState<boolean>(true);
  const [sampleCount, setSampleCount] = useState<number>(15000);

  const [isMining, setIsMining] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleMine = useCallback(
    async (overrideParams?: {
      min_support?: number;
      min_confidence?: number;
      min_lift?: number;
      max_len?: number;
      target_phenotype?: string;
      run_benchmark?: boolean;
    }) => {
      setIsMining(true);
      setErrorMsg(null);
      try {
        const res = await mineAssociationRules({
          min_support: overrideParams?.min_support ?? minSupport,
          min_confidence: overrideParams?.min_confidence ?? minConfidence,
          min_lift: overrideParams?.min_lift ?? minLift,
          max_len: overrideParams?.max_len ?? maxLen,
          target_phenotype: overrideParams?.target_phenotype ?? targetPhenotype,
          run_benchmark: overrideParams?.run_benchmark ?? runBenchmark,
        });
        setMineData(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to run distributed mining.");
      } finally {
        setIsMining(false);
      }
    },
    [minSupport, minConfidence, minLift, maxLen, targetPhenotype, runBenchmark]
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [h, stats] = await Promise.all([fetchHealth(), fetchDatasetStats()]);
        if (!active) return;
        setHealth(h);
        setDatasetStats(stats);
        const initialMine = await mineAssociationRules({
          min_support: 0.05,
          min_confidence: 0.4,
          min_lift: 1.2,
          max_len: 4,
          target_phenotype: "ALL",
          run_benchmark: true,
        });
        if (active) {
          setMineData(initialMine);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Could not connect to GenoMine FastAPI backend."
          );
        }
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const handleGenerateCohort = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const stats = await generateDataset(sampleCount, 42);
      setDatasetStats(stats);
      setTargetPhenotype("ALL");
      await handleMine({ target_phenotype: "ALL" });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Dataset generation failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const stats = await uploadDataset(file);
      setDatasetStats(stats);
      setTargetPhenotype("ALL");
      await handleMine({ target_phenotype: "ALL" });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload genomic CSV/VCF file.");
    } finally {
      setIsUploading(false);
    }
  };

  const telemetry = mineData?.apriori_telemetry || null;
  const benchmark = mineData?.fpgrowth_benchmark || null;

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-[#22222A] bg-[#0A0A0B]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#22D3EE]">
              <Dna className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold tracking-tight text-white">GenoMine</h1>
                <span className="rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#22D3EE]">
                  PySpark Distributed Apriori
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Distributed Genomics Co-Mutation &amp; Phenotype Association Rule Mining Engine
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-lg border border-[#24242B] bg-[#121215] px-3 py-1.5 text-xs">
              <Cpu className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span className="text-zinc-400">Spark Threads:</span>
              <span className="font-mono font-semibold text-zinc-100">
                {telemetry?.spark_threads ?? health?.spark_threads ?? "-"}
              </span>
            </div>

            {telemetry && (
              <div className="flex items-center gap-2 rounded-lg border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3 py-1.5 text-xs">
                <Activity className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span className="text-zinc-300">Apriori:</span>
                <span className="font-mono font-bold text-[#22D3EE]">
                  {telemetry.execution_time_ms.toFixed(0)} ms
                </span>
              </div>
            )}

            {benchmark && (
              <div className="flex items-center gap-2 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-1.5 text-xs">
                <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span className="text-zinc-300">FP-Growth:</span>
                <span className="font-mono font-bold text-[#F59E0B]">
                  {benchmark.execution_time_ms.toFixed(0)} ms
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-5 px-6 py-6">
        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Cohort Samples</span>
              <Database className="h-3.5 w-3.5 text-[#22D3EE]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {datasetStats ? datasetStats.total_transactions.toLocaleString() : "..."}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">Parquet patient transactions</p>
          </div>

          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Genomic Items</span>
              <Dna className="h-3.5 w-3.5 text-[#22D3EE]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {datasetStats ? datasetStats.unique_items : "..."}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Sparsity: {datasetStats ? `${(datasetStats.sparsity * 100).toFixed(1)}%` : "-"}
            </p>
          </div>

          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Partitions</span>
              <Layers className="h-3.5 w-3.5 text-[#F59E0B]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {datasetStats ? datasetStats.parquet_partitions : "..."}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Avg {datasetStats ? datasetStats.avg_items_per_transaction : "-"} items/tx
            </p>
          </div>

          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Frequent Itemsets</span>
              <Activity className="h-3.5 w-3.5 text-[#22D3EE]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-[#22D3EE]">
              {telemetry ? telemetry.total_frequent_itemsets : "..."}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Pruned: {telemetry ? telemetry.total_pruned : "-"} candidates
            </p>
          </div>

          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Mined Rules</span>
              <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-[#F59E0B]">
              {telemetry ? telemetry.total_rules_extracted : "..."}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Min Sup Count: {telemetry ? telemetry.min_support_count : "-"}
            </p>
          </div>

          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
              <span>Top Rule Lift</span>
              <Activity className="h-3.5 w-3.5 text-[#F59E0B]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {mineData?.rules?.[0] ? `${mineData.rules[0].lift.toFixed(2)}x` : "-"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-zinc-500">
              {mineData?.rules?.[0] ? mineData.rules[0].consequent_str : "Run mining"}
            </p>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5 lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold tracking-wide text-zinc-100">
                  APRIORI MINING PARAMETER CONTROLS
                </h2>
                <p className="text-xs text-zinc-400">
                  Tune distributed support, confidence, lift, and target phenotype filters
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleMine()}
                disabled={isMining}
                className="inline-flex items-center gap-2 rounded-lg bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#0A0A0B] transition hover:bg-[#06B6D4] disabled:opacity-60"
              >
                {isMining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {isMining ? "Mining in Spark..." : "Run Distributed Mining"}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Min Support</span>
                  <span className="font-mono font-bold text-[#22D3EE]">{minSupport.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.01}
                  max={0.5}
                  step={0.01}
                  value={minSupport}
                  onChange={(e) => setMinSupport(parseFloat(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[10px] text-zinc-600">
                  <span>0.01</span>
                  <span>0.50</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Min Confidence</span>
                  <span className="font-mono font-bold text-[#22D3EE]">{minConfidence.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={minConfidence}
                  onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[10px] text-zinc-600">
                  <span>0.10</span>
                  <span>0.95</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Min Lift</span>
                  <span className="font-mono font-bold text-[#F59E0B]">{minLift.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={5.0}
                  step={0.1}
                  value={minLift}
                  onChange={(e) => setMinLift(parseFloat(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[10px] text-zinc-600">
                  <span>1.0x</span>
                  <span>5.0x</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Max Itemset Size</span>
                  <span className="font-mono font-bold text-zinc-100">k = {maxLen}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={5}
                  step={1}
                  value={maxLen}
                  onChange={(e) => setMaxLen(parseInt(e.target.value, 10))}
                  className="w-full cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[10px] text-zinc-600">
                  <span>k=2</span>
                  <span>k=5</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#1E1E24] pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-zinc-400">Target Phenotype:</label>
                <select
                  value={targetPhenotype}
                  onChange={(e) => setTargetPhenotype(e.target.value)}
                  className="rounded-lg border border-[#2A2A33] bg-[#0A0A0B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#22D3EE] focus:outline-none"
                >
                  {(datasetStats?.available_phenotypes || ["ALL"]).map((ph) => (
                    <option key={ph} value={ph}>
                      {ph === "ALL" ? "All Genomic Rules" : ph}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={runBenchmark}
                  onChange={(e) => setRunBenchmark(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#F59E0B]"
                />
                Include PySpark MLlib FP-Growth Benchmark
              </label>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#24242B] bg-[#121215] p-5 lg:col-span-4">
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-zinc-100">
                COHORT GENERATOR &amp; CSV/VCF UPLOAD
              </h2>
              <p className="mb-3 text-xs text-zinc-400">
                Rebuild synthetic TCGA-style Parquet cohort or upload custom variant CSV/TSV
              </p>

              <div className="flex items-center gap-2">
                <select
                  value={sampleCount}
                  onChange={(e) => setSampleCount(parseInt(e.target.value, 10))}
                  className="flex-1 rounded-lg border border-[#2A2A33] bg-[#0A0A0B] px-3 py-2 text-xs text-zinc-100 focus:border-[#22D3EE] focus:outline-none"
                >
                  <option value={10000}>10,000 Patient Samples</option>
                  <option value={15000}>15,000 Patient Samples</option>
                  <option value={30000}>30,000 Patient Samples</option>
                  <option value={50000}>50,000 Patient Samples</option>
                </select>

                <button
                  type="button"
                  onClick={handleGenerateCohort}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-2 text-xs font-semibold text-[#F59E0B] transition hover:bg-[#F59E0B]/25 disabled:opacity-60"
                >
                  {isGenerating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Generate
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleFileUpload(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-lg border border-dashed p-4 text-center transition ${
                isDragOver
                  ? "border-[#22D3EE] bg-[#22D3EE]/10"
                  : "border-[#2F2F39] bg-[#0A0A0B] hover:border-[#22D3EE]/60"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.vcf"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) handleFileUpload(chosen);
                }}
              />
              {isUploading ? (
                <div className="flex items-center justify-center gap-2 text-xs text-[#22D3EE]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Ingesting file into Spark Parquet...
                </div>
              ) : (
                <div className="space-y-1">
                  <Upload className="mx-auto h-4 w-4 text-[#22D3EE]" />
                  <p className="text-xs font-medium text-zinc-200">
                    Drop CSV / TSV / VCF Cohort File
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Columns: Sample_ID, Items (or Gene_Mutation, Phenotype)
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <AnalyticsCharts rules={mineData?.rules || []} telemetry={telemetry} benchmark={benchmark} />

        <NetworkGraph graph={mineData?.network_graph || null} />

        <RulesTable rules={mineData?.rules || []} />

        <DatasetExplorer stats={datasetStats} />
      </main>
    </div>
  );
}
