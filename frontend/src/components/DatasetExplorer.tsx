"use client";

import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Database, Download, Loader2, Search, Table2 } from "lucide-react";
import { fetchDatasetPreview, getDatasetDownloadUrl } from "@/lib/api";
import { DatasetPreviewResponse, DatasetStats } from "@/lib/types";

interface DatasetExplorerProps {
  stats: DatasetStats | null;
}

export function DatasetExplorer({ stats }: DatasetExplorerProps) {
  const [phenotypeFilter, setPhenotypeFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [rowLimit, setRowLimit] = useState<number>(25);
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!stats) return;
    let active = true;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetchDatasetPreview(rowLimit, phenotypeFilter, searchQuery);
        if (active) {
          setPreview(res);
        }
      } catch {
        if (active) {
          setPreview(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [stats, phenotypeFilter, searchQuery, rowLimit]);

  if (!stats) {
    return null;
  }

  const phenoChartData = stats.phenotype_distribution.map((p) => ({
    name: p.phenotype,
    count: p.count,
  }));

  const topItems = (stats.top_items || []).slice(0, 10);

  return (
    <section className="rounded-xl border border-[#24242B] bg-[#121215] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-[#22D3EE]" />
            <h2 className="text-sm font-semibold tracking-wide text-zinc-100">
              GENOMIC COHORT DATASET EXPLORER &amp; PARQUET SCHEMA
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Active storage: <span className="font-mono text-zinc-300">{stats.parquet_path}</span>{" "}
            ({stats.parquet_partitions} Parquet partitions,{" "}
            {stats.total_transactions.toLocaleString()} patient rows,{" "}
            {stats.unique_items} unique variants/phenotypes)
          </p>
        </div>

        <a
          href={getDatasetDownloadUrl()}
          download="cohort.csv"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-3 py-1.5 text-xs font-medium text-[#22D3EE] transition hover:bg-[#22D3EE]/20"
        >
          <Download className="h-3.5 w-3.5" />
          Download Full Cohort CSV
        </a>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-4 lg:col-span-6">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Cohort Phenotype Distribution (Partition Key)
          </h3>
          <p className="mb-3 text-[11px] text-zinc-500">
            Patient transactions grouped by Primary_Phenotype across Parquet partitions
          </p>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={phenoChartData} margin={{ top: 4, right: 12, bottom: 10, left: -10 }}>
                <CartesianGrid stroke="#1E1E24" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#71717A" fontSize={10} angle={-18} textAnchor="end" height={48} />
                <YAxis stroke="#71717A" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0A0A0B",
                    borderColor: "#2C2C35",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Patients" radius={[4, 4, 0, 0]}>
                  {phenoChartData.map((_, idx) => (
                    <Cell key={`ph-${idx}`} fill={idx % 2 === 0 ? "#22D3EE" : "#F59E0B"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#202028] bg-[#0A0A0B] p-4 lg:col-span-6">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Top Frequent Genomic Variants &amp; Markers
          </h3>
          <p className="mb-3 text-[11px] text-zinc-500">
            Highest-prevalence mutations, expression states, and phenotypes in the active cohort
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
            {topItems.map((it) => (
              <div
                key={it.item}
                className="flex items-center justify-between rounded-md border border-[#1E1E25] bg-[#121215] px-3 py-1.5 text-xs"
              >
                <span className="font-mono font-semibold text-zinc-200">{it.item}</span>
                <span className="font-mono text-[11px] text-[#22D3EE]">
                  {it.support_pct.toFixed(1)}%{" "}
                  <span className="text-zinc-500">({it.count.toLocaleString()})</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Sample_ID or gene (e.g. BRCA1, TCGA_000010)"
              className="w-72 rounded-lg border border-[#2A2A33] bg-[#0A0A0B] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <select
            value={phenotypeFilter}
            onChange={(e) => setPhenotypeFilter(e.target.value)}
            className="rounded-lg border border-[#2A2A33] bg-[#0A0A0B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#22D3EE] focus:outline-none"
          >
            {stats.available_phenotypes.map((ph) => (
              <option key={ph} value={ph}>
                {ph === "ALL" ? "All Phenotypes" : ph}
              </option>
            ))}
          </select>

          <select
            value={rowLimit}
            onChange={(e) => setRowLimit(parseInt(e.target.value, 10))}
            className="rounded-lg border border-[#2A2A33] bg-[#0A0A0B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#22D3EE] focus:outline-none"
          >
            <option value={15}>Show 15 rows</option>
            <option value={25}>Show 25 rows</option>
            <option value={50}>Show 50 rows</option>
            <option value={100}>Show 100 rows</option>
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-400">
          {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#22D3EE]" />}
          <Database className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>
            Showing{" "}
            <span className="font-mono font-semibold text-zinc-200">
              {preview?.returned_count ?? stats.sample_preview.length}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-zinc-200">
              {(preview?.matched_count ?? stats.total_transactions).toLocaleString()}
            </span>{" "}
            matching patient records
          </span>
        </div>
      </div>

      <div className="max-h-[340px] overflow-auto rounded-lg border border-[#202028]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#18181D] text-[11px] uppercase tracking-wider text-zinc-400">
            <tr>
              <th className="px-4 py-2.5">Sample_ID</th>
              <th className="px-4 py-2.5">Primary_Phenotype</th>
              <th className="px-4 py-2.5">Count</th>
              <th className="px-4 py-2.5">Transactional Genomic Itemset (Array[String])</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E1E25] bg-[#0A0A0B]">
            {(preview?.records || stats.sample_preview).map((rec) => (
              <tr key={rec.Sample_ID} className="transition hover:bg-[#141418]">
                <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-[#22D3EE]">
                  {rec.Sample_ID}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5">
                  <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F59E0B]">
                    {rec.Primary_Phenotype}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-mono text-zinc-400">
                  {rec.item_count ?? rec.items.length}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {rec.items.map((item) => {
                      const isPheno = item.startsWith("Subtype_") || item === "Drug_Resistant" || item === "Metastatic" || item === "Early_Stage";
                      const isExpr = !isPheno && item.includes("_");
                      const chipClass = isPheno
                        ? "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]"
                        : isExpr
                        ? "border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#22D3EE]"
                        : "border-zinc-700 bg-zinc-900 text-zinc-200";
                      return (
                        <span
                          key={`${rec.Sample_ID}-${item}`}
                          className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${chipClass}`}
                        >
                          {item}
                        </span>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
