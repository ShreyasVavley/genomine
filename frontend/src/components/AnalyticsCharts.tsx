"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { AprioriTelemetry, AssociationRule, FPGrowthBenchmark } from "@/lib/types";

interface AnalyticsChartsProps {
  rules: AssociationRule[];
  telemetry: AprioriTelemetry | null;
  benchmark: FPGrowthBenchmark | null;
}

interface ScatterPoint {
  name: string;
  supportPct: number;
  confidencePct: number;
  lift: number;
  conviction: number;
}

function getLiftColor(lift: number): string {
  if (lift >= 6.0) return "#F59E0B";
  if (lift >= 3.0) return "#22D3EE";
  return "#38BDF8";
}

export function AnalyticsCharts({ rules, telemetry, benchmark }: AnalyticsChartsProps) {
  const scatterData: ScatterPoint[] = rules.slice(0, 120).map((r) => ({
    name: `${r.antecedent_str} -> ${r.consequent_str}`,
    supportPct: Number((r.support * 100).toFixed(2)),
    confidencePct: Number((r.confidence * 100).toFixed(1)),
    lift: r.lift,
    conviction: r.conviction,
  }));

  const benchmarkData = telemetry
    ? [
        {
          engine: "Distributed Apriori",
          ms: telemetry.execution_time_ms,
          fill: "#22D3EE",
        },
        ...(benchmark
          ? [
              {
                engine: "MLlib FPGrowth",
                ms: benchmark.execution_time_ms,
                fill: "#F59E0B",
              },
            ]
          : []),
      ]
    : [];

  const iterationData = telemetry?.iteration_stats || [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5 lg:col-span-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
              SUPPORT VS. CONFIDENCE LANDSCAPE (SIZED & COLORED BY LIFT)
            </h3>
            <p className="text-xs text-zinc-400">
              Top {scatterData.length} mined genomic association rules plotted by prevalence and predictive strength
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
              Lift &ge; 6.0
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]" />
              Lift 3.0–5.9
            </span>
          </div>
        </div>

        <div className="h-[300px] w-full">
          {scatterData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 12, left: 0 }}>
                <CartesianGrid stroke="#1E1E24" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="supportPct"
                  name="Support"
                  unit="%"
                  stroke="#71717A"
                  fontSize={11}
                />
                <YAxis
                  type="number"
                  dataKey="confidencePct"
                  name="Confidence"
                  unit="%"
                  stroke="#71717A"
                  fontSize={11}
                />
                <ZAxis type="number" dataKey="lift" range={[45, 340]} name="Lift" />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3", stroke: "#22D3EE" }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const pt = payload[0].payload as ScatterPoint;
                    return (
                      <div className="rounded-lg border border-[#2C2C35] bg-[#0A0A0B]/95 p-3 text-xs shadow-xl">
                        <p className="mb-1.5 max-w-[260px] font-mono font-semibold text-[#22D3EE]">
                          {pt.name}
                        </p>
                        <div className="space-y-0.5 text-zinc-300">
                          <p>Support: {pt.supportPct}%</p>
                          <p>Confidence: {pt.confidencePct}%</p>
                          <p className="font-semibold text-[#F59E0B]">Lift: {pt.lift.toFixed(2)}x</p>
                          <p>Conviction: {pt.conviction.toFixed(2)}</p>
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter data={scatterData}>
                  {scatterData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={getLiftColor(entry.lift)}
                      fillOpacity={0.78}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">
              No rules match current thresholds. Lower Min Support or Min Lift and re-run mining.
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-5">
        <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5">
          <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
            APRIORI VS. FP-GROWTH BENCHMARK (MS)
          </h3>
          <p className="mb-3 text-xs text-zinc-400">
            Side-by-side PySpark distributed execution latency
          </p>
          <div className="h-[115px] w-full">
            {benchmarkData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={benchmarkData} layout="vertical" margin={{ top: 0, right: 20, bottom: 0, left: 10 }}>
                  <CartesianGrid stroke="#1E1E24" horizontal={false} />
                  <XAxis type="number" stroke="#71717A" fontSize={11} unit="ms" />
                  <YAxis type="category" dataKey="engine" stroke="#D4D4D8" fontSize={11} width={125} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0A0A0B",
                      borderColor: "#2C2C35",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="ms" radius={[0, 6, 6, 0]} barSize={20}>
                    {benchmarkData.map((entry, idx) => (
                      <Cell key={`bm-${idx}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                Run mining to view benchmark latency.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5">
          <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
            APRIORI C_k &rarr; L_k CANDIDATE PRUNING STAGES
          </h3>
          <p className="mb-3 text-xs text-zinc-400">
            Iterative downward-closure pruning across itemset sizes
          </p>
          <div className="h-[130px] w-full">
            {iterationData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={iterationData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid stroke="#1E1E24" strokeDasharray="3 3" />
                  <XAxis dataKey="k" stroke="#71717A" fontSize={11} tickFormatter={(v) => `k=${v}`} />
                  <YAxis stroke="#71717A" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0A0A0B",
                      borderColor: "#2C2C35",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="candidates_generated" name="Candidates (C_k)" fill="#3F3F46" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="frequent_itemsets" name="Frequent (L_k)" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                No iteration metrics yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
