"use client";

import React, { useMemo, useState } from "react";
import { ArrowDownUp, Download, Search } from "lucide-react";
import { getExportRulesUrl } from "@/lib/api";
import { AssociationRule } from "@/lib/types";

interface RulesTableProps {
  rules: AssociationRule[];
}

type SortField = "lift" | "confidence" | "support" | "conviction";

export function RulesTable({ rules }: RulesTableProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<SortField>("lift");
  const [sortAsc, setSortAsc] = useState(false);

  const filteredRules = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matched = q
      ? rules.filter(
          (r) =>
            r.antecedent_str.toLowerCase().includes(q) ||
            r.consequent_str.toLowerCase().includes(q)
        )
      : rules;

    return [...matched].sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortAsc ? diff : -diff;
    });
  }, [rules, searchTerm, sortBy, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(field);
      setSortAsc(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
            ASSOCIATION RULES EXPLORER ({filteredRules.length} RULES)
          </h3>
          <p className="text-xs text-zinc-400">
            Searchable, sortable genomic co-mutation &amp; subtype rules ranked by statistical lift
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter gene or phenotype (e.g. TP53)"
              className="w-64 rounded-lg border border-[#2A2A33] bg-[#0A0A0B] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <a
            href={getExportRulesUrl("csv")}
            download="genomine_rules.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-3 py-1.5 text-xs font-medium text-[#22D3EE] transition hover:bg-[#22D3EE]/20"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>

          <a
            href={getExportRulesUrl("json")}
            download="genomine_rules.json"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1.5 text-xs font-medium text-[#F59E0B] transition hover:bg-[#F59E0B]/20"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-lg border border-[#202028]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#18181D] text-[11px] uppercase tracking-wider text-zinc-400">
            <tr>
              <th className="px-4 py-3">Antecedent (X)</th>
              <th className="px-4 py-3">Consequent (Y)</th>
              <th className="cursor-pointer px-4 py-3 hover:text-[#22D3EE]" onClick={() => handleSort("support")}>
                <span className="inline-flex items-center gap-1">
                  Support <ArrowDownUp className="h-3 w-3" />
                </span>
              </th>
              <th className="cursor-pointer px-4 py-3 hover:text-[#22D3EE]" onClick={() => handleSort("confidence")}>
                <span className="inline-flex items-center gap-1">
                  Confidence <ArrowDownUp className="h-3 w-3" />
                </span>
              </th>
              <th className="cursor-pointer px-4 py-3 hover:text-[#F59E0B]" onClick={() => handleSort("lift")}>
                <span className="inline-flex items-center gap-1">
                  Lift <ArrowDownUp className="h-3 w-3" />
                </span>
              </th>
              <th className="cursor-pointer px-4 py-3 hover:text-[#22D3EE]" onClick={() => handleSort("conviction")}>
                <span className="inline-flex items-center gap-1">
                  Conviction <ArrowDownUp className="h-3 w-3" />
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E1E25] bg-[#0A0A0B]">
            {filteredRules.slice(0, 150).map((rule, idx) => {
              const liftBadgeClass =
                rule.lift >= 5.0
                  ? "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]"
                  : rule.lift >= 2.5
                  ? "border-[#22D3EE]/40 bg-[#22D3EE]/15 text-[#22D3EE]"
                  : "border-zinc-700 bg-zinc-800/70 text-zinc-300";

              return (
                <tr key={`${rule.antecedent_str}-${rule.consequent_str}-${idx}`} className="transition hover:bg-[#141418]">
                  <td className="px-4 py-2.5 font-mono text-zinc-200">{rule.antecedent_str}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-[#22D3EE]">
                    &rArr; {rule.consequent_str}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-300">
                    {(rule.support * 100).toFixed(2)}%{" "}
                    <span className="text-[10px] text-zinc-500">({rule.support_count})</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-200">
                    {(rule.confidence * 100).toFixed(1)}%
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-block rounded-md border px-2 py-0.5 font-mono font-bold ${liftBadgeClass}`}>
                      {rule.lift.toFixed(2)}x
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-400">{rule.conviction.toFixed(2)}</td>
                </tr>
              );
            })}
            {filteredRules.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  No association rules found. Try lowering Min Support or Min Confidence.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
