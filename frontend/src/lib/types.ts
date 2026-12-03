export interface PhenotypeCount {
  phenotype: string;
  count: number;
}

export interface TopItemStat {
  item: string;
  count: number;
  support_pct: number;
}

export interface SampleTransactionPreview {
  Sample_ID: string;
  Primary_Phenotype: string;
  items: string[];
  item_count?: number;
}

export interface DatasetPreviewResponse {
  matched_count: number;
  returned_count: number;
  records: SampleTransactionPreview[];
}

export interface DatasetStats {
  total_transactions: number;
  unique_items: number;
  avg_items_per_transaction: number;
  sparsity: number;
  parquet_partitions: number;
  parquet_path: string;
  csv_path: string;
  generation_time_ms?: number;
  seed?: number;
  phenotype_distribution: PhenotypeCount[];
  top_items?: TopItemStat[];
  available_phenotypes: string[];
  sample_preview: SampleTransactionPreview[];
}

export interface AssociationRule {
  antecedent: string[];
  consequent: string[];
  antecedent_str: string;
  consequent_str: string;
  support: number;
  support_count: number;
  confidence: number;
  lift: number;
  conviction: number;
  itemset_size: number;
}

export interface FrequentItemset {
  items: string[];
  items_str: string;
  k: number;
  support_count: number;
  support: number;
}

export interface IterationStat {
  k: number;
  candidates_generated: number;
  candidates_pruned: number;
  frequent_itemsets: number;
  stage_ms: number;
}

export interface AprioriTelemetry {
  engine: string;
  execution_time_ms: number;
  total_transactions: number;
  min_support_count: number;
  spark_partitions: number;
  spark_threads: number;
  total_candidates: number;
  total_pruned: number;
  total_frequent_itemsets: number;
  total_rules_extracted: number;
  iteration_stats: IterationStat[];
}

export interface FPGrowthBenchmark {
  engine: string;
  execution_time_ms: number;
  total_transactions: number;
  spark_partitions: number;
  spark_threads: number;
  frequent_itemsets_count: number;
  rules_count: number;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: "mutation" | "expression" | "phenotype";
  max_lift: number;
  degree: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  rule_label: string;
  support: number;
  confidence: number;
  lift: number;
}

export interface NetworkGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface MineParameters {
  min_support: number;
  min_confidence: number;
  min_lift: number;
  max_len: number;
  target_phenotype: string;
  run_benchmark: boolean;
}

export interface MineResponse {
  parameters: MineParameters;
  rules: AssociationRule[];
  frequent_itemsets: FrequentItemset[];
  network_graph: NetworkGraphData;
  apriori_telemetry: AprioriTelemetry;
  fpgrowth_benchmark: FPGrowthBenchmark | null;
}

export interface HealthStatus {
  status: string;
  spark_active: boolean;
  spark_threads: number;
  dataset_ready: boolean;
  active_parquet_path: string;
}
