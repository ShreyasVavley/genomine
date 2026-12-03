"use client";

import React, { useMemo, useState } from "react";
import { GraphEdge, GraphNode, NetworkGraphData } from "@/lib/types";

interface NetworkGraphProps {
  graph: NetworkGraphData | null;
}

interface PositionedNode extends GraphNode {
  x: number;
  y: number;
}

export function NetworkGraph({ graph }: NetworkGraphProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const { positionedNodes, edges } = useMemo(() => {
    if (!graph || graph.nodes.length === 0) {
      return { positionedNodes: [] as PositionedNode[], edges: [] as GraphEdge[] };
    }

    const mutations = graph.nodes.filter((n) => n.kind !== "phenotype").slice(0, 14);
    const phenotypes = graph.nodes.filter((n) => n.kind === "phenotype").slice(0, 8);

    const width = 720;
    const height = 340;
    const result: PositionedNode[] = [];

    mutations.forEach((node, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const totalRows = Math.ceil(mutations.length / 2);
      const x = col === 0 ? 115 : 295;
      const y = 42 + (row * (height - 84)) / Math.max(totalRows - 1, 1);
      result.push({ ...node, x, y });
    });

    phenotypes.forEach((node, idx) => {
      const x = width - 135;
      const y =
        phenotypes.length === 1
          ? height / 2
          : 55 + (idx * (height - 110)) / Math.max(phenotypes.length - 1, 1);
      result.push({ ...node, x, y });
    });

    const nodeIds = new Set(result.map((n) => n.id));
    const filteredEdges = graph.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)).slice(0, 28);
    return { positionedNodes: result, edges: filteredEdges };
  }, [graph]);

  const nodeById = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    positionedNodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [positionedNodes]);

  const topFlows = useMemo(() => {
    return (graph?.edges || []).slice(0, 6);
  }, [graph]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5 lg:col-span-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
              CO-MUTATION &amp; PHENOTYPE ASSOCIATION NETWORK
            </h3>
            <p className="text-xs text-zinc-400">
              Hover over any driver gene, expression marker, or subtype node to inspect linked pathways
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]" />
              Gene / Marker
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
              Clinical Phenotype
            </span>
          </div>
        </div>

        {positionedNodes.length > 0 ? (
          <div className="overflow-hidden rounded-lg border border-[#1E1E24] bg-[#0A0A0B]">
            <svg viewBox="0 0 720 340" className="h-[320px] w-full">
              <defs>
                <marker
                  id="arrow-cyan"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#22D3EE" />
                </marker>
                <marker
                  id="arrow-gold"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B" />
                </marker>
              </defs>

              {edges.map((edge) => {
                const src = nodeById.get(edge.source);
                const dst = nodeById.get(edge.target);
                if (!src || !dst) return null;
                const isHighlighted =
                  hoveredNodeId === null || hoveredNodeId === src.id || hoveredNodeId === dst.id;
                const isPhenotypeEdge = dst.kind === "phenotype" || src.kind === "phenotype";
                const stroke = isPhenotypeEdge ? "#F59E0B" : "#22D3EE";
                const ctrlX = (src.x + dst.x) / 2;
                const ctrlY = (src.y + dst.y) / 2 - (src.x === dst.x ? 24 : 0);

                return (
                  <path
                    key={edge.id}
                    d={`M ${src.x} ${src.y} Q ${ctrlX} ${ctrlY} ${dst.x} ${dst.y}`}
                    fill="none"
                    stroke={stroke}
                    strokeOpacity={isHighlighted ? 0.65 : 0.1}
                    strokeWidth={Math.min(3.5, 1.0 + edge.lift / 4.5)}
                    markerEnd={isPhenotypeEdge ? "url(#arrow-gold)" : "url(#arrow-cyan)"}
                  />
                );
              })}

              {positionedNodes.map((node) => {
                const isPheno = node.kind === "phenotype";
                const isExpr = node.kind === "expression";
                const isActive =
                  hoveredNodeId === null ||
                  hoveredNodeId === node.id ||
                  edges.some(
                    (e) =>
                      (e.source === hoveredNodeId && e.target === node.id) ||
                      (e.target === hoveredNodeId && e.source === node.id)
                  );
                const fill = isPheno ? "#261B07" : isExpr ? "#0D242B" : "#141821";
                const stroke = isPheno ? "#F59E0B" : "#22D3EE";

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className="cursor-pointer"
                    opacity={isActive ? 1 : 0.25}
                  >
                    <rect
                      x={-68}
                      y={-14}
                      width={136}
                      height={28}
                      rx={7}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={hoveredNodeId === node.id ? 2 : 1.1}
                    />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fill="#F4F4F5"
                      fontSize={10.5}
                      fontFamily="monospace"
                      fontWeight={600}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div className="flex h-[320px] items-center justify-center rounded-lg border border-[#1E1E24] bg-[#0A0A0B] text-sm text-zinc-500">
            No co-occurrence graph edges available for current filters.
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[#24242B] bg-[#121215] p-5 lg:col-span-4">
        <h3 className="text-sm font-semibold tracking-wide text-zinc-100">
          TOP PATHWAY LINKS (BY LIFT)
        </h3>
        <p className="mb-3 text-xs text-zinc-400">
          Strongest co-occurring gene &rarr; phenotype associations
        </p>
        <div className="space-y-2.5">
          {topFlows.length > 0 ? (
            topFlows.map((edge) => (
              <div
                key={edge.id}
                className="rounded-lg border border-[#222229] bg-[#0A0A0B] p-3 transition hover:border-[#22D3EE]/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-zinc-100">
                    {edge.source} <span className="text-[#22D3EE]">&rarr;</span>{" "}
                    <span className="text-[#F59E0B]">{edge.target}</span>
                  </span>
                  <span className="rounded bg-[#F59E0B]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#F59E0B]">
                    {edge.lift.toFixed(2)}x
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Conf: {(edge.confidence * 100).toFixed(1)}%</span>
                  <span>Supp: {(edge.support * 100).toFixed(2)}%</span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-zinc-500">Run mining to inspect pathway links.</p>
          )}
        </div>
      </div>
    </div>
  );
}
