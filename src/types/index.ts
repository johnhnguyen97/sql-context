// Core types for SQL-Context MCP Server

export interface Config {
  dbPath: string;
  sqlFilesPath: string;
  embeddingModel: string;
  chunkSize: number;
  chunkOverlap: number;
  searchAlpha: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  cacheEmbeddings: boolean;
  autoRefresh: boolean;
}

export interface ParsedProcedure {
  name: string;
  filePath: string;
  fullText: string;
  parameters: Parameter[];
  variables: Variable[];
  tableReferences: TableReference[];
  procedureCalls: ProcedureCall[];
  ctes: CTE[];
  dynamicSQLs?: DynamicSQL[];
  tempTables: TempTable[];
  blocks: CodeBlock[];
  errorHandlers: ErrorHandler[];
  startLine: number;
  endLine: number;
  metadata: ProcedureMetadata;
}

export interface Parameter {
  name: string;
  dataType?: string;
  type?: string;
  isOutput?: boolean;
  defaultValue?: string | null;
}

export interface Variable {
  name: string;
  dataType?: string;
  type?: string;
  declarationLine?: number;
  defaultValue?: string | null;
  isDynamic?: boolean;
}

export interface TableReference {
  tableName: string;
  operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'MERGE';
  lineNumber: number;
}

export interface ProcedureCall {
  procedureName: string;
  lineNumber: number;
  parameters?: string[];
}

export interface CTE {
  name: string;
  query: string;
  startLine?: number;
  endLine?: number;
}

export interface TempTable {
  name: string;
  createStatement: string;
  lineNumber: number;
}

export interface CodeBlock {
  type: 'BEGIN_END' | 'IF' | 'WHILE' | 'TRY' | 'CATCH';
  content: string;
  startLine: number;
  endLine: number;
  nested?: CodeBlock[];
}

export interface ErrorHandler {
  type: 'TRY_CATCH';
  tryBlock: string;
  catchBlock: string;
  startLine: number;
  endLine: number;
}

export interface ProcedureMetadata {
  description?: string;
  author?: string;
  createdDate?: string;
  modifiedDate?: string;
  comments: string[];
}

export interface DynamicSQL {
  variableName: string;
  content: string;
  startLine?: number;
  endLine?: number;
  placeholders: TemplatePlaceholder[];
}

export interface TemplatePlaceholder {
  placeholder: string;
  name: string;
  replacement?: string;
}

export interface Chunk {
  id?: number;
  procedureName: string;
  filePath?: string;
  chunkType: ChunkType;
  chunkIndex: number;
  content: string;
  startLine: number;
  endLine: number;
  embedding?: Float32Array;
  metadata: ChunkMetadata;
}

export type ChunkType = 'metadata' | 'block' | 'cte' | 'error_handler' | 'operation';

export interface ChunkMetadata {
  tables: string[];
  procedures: string[];
  variables: string[];
  operations: string[];
}

export interface SearchResult {
  procedure: string;
  filePath: string;
  relevanceScore: number;
  matchedChunks: MatchedChunk[];
  dependencies?: Dependencies;
}

export interface MatchedChunk {
  type: ChunkType;
  content: string;
  lines: string;
  score: number;
}

export interface Dependencies {
  calls: string[];
  reads: string[];
  writes: string[];
  depth?: number;
}

export interface EmbeddingModel {
  name: string;
  dimensions: number;
  generate(text: string): Promise<Float32Array>;
}

export interface VectorSearchResult {
  chunkId: number;
  distance: number;
  chunk: Chunk;
}

export interface BM25SearchResult {
  chunkId: number;
  score: number;
  chunk: Chunk;
}

export interface HybridSearchResult {
  procedure: string;
  score: number;
  vectorScore: number;
  bm25Score: number;
  chunks: Chunk[];
}

export interface IndexStats {
  totalProcedures: number;
  totalChunks: number;
  totalTableReferences: number;
  totalProcedureCalls: number;
  indexedAt: Date;
  filesProcessed: number;
}

export interface DependencyNode {
  name: string;
  type: 'procedure' | 'table' | 'view' | 'function';
  level: number;
  children: DependencyNode[];
}

export interface Logger {
  debug(message: string, ...args: any[]): void;
  info(message: string, ...args: any[]): void;
  warn(message: string, ...args: any[]): void;
  error(message: string, ...args: any[]): void;
}
