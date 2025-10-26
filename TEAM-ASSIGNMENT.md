# SQL-Context Team Assignment - 3 AI Agents

This document assigns implementation tasks to 3 AI coding agents for parallel development.

---

## 👥 Team Structure

**Agent Alice** (Senior - Parser & Core Logic Specialist)
**Agent Bob** (Mid - Database & Search Specialist)
**Agent Charlie** (Mid - Tools & Integration Specialist)

**Timeline:** 3-4 weeks (assuming ~40 hours/week per agent)

---

## 🤖 Agent Alice - Senior Backend Developer

**Focus:** T-SQL Parser, Hybrid Search, Main Indexer

**Total Tasks:** 8 tasks
**Estimated Time:** ~32 hours
**Complexity:** Mostly 🔴 Hard and 🟡 Medium

### Week 1: Parser Foundation (14 hours)

#### Task A1: Regex Patterns for T-SQL
**File:** `src/parser/patterns.ts`
**Time:** 6 hours
**Complexity:** 🔴 Hard

Create regex patterns to extract:
```typescript
export const PATTERNS = {
    procedureHeader: /CREATE\s+PROCEDURE\s+(\[?[\w.]+\]?)\s*(.*?)AS/is,
    parameters: /@(\w+)\s+([\w()]+)(?:\s*=\s*([^,]+))?,?/g,
    tableSelect: /SELECT.*?FROM\s+(\[?[\w.]+\]?)/gis,
    tableUpdate: /UPDATE\s+(\[?[\w.]+\]?)/gis,
    tableInsert: /INSERT\s+INTO\s+(\[?[\w.]+\]?)/gis,
    tableDelete: /DELETE\s+FROM\s+(\[?[\w.]+\]?)/gis,
    execProc: /EXEC(?:UTE)?\s+(\[?[\w.]+\]?)/gis,
    cte: /;?\s*WITH\s+(\w+)\s+AS\s*\((.*?)\)/gis,
    tempTable: /CREATE\s+TABLE\s+(#[\w]+)/gis,
    beginEnd: /BEGIN(.*?)END/gis,
    tryCatch: /BEGIN\s+TRY(.*?)END\s+TRY\s+BEGIN\s+CATCH(.*?)END\s+CATCH/gis,
    variable: /DECLARE\s+@(\w+)\s+([\w()]+)/gis,
    comment: /--.*$|\/\*[\s\S]*?\*\//gm
};
```

**Deliverables:**
- [ ] All regex patterns defined
- [ ] Test with 10+ real SQL examples
- [ ] Handle edge cases (nested blocks, multiple CTEs)
- [ ] Export pattern object

---

#### Task A2: T-SQL Parser Implementation
**File:** `src/parser/tsql-parser.ts`
**Time:** 8 hours
**Complexity:** 🔴 Hard
**Dependencies:** Task A1

Implement main parser:
```typescript
import { PATTERNS } from './patterns.js';
import type { ParsedProcedure } from '../types/index.js';

export function parseProcedure(
    sqlText: string,
    filePath: string
): ParsedProcedure {
    const procedure: ParsedProcedure = {
        name: extractProcedureName(sqlText),
        filePath,
        fullText: sqlText,
        parameters: extractParameters(sqlText),
        variables: extractVariables(sqlText),
        tableReferences: extractTableReferences(sqlText),
        procedureCalls: extractProcedureCalls(sqlText),
        ctes: extractCTEs(sqlText),
        tempTables: extractTempTables(sqlText),
        blocks: extractBlocks(sqlText),
        errorHandlers: extractErrorHandlers(sqlText),
        startLine: 1,
        endLine: sqlText.split('\n').length,
        metadata: extractMetadata(sqlText)
    };

    return procedure;
}

function extractProcedureName(sql: string): string {
    // Use PATTERNS.procedureHeader
}

function extractParameters(sql: string): Parameter[] {
    // Use PATTERNS.parameters
}

// ... implement all extraction functions
```

**Deliverables:**
- [ ] Main `parseProcedure` function
- [ ] All extraction helper functions
- [ ] Error handling (graceful failure on malformed SQL)
- [ ] Tests: 5 simple, 5 complex procedures
- [ ] Performance: Parse 100 procs in <10 seconds

---

### Week 2: Search & Chunking (10 hours)

#### Task A3: Smart Chunking
**File:** `src/parser/chunker.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task A2

```typescript
import type { ParsedProcedure, Chunk, ChunkMetadata } from '../types/index.js';

export interface ChunkingConfig {
    maxLines: number;      // Default: 150
    overlapRatio: number;  // Default: 0.2
}

export function chunkProcedure(
    parsed: ParsedProcedure,
    config: ChunkingConfig = { maxLines: 150, overlapRatio: 0.2 }
): Chunk[] {
    const chunks: Chunk[] = [];

    // Chunk 1: Always create metadata chunk
    chunks.push(createMetadataChunk(parsed));

    // Chunk 2-N: CTEs
    for (const cte of parsed.ctes) {
        chunks.push({
            procedureName: parsed.name,
            chunkType: 'cte',
            chunkIndex: chunks.length,
            content: cte.query,
            startLine: cte.startLine,
            endLine: cte.endLine,
            metadata: extractChunkMetadata(cte.query, parsed)
        });
    }

    // Chunk N+1...: Logical blocks with overlap
    // ... implement block chunking with 20% overlap

    return chunks;
}

function createMetadataChunk(parsed: ParsedProcedure): Chunk {
    return {
        procedureName: parsed.name,
        chunkType: 'metadata',
        chunkIndex: 0,
        content: generateMetadataSummary(parsed),
        startLine: 1,
        endLine: 1,
        metadata: {
            tables: parsed.tableReferences.map(t => t.tableName),
            procedures: parsed.procedureCalls.map(p => p.procedureName),
            variables: parsed.variables.map(v => v.name),
            operations: parsed.tableReferences.map(t => t.operation)
        }
    };
}
```

**Deliverables:**
- [ ] `chunkProcedure` function
- [ ] Metadata chunk always first
- [ ] 20% overlap between chunks
- [ ] Tests: Small proc (2-3 chunks), large proc (10+ chunks)

---

#### Task A4: Hybrid Search Implementation
**File:** `src/search/hybrid-search.ts`
**Time:** 6 hours
**Complexity:** 🔴 Hard
**Dependencies:** Task B3 (BM25), Task B4 (Vector)

```typescript
import { BM25Search } from './bm25.js';
import { VectorSearch } from './vector-search.js';
import { EmbeddingGenerator } from '../embeddings/generator.js';
import type { SearchResult, HybridSearchResult } from '../types/index.js';

export class HybridSearch {
    constructor(
        private bm25: BM25Search,
        private vector: VectorSearch,
        private embedder: EmbeddingGenerator
    ) {}

    async search(
        query: string,
        topK: number = 5,
        alpha: number = 0.5  // BM25 weight (0-1)
    ): Promise<SearchResult[]> {
        // 1. Generate query embedding
        const queryEmbedding = await this.embedder.generateEmbedding(query);

        // 2. BM25 search (keyword matching)
        const bm25Results = this.bm25.search(query, topK * 2);

        // 3. Vector search (semantic matching)
        const vectorResults = this.vector.search(queryEmbedding, topK * 2);

        // 4. Merge results with weighted scores
        const merged = this.mergeResults(bm25Results, vectorResults, alpha);

        // 5. Group by procedure and rank
        const grouped = this.groupByProcedure(merged);

        // 6. Return top K
        return grouped.slice(0, topK);
    }

    private mergeResults(
        bm25: any[],
        vector: any[],
        alpha: number
    ): HybridSearchResult[] {
        const scoreMap = new Map<number, number>();

        // Normalize BM25 scores (0-1)
        const maxBM25 = Math.max(...bm25.map(r => r.score));
        for (const result of bm25) {
            const normalized = result.score / maxBM25;
            scoreMap.set(result.chunkId, alpha * normalized);
        }

        // Add vector scores (already 0-1 from cosine similarity)
        for (const result of vector) {
            const existing = scoreMap.get(result.chunkId) || 0;
            scoreMap.set(result.chunkId, existing + (1 - alpha) * result.similarity);
        }

        // Sort by combined score
        return Array.from(scoreMap.entries())
            .map(([id, score]) => ({ chunkId: id, score }))
            .sort((a, b) => b.score - a.score);
    }

    private groupByProcedure(results: HybridSearchResult[]): SearchResult[] {
        // Group chunks by procedure
        // Select top 5 chunks per procedure
        // Include metadata chunk always
        // Format as SearchResult[]
    }
}
```

**Deliverables:**
- [ ] `HybridSearch` class
- [ ] Weighted score merging
- [ ] Grouping by procedure
- [ ] Tests: Alpha=0, 0.5, 1.0 produces different results
- [ ] Performance: <100ms

---

### Week 3: Main Indexer (8 hours)

#### Task A5: Main Indexer Implementation
**File:** `src/indexer/indexer.ts`
**Time:** 8 hours
**Complexity:** 🔴 Hard
**Dependencies:** Tasks A2, A3, C1 (FileScanner), C2 (HashTracker), B5 (EmbeddingGenerator)

```typescript
import { parseProcedure } from '../parser/tsql-parser.js';
import { chunkProcedure } from '../parser/chunker.js';
import { EmbeddingGenerator } from '../embeddings/generator.js';
import { FileScanner } from './file-scanner.js';
import { HashTracker } from './hash-tracker.js';
import type { IndexStats } from '../types/index.js';
import type Database from 'better-sqlite3';

export class Indexer {
    constructor(
        private db: Database.Database,
        private embedder: EmbeddingGenerator,
        private scanner: FileScanner,
        private hashTracker: HashTracker
    ) {}

    async indexFiles(path: string): Promise<IndexStats> {
        const startTime = Date.now();
        const stats: IndexStats = {
            totalProcedures: 0,
            totalChunks: 0,
            totalTableReferences: 0,
            totalProcedureCalls: 0,
            filesProcessed: 0,
            indexedAt: new Date()
        };

        // 1. Scan for SQL files
        const files = this.scanner.scanDirectory(path);

        // 2. Check which files are new/changed
        const filesToIndex = files.filter(file => {
            const content = this.scanner.readFile(file);
            const hash = computeHash(content);
            return this.hashTracker.hasChanged(file, hash);
        });

        console.log(`Found ${files.length} files, ${filesToIndex.length} need indexing`);

        // 3. Process each file
        for (const file of filesToIndex) {
            try {
                await this.indexFile(file, stats);
            } catch (err) {
                console.error(`Failed to index ${file}:`, err);
            }
        }

        const timeMs = Date.now() - startTime;
        console.log(`Indexed ${stats.totalProcedures} procedures in ${timeMs}ms`);

        return stats;
    }

    private async indexFile(filePath: string, stats: IndexStats): Promise<void> {
        // 1. Read and hash file
        const content = this.scanner.readFile(filePath);
        const hash = computeHash(content);

        // 2. Parse procedure
        const parsed = parseProcedure(content, filePath);

        // 3. Chunk procedure
        const chunks = chunkProcedure(parsed);

        // 4. Generate embeddings (batch for performance)
        const texts = chunks.map(c => c.content);
        const embeddings = await this.embedder.generateBatch(texts);

        // 5. Store in database (transaction)
        this.db.transaction(() => {
            // Delete old data for this procedure
            this.db.prepare('DELETE FROM chunks WHERE procedure_name = ?')
                .run(parsed.name);

            // Insert procedure metadata
            this.db.prepare(`
                INSERT OR REPLACE INTO procedures
                (name, file_path, file_hash, full_text, parameters_json)
                VALUES (?, ?, ?, ?, ?)
            `).run(
                parsed.name,
                filePath,
                hash,
                parsed.fullText,
                JSON.stringify(parsed.parameters)
            );

            // Insert chunks with embeddings
            const insertChunk = this.db.prepare(`
                INSERT INTO chunks
                (procedure_name, file_path, chunk_type, chunk_index,
                 content, start_line, end_line, embedding, metadata_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];
                const embedding = embeddings[i];
                const embeddingBlob = Buffer.from(embedding.buffer);

                insertChunk.run(
                    chunk.procedureName,
                    filePath,
                    chunk.chunkType,
                    i,
                    chunk.content,
                    chunk.startLine,
                    chunk.endLine,
                    embeddingBlob,
                    JSON.stringify(chunk.metadata)
                );
            }

            // Insert dependencies
            this.insertDependencies(parsed);

        })();

        // 6. Update hash
        this.hashTracker.updateHash(filePath, hash);

        // 7. Update stats
        stats.totalProcedures++;
        stats.totalChunks += chunks.length;
        stats.totalTableReferences += parsed.tableReferences.length;
        stats.totalProcedureCalls += parsed.procedureCalls.length;
        stats.filesProcessed++;
    }

    private insertDependencies(parsed: ParsedProcedure): void {
        const insertDep = this.db.prepare(`
            INSERT OR IGNORE INTO dependencies
            (source_proc, target_object, object_type, reference_type, line_number)
            VALUES (?, ?, ?, ?, ?)
        `);

        // Table dependencies
        for (const ref of parsed.tableReferences) {
            const refType = ref.operation === 'SELECT' ? 'reads' : 'writes';
            insertDep.run(
                parsed.name,
                ref.tableName,
                'table',
                refType,
                ref.lineNumber
            );
        }

        // Procedure dependencies
        for (const call of parsed.procedureCalls) {
            insertDep.run(
                parsed.name,
                call.procedureName,
                'procedure',
                'calls',
                call.lineNumber
            );
        }
    }
}

function computeHash(content: string): string {
    // Simple hash for now (use crypto in production)
    return require('crypto')
        .createHash('md5')
        .update(content)
        .digest('hex');
}
```

**Deliverables:**
- [ ] `Indexer` class with `indexFiles` method
- [ ] Incremental indexing (skip unchanged files)
- [ ] Batch embedding generation
- [ ] Transaction-based storage
- [ ] Dependency insertion
- [ ] Statistics tracking
- [ ] Tests: Index 10 files, verify all data stored
- [ ] Performance: 100+ procedures/minute

---

### Alice's Final Tasks

#### Task A6: MCP Server Entry Point
**File:** `src/index.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium
**Dependencies:** All Charlie's tools (C3-C7)

```typescript
#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './utils/config.js';
import { createLogger } from './utils/logger.js';
import { initializeDatabase } from './storage/database.js';

// Import all tools
import { registerIndexTool } from './tools/index-tool.js';
import { registerSearchTool } from './tools/search-tool.js';
import { registerGetProcedureTool } from './tools/get-procedure-tool.js';
import { registerAnalyzeDependenciesTool } from './tools/analyze-deps-tool.js';
import { registerRefreshTool } from './tools/refresh-tool.js';

async function main() {
    // Load configuration
    const config = loadConfig();
    const logger = createLogger(config.logLevel);

    logger.info('Starting SQL-Context MCP Server...');

    // Initialize database
    const db = initializeDatabase(config.dbPath, logger);

    // Create MCP server
    const server = new McpServer({
        name: 'sql-context',
        version: '0.1.0'
    });

    // Register all tools
    registerIndexTool(server, db, config, logger);
    registerSearchTool(server, db, config, logger);
    registerGetProcedureTool(server, db, logger);
    registerAnalyzeDependenciesTool(server, db, logger);
    registerRefreshTool(server, db, config, logger);

    logger.info('Registered 5 MCP tools');

    // Connect via stdio
    const transport = new StdioServerTransport();
    await server.connect(transport);

    logger.info('SQL-Context MCP Server ready');
}

// Error handling
main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\nShutting down...');
    process.exit(0);
});
```

**Deliverables:**
- [ ] Server initialization
- [ ] All tools registered
- [ ] Stdio transport connected
- [ ] Error handling
- [ ] Graceful shutdown
- [ ] Tests: Server starts and responds to requests

---

## 🤖 Agent Bob - Database & Search Specialist

**Focus:** Database, Storage, Search Implementation

**Total Tasks:** 10 tasks
**Estimated Time:** ~28 hours
**Complexity:** Mostly 🟡 Medium

### Week 1: Database Foundation (10 hours)

#### Task B1: Database Wrapper
**File:** `src/storage/database.ts`
**Time:** 3 hours
**Complexity:** 🟡 Medium

```typescript
import Database from 'better-sqlite3';
import { DatabaseSchema } from './schema.js';
import type { Logger } from '../types/index.js';

export function initializeDatabase(
    dbPath: string,
    logger: Logger
): Database.Database {
    logger.info(`Opening database: ${dbPath}`);

    // Create database connection
    const db = new Database(dbPath);

    // Optimize for performance
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('cache_size = -64000'); // 64MB cache
    db.pragma('temp_store = MEMORY');

    // Initialize schema
    const schema = new DatabaseSchema(db, logger);
    schema.initializeSchema();

    logger.info('Database initialized');

    return db;
}

export class DatabaseWrapper {
    constructor(private db: Database.Database) {}

    transaction<T>(fn: () => T): T {
        const trans = this.db.transaction(fn);
        return trans();
    }

    prepare(sql: string): Database.Statement {
        return this.db.prepare(sql);
    }

    close(): void {
        this.db.close();
    }
}
```

**Deliverables:**
- [ ] Database initialization function
- [ ] Performance pragmas set
- [ ] Schema initialization
- [ ] Transaction wrapper
- [ ] Tests: Create DB, verify schema, transactions work

---

#### Task B2: Embedding Storage
**File:** `src/storage/embedding-storage.ts`
**Time:** 3 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B1

```typescript
import type Database from 'better-sqlite3';

export class EmbeddingStorage {
    private saveStmt: Database.Statement;
    private getStmt: Database.Statement;
    private getAllStmt: Database.Statement;

    constructor(private db: Database.Database) {
        this.saveStmt = db.prepare(`
            UPDATE chunks
            SET embedding = ?
            WHERE id = ?
        `);

        this.getStmt = db.prepare(`
            SELECT embedding
            FROM chunks
            WHERE id = ?
        `);

        this.getAllStmt = db.prepare(`
            SELECT id, embedding
            FROM chunks
            WHERE embedding IS NOT NULL
        `);
    }

    saveEmbedding(chunkId: number, embedding: Float32Array): void {
        const blob = this.embeddingToBlob(embedding);
        this.saveStmt.run(blob, chunkId);
    }

    getEmbedding(chunkId: number): Float32Array | null {
        const row = this.getStmt.get(chunkId) as { embedding: Buffer } | undefined;
        if (!row) return null;
        return this.blobToEmbedding(row.embedding);
    }

    getAllEmbeddings(): Map<number, Float32Array> {
        const rows = this.getAllStmt.all() as { id: number; embedding: Buffer }[];
        const map = new Map<number, Float32Array>();

        for (const row of rows) {
            map.set(row.id, this.blobToEmbedding(row.embedding));
        }

        return map;
    }

    private embeddingToBlob(embedding: Float32Array): Buffer {
        return Buffer.from(embedding.buffer);
    }

    private blobToEmbedding(blob: Buffer): Float32Array {
        return new Float32Array(blob.buffer, blob.byteOffset, blob.length / 4);
    }
}
```

**Deliverables:**
- [ ] Save/get embeddings to/from BLOBs
- [ ] Float32Array ↔ Buffer conversion (lossless)
- [ ] Bulk retrieval
- [ ] Tests: Store 100 embeddings, verify lossless conversion

---

#### Task B3: BM25 Search (FTS5)
**File:** `src/search/bm25.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B1

```typescript
import type Database from 'better-sqlite3';
import type { BM25SearchResult, Chunk } from '../types/index.js';

export class BM25Search {
    private searchStmt: Database.Statement;

    constructor(private db: Database.Database) {
        // FTS5 search with BM25 ranking
        this.searchStmt = db.prepare(`
            SELECT
                chunks.id as chunkId,
                chunks.procedure_name,
                chunks.content,
                chunks.chunk_type,
                chunks.start_line,
                chunks.end_line,
                chunks.metadata_json,
                chunks_fts.rank as score
            FROM chunks_fts
            JOIN chunks ON chunks.id = chunks_fts.rowid
            WHERE chunks_fts MATCH ?
            ORDER BY rank
            LIMIT ?
        `);
    }

    search(query: string, limit: number = 10): BM25SearchResult[] {
        // Sanitize query for FTS5
        const sanitized = this.sanitizeQuery(query);

        const rows = this.searchStmt.all(sanitized, limit) as any[];

        return rows.map(row => ({
            chunkId: row.chunkId,
            score: Math.abs(row.score), // FTS5 rank is negative
            chunk: {
                id: row.chunkId,
                procedureName: row.procedure_name,
                chunkType: row.chunk_type,
                chunkIndex: 0, // Not needed for search results
                content: row.content,
                startLine: row.start_line,
                endLine: row.end_line,
                metadata: JSON.parse(row.metadata_json)
            }
        }));
    }

    private sanitizeQuery(query: string): string {
        // Remove special FTS5 characters
        return query
            .replace(/[():"*]/g, ' ')
            .trim()
            .split(/\s+/)
            .filter(word => word.length > 0)
            .join(' OR ');
    }
}
```

**Deliverables:**
- [ ] BM25Search class
- [ ] FTS5 query with ranking
- [ ] Query sanitization
- [ ] Tests: Search returns relevant results
- [ ] Performance: <10ms for 1000 docs

---

### Week 2: Vector Search & Embeddings (9 hours)

#### Task B4: Vector Search
**File:** `src/search/vector-search.ts`
**Time:** 5 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B2

```typescript
import type { VectorSearchResult, Chunk } from '../types/index.js';

export class VectorSearch {
    constructor(
        private embeddings: Map<number, Float32Array>,
        private chunks: Map<number, Chunk>
    ) {}

    search(
        queryEmbedding: Float32Array,
        limit: number = 10
    ): VectorSearchResult[] {
        const results: VectorSearchResult[] = [];

        // Compute cosine similarity for all embeddings
        for (const [chunkId, embedding] of this.embeddings) {
            const similarity = cosineSimilarity(queryEmbedding, embedding);
            const chunk = this.chunks.get(chunkId);

            if (chunk) {
                results.push({
                    chunkId,
                    distance: 1 - similarity, // Convert similarity to distance
                    chunk,
                    similarity
                });
            }
        }

        // Sort by similarity (descending)
        results.sort((a, b) => b.similarity - a.similarity);

        // Return top K
        return results.slice(0, limit);
    }
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length) {
        throw new Error('Vectors must have same dimensions');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) {
        return 0;
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}
```

**Deliverables:**
- [ ] VectorSearch class
- [ ] Cosine similarity function
- [ ] Ranking by similarity
- [ ] Tests: Similar vectors rank high, dissimilar low
- [ ] Performance: <100ms for 1000 vectors

---

#### Task B5: Embedding Generator
**File:** `src/embeddings/generator.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium

```typescript
import { pipeline, Pipeline } from '@xenova/transformers';
import type { EmbeddingModel } from '../types/index.js';

export class EmbeddingGenerator implements EmbeddingModel {
    name: string;
    dimensions: number = 384; // all-MiniLM-L6-v2
    private pipeline?: Pipeline;

    constructor(modelName: string = 'Xenova/all-MiniLM-L6-v2') {
        this.name = modelName;
    }

    async initialize(): Promise<void> {
        console.log(`Loading embedding model: ${this.name}...`);
        this.pipeline = await pipeline('feature-extraction', this.name);
        console.log('Model loaded');
    }

    async generateEmbedding(text: string): Promise<Float32Array> {
        if (!this.pipeline) {
            throw new Error('Model not initialized. Call initialize() first.');
        }

        const result = await this.pipeline(text, {
            pooling: 'mean',
            normalize: true
        });

        return result.data as Float32Array;
    }

    async generateBatch(texts: string[]): Promise<Float32Array[]> {
        if (!this.pipeline) {
            throw new Error('Model not initialized. Call initialize() first.');
        }

        // Process in batches for better performance
        const batchSize = 32;
        const results: Float32Array[] = [];

        for (let i = 0; i < texts.length; i += batchSize) {
            const batch = texts.slice(i, i + batchSize);
            const batchResults = await this.pipeline(batch, {
                pooling: 'mean',
                normalize: true
            });

            // Extract individual embeddings
            for (let j = 0; j < batch.length; j++) {
                const start = j * this.dimensions;
                const embedding = batchResults.data.slice(start, start + this.dimensions);
                results.push(embedding);
            }
        }

        return results;
    }
}
```

**Deliverables:**
- [ ] EmbeddingGenerator class
- [ ] Model loading and initialization
- [ ] Single and batch generation
- [ ] Normalization (pooling + normalize)
- [ ] Tests: Generate embedding, check dimensions (384)
- [ ] Test: Similar text has high similarity

---

### Week 3: Dependencies (9 hours)

#### Task B6: Dependency Analyzer
**File:** `src/dependencies/analyzer.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B1

```typescript
import type Database from 'better-sqlite3';
import type { Dependencies } from '../types/index.js';

export class DependencyAnalyzer {
    constructor(private db: Database.Database) {}

    analyzeProcedure(procedureName: string): Dependencies {
        // Tables this procedure reads from
        const reads = this.db.prepare(`
            SELECT DISTINCT target_object
            FROM dependencies
            WHERE source_proc = ?
            AND object_type = 'table'
            AND reference_type = 'reads'
        `).all(procedureName).map((r: any) => r.target_object);

        // Tables this procedure writes to
        const writes = this.db.prepare(`
            SELECT DISTINCT target_object
            FROM dependencies
            WHERE source_proc = ?
            AND object_type = 'table'
            AND reference_type = 'writes'
        `).all(procedureName).map((r: any) => r.target_object);

        // Procedures this one calls
        const calls = this.db.prepare(`
            SELECT DISTINCT target_object
            FROM dependencies
            WHERE source_proc = ?
            AND object_type = 'procedure'
            AND reference_type = 'calls'
        `).all(procedureName).map((r: any) => r.target_object);

        return { calls, reads, writes };
    }

    getCallers(procedureName: string): string[] {
        // Procedures that call this one
        return this.db.prepare(`
            SELECT DISTINCT source_proc
            FROM dependencies
            WHERE target_object = ?
            AND object_type = 'procedure'
            AND reference_type = 'calls'
        `).all(procedureName).map((r: any) => r.source_proc);
    }
}
```

**Deliverables:**
- [ ] DependencyAnalyzer class
- [ ] Analyze reads/writes/calls
- [ ] Reverse lookup (getCallers)
- [ ] Tests: Verify dependency extraction

---

#### Task B7: Dependency Graph Builder
**File:** `src/dependencies/graph-builder.ts`
**Time:** 5 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B6

```typescript
import { DependencyAnalyzer } from './analyzer.js';
import type { DependencyNode } from '../types/index.js';

export class GraphBuilder {
    constructor(private analyzer: DependencyAnalyzer) {}

    buildDependencyTree(
        procedureName: string,
        depth: number = 1,
        visitedProcs: Set<string> = new Set()
    ): DependencyNode {
        // Prevent infinite loops
        if (visitedProcs.has(procedureName)) {
            return {
                name: procedureName,
                type: 'procedure',
                level: depth,
                children: [] // Circular reference detected
            };
        }

        visitedProcs.add(procedureName);

        const deps = this.analyzer.analyzeProcedure(procedureName);
        const children: DependencyNode[] = [];

        // Add called procedures as children
        if (depth > 0) {
            for (const calledProc of deps.calls) {
                children.push(
                    this.buildDependencyTree(calledProc, depth - 1, new Set(visitedProcs))
                );
            }
        }

        // Add table dependencies
        for (const table of deps.reads) {
            children.push({
                name: table,
                type: 'table',
                level: depth,
                children: []
            });
        }

        for (const table of deps.writes) {
            children.push({
                name: `${table} (WRITE)`,
                type: 'table',
                level: depth,
                children: []
            });
        }

        return {
            name: procedureName,
            type: 'procedure',
            level: depth,
            children
        };
    }

    formatTree(node: DependencyNode, indent: string = ''): string {
        let result = `${indent}${node.name}\n`;

        for (const child of node.children) {
            result += this.formatTree(child, indent + '  ');
        }

        return result;
    }
}
```

**Deliverables:**
- [ ] GraphBuilder class
- [ ] Recursive tree building
- [ ] Depth limiting
- [ ] Circular dependency handling
- [ ] Tree formatting
- [ ] Tests: Build tree, verify structure, test circular refs

---

## 🤖 Agent Charlie - Tools & Integration Specialist

**Focus:** Utility modules, File operations, MCP Tools

**Total Tasks:** 13 tasks
**Estimated Time:** ~30 hours
**Complexity:** Mostly 🟢 Easy and 🟡 Medium

### Week 1: Foundation & Utils (8 hours)

#### Task C1: File Scanner
**File:** `src/indexer/file-scanner.ts`
**Time:** 2 hours
**Complexity:** 🟢 Easy

```typescript
import * as fs from 'fs';
import * as path from 'path';

export class FileScanner {
    scanDirectory(dirPath: string): string[] {
        const sqlFiles: string[] = [];

        const scanRecursive = (dir: string) => {
            if (!fs.existsSync(dir)) {
                throw new Error(`Directory not found: ${dir}`);
            }

            const entries = fs.readdirSync(dir, { withFileTypes: true });

            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);

                if (entry.isDirectory()) {
                    scanRecursive(fullPath);
                } else if (entry.isFile() && entry.name.endsWith('.sql')) {
                    sqlFiles.push(fullPath);
                }
            }
        };

        scanRecursive(dirPath);
        return sqlFiles;
    }

    readFile(filePath: string): string {
        return fs.readFileSync(filePath, 'utf-8');
    }
}
```

**Deliverables:**
- [ ] FileScanner class
- [ ] Recursive directory scanning
- [ ] Filter for .sql files
- [ ] File reading
- [ ] Tests: Scan test directory, find all .sql files

---

#### Task C2: Hash Tracker
**File:** `src/indexer/hash-tracker.ts`
**Time:** 2 hours
**Complexity:** 🟢 Easy
**Dependencies:** Task B1

```typescript
import type Database from 'better-sqlite3';
import * as crypto from 'crypto';

export class HashTracker {
    private getHashStmt: Database.Statement;
    private updateHashStmt: Database.Statement;

    constructor(private db: Database.Database) {
        this.getHashStmt = db.prepare(`
            SELECT file_hash
            FROM procedures
            WHERE file_path = ?
        `);

        this.updateHashStmt = db.prepare(`
            UPDATE procedures
            SET file_hash = ?
            WHERE file_path = ?
        `);
    }

    getStoredHash(filePath: string): string | null {
        const row = this.getHashStmt.get(filePath) as { file_hash: string } | undefined;
        return row?.file_hash || null;
    }

    hasChanged(filePath: string, currentHash: string): boolean {
        const stored = this.getStoredHash(filePath);
        return stored !== currentHash;
    }

    updateHash(filePath: string, hash: string): void {
        this.updateHashStmt.run(hash, filePath);
    }
}

export function computeFileHash(content: string): string {
    return crypto.createHash('md5').update(content).digest('hex');
}
```

**Deliverables:**
- [ ] HashTracker class
- [ ] Get/update hash methods
- [ ] Change detection
- [ ] Tests: Detect changed vs unchanged files

---

#### Task C3: Logger Utility
**File:** `src/utils/logger.ts`
**Time:** 1 hour
**Complexity:** 🟢 Easy

```typescript
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
    debug(message: string, ...args: any[]): void;
    info(message: string, ...args: any[]): void;
    warn(message: string, ...args: any[]): void;
    error(message: string, ...args: any[]): void;
}

export class ConsoleLogger implements Logger {
    constructor(private level: LogLevel = 'info') {}

    private shouldLog(level: LogLevel): boolean {
        const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
        const currentIndex = levels.indexOf(this.level);
        const messageIndex = levels.indexOf(level);
        return messageIndex >= currentIndex;
    }

    debug(message: string, ...args: any[]): void {
        if (this.shouldLog('debug')) {
            console.debug(`[DEBUG] ${message}`, ...args);
        }
    }

    info(message: string, ...args: any[]): void {
        if (this.shouldLog('info')) {
            console.log(`[INFO] ${message}`, ...args);
        }
    }

    warn(message: string, ...args: any[]): void {
        if (this.shouldLog('warn')) {
            console.warn(`[WARN] ${message}`, ...args);
        }
    }

    error(message: string, ...args: any[]): void {
        if (this.shouldLog('error')) {
            console.error(`[ERROR] ${message}`, ...args);
        }
    }
}

export function createLogger(level: LogLevel = 'info'): Logger {
    return new ConsoleLogger(level);
}
```

**Deliverables:**
- [ ] Logger interface
- [ ] ConsoleLogger implementation
- [ ] Log level filtering
- [ ] Tests: Verify level filtering works

---

#### Task C4: Config Loader
**File:** `src/utils/config.ts`
**Time:** 1 hour
**Complexity:** �� Easy

```typescript
import * as dotenv from 'dotenv';
import type { Config } from '../types/index.js';

dotenv.config();

export function loadConfig(): Config {
    // Required fields
    const dbPath = process.env.SQL_CONTEXT_DB;
    const sqlFilesPath = process.env.SQL_FILES_PATH;

    if (!dbPath) {
        throw new Error('SQL_CONTEXT_DB environment variable is required');
    }

    if (!sqlFilesPath) {
        throw new Error('SQL_FILES_PATH environment variable is required');
    }

    // Optional fields with defaults
    return {
        dbPath,
        sqlFilesPath,
        embeddingModel: process.env.EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2',
        chunkSize: parseInt(process.env.CHUNK_SIZE || '150'),
        chunkOverlap: parseFloat(process.env.CHUNK_OVERLAP || '0.2'),
        searchAlpha: parseFloat(process.env.SEARCH_ALPHA || '0.5'),
        logLevel: (process.env.LOG_LEVEL as any) || 'info',
        cacheEmbeddings: process.env.CACHE_EMBEDDINGS !== 'false',
        autoRefresh: process.env.AUTO_REFRESH === 'true'
    };
}
```

**Deliverables:**
- [ ] loadConfig function
- [ ] Read from env vars
- [ ] Validate required fields
- [ ] Defaults for optional fields
- [ ] Tests: Valid config, missing required fields

---

#### Task C5: Helper Utilities
**File:** `src/utils/helpers.ts`
**Time:** 2 hours
**Complexity:** 🟢 Easy

```typescript
import * as fs from 'fs';
import * as path from 'path';

export function ensureDirectory(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
}

export function fileExists(filePath: string): boolean {
    return fs.existsSync(filePath);
}

export function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

export function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${(ms / 60000).toFixed(1)}m`;
}

export function truncateText(text: string, maxLength: number = 100): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}
```

**Deliverables:**
- [ ] Directory management
- [ ] File existence check
- [ ] Formatting utilities (bytes, duration, text)
- [ ] Tests: All helper functions

---

### Week 2: MCP Tools (14 hours)

#### Task C6: index_sql_files Tool
**File:** `src/tools/index-tool.ts`
**Time:** 3 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task A5 (Indexer)

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { Indexer } from '../indexer/indexer.js';
import type Database from 'better-sqlite3';
import type { Config, Logger } from '../types/index.js';

export function registerIndexTool(
    server: McpServer,
    db: Database.Database,
    config: Config,
    logger: Logger
): void {
    server.registerTool(
        'index_sql_files',
        {
            title: 'Index SQL Files',
            description: 'Index T-SQL stored procedures from files or directory',
            inputSchema: {
                path: z.string().describe('File or directory path to index')
            },
            outputSchema: {
                success: z.boolean(),
                stats: z.object({
                    totalProcedures: z.number(),
                    totalChunks: z.number(),
                    filesProcessed: z.number(),
                    timeMs: z.number()
                }),
                message: z.string()
            }
        },
        async ({ path }) => {
            const startTime = Date.now();

            try {
                // Initialize indexer
                const indexer = await createIndexer(db, config, logger);

                // Index files
                const stats = await indexer.indexFiles(path);
                const timeMs = Date.now() - startTime;

                const result = {
                    success: true,
                    stats: {
                        totalProcedures: stats.totalProcedures,
                        totalChunks: stats.totalChunks,
                        filesProcessed: stats.filesProcessed,
                        timeMs
                    },
                    message: `Successfully indexed ${stats.totalProcedures} procedures in ${formatDuration(timeMs)}`
                };

                return {
                    content: [{
                        type: 'text',
                        text: formatIndexResults(result)
                    }],
                    structuredContent: result
                };

            } catch (error: any) {
                const result = {
                    success: false,
                    stats: { totalProcedures: 0, totalChunks: 0, filesProcessed: 0, timeMs: 0 },
                    message: `Indexing failed: ${error.message}`
                };

                return {
                    content: [{
                        type: 'text',
                        text: result.message
                    }],
                    structuredContent: result,
                    isError: true
                };
            }
        }
    );
}

function formatIndexResults(result: any): string {
    return `
✓ Indexing Complete

Statistics:
- Procedures indexed: ${result.stats.totalProcedures}
- Chunks created: ${result.stats.totalChunks}
- Files processed: ${result.stats.filesProcessed}
- Time taken: ${formatDuration(result.stats.timeMs)}

${result.message}
    `.trim();
}
```

**Deliverables:**
- [ ] index_sql_files tool registered
- [ ] Calls Indexer
- [ ] Returns formatted statistics
- [ ] Error handling
- [ ] Tests: Index test directory, verify response format

---

#### Task C7: search_procedures Tool
**File:** `src/tools/search-tool.ts`
**Time:** 4 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task A4 (HybridSearch)

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { HybridSearch } from '../search/hybrid-search.js';
import type Database from 'better-sqlite3';
import type { Config, Logger } from '../types/index.js';

export function registerSearchTool(
    server: McpServer,
    db: Database.Database,
    config: Config,
    logger: Logger
): void {
    server.registerTool(
        'search_procedures',
        {
            title: 'Search Stored Procedures',
            description: 'Search through indexed T-SQL procedures using natural language',
            inputSchema: {
                query: z.string().describe('Natural language search query'),
                top_k: z.number().min(1).max(20).optional().default(5)
                    .describe('Number of results to return'),
                include_dependencies: z.boolean().optional().default(true)
                    .describe('Include dependency information')
            },
            outputSchema: {
                results: z.array(z.object({
                    procedure: z.string(),
                    filePath: z.string(),
                    relevanceScore: z.number(),
                    matchedChunks: z.array(z.any()),
                    dependencies: z.any().optional()
                })),
                searchMetadata: z.object({
                    query: z.string(),
                    totalResults: z.number(),
                    searchTimeMs: z.number()
                })
            }
        },
        async ({ query, top_k, include_dependencies }) => {
            const startTime = Date.now();

            try {
                const search = await createHybridSearch(db, config);
                const results = await search.search(query, top_k);
                const timeMs = Date.now() - startTime;

                const response = {
                    results: results.map(r => ({
                        procedure: r.procedure,
                        filePath: r.filePath,
                        relevanceScore: r.relevanceScore,
                        matchedChunks: r.matchedChunks,
                        dependencies: include_dependencies ? r.dependencies : undefined
                    })),
                    searchMetadata: {
                        query,
                        totalResults: results.length,
                        searchTimeMs: timeMs
                    }
                };

                return {
                    content: [{
                        type: 'text',
                        text: formatSearchResults(response)
                    }],
                    structuredContent: response
                };

            } catch (error: any) {
                return {
                    content: [{
                        type: 'text',
                        text: `Search failed: ${error.message}`
                    }],
                    isError: true
                };
            }
        }
    );
}

function formatSearchResults(response: any): string {
    let output = `Found ${response.results.length} procedures:\n\n`;

    for (const result of response.results) {
        output += `${result.procedure} (${(result.relevanceScore * 100).toFixed(1)}%)\n`;
        output += `  File: ${result.filePath}\n`;
        output += `  Chunks: ${result.matchedChunks.length}\n`;

        if (result.dependencies) {
            output += `  Calls: ${result.dependencies.calls.join(', ') || 'none'}\n`;
            output += `  Tables: ${[...result.dependencies.reads, ...result.dependencies.writes].join(', ') || 'none'}\n`;
        }

        output += '\n';
    }

    output += `Search completed in ${response.searchMetadata.searchTimeMs}ms`;

    return output;
}
```

**Deliverables:**
- [ ] search_procedures tool
- [ ] Natural language search
- [ ] Optional dependency inclusion
- [ ] Formatted results
- [ ] Tests: Search and verify response

---

#### Task C8: get_procedure Tool
**File:** `src/tools/get-procedure-tool.ts`
**Time:** 2 hours
**Complexity:** 🟢 Easy

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import type { Logger } from '../types/index.js';

export function registerGetProcedureTool(
    server: McpServer,
    db: Database.Database,
    logger: Logger
): void {
    server.registerTool(
        'get_procedure',
        {
            title: 'Get Procedure',
            description: 'Retrieve a specific procedure with full context',
            inputSchema: {
                name: z.string().describe('Procedure name'),
                include_dependencies: z.boolean().optional().default(true)
            },
            outputSchema: {
                found: z.boolean(),
                procedure: z.any().optional(),
                message: z.string()
            }
        },
        async ({ name, include_dependencies }) => {
            try {
                const proc = db.prepare(`
                    SELECT * FROM procedures WHERE name = ?
                `).get(name) as any;

                if (!proc) {
                    return {
                        content: [{
                            type: 'text',
                            text: `Procedure "${name}" not found`
                        }],
                        structuredContent: {
                            found: false,
                            message: 'Not found'
                        }
                    };
                }

                let dependencies;
                if (include_dependencies) {
                    // Get dependencies
                    dependencies = {
                        calls: db.prepare(`
                            SELECT target_object FROM dependencies
                            WHERE source_proc = ? AND reference_type = 'calls'
                        `).all(name).map((r: any) => r.target_object),
                        reads: db.prepare(`
                            SELECT target_object FROM dependencies
                            WHERE source_proc = ? AND reference_type = 'reads'
                        `).all(name).map((r: any) => r.target_object),
                        writes: db.prepare(`
                            SELECT target_object FROM dependencies
                            WHERE source_proc = ? AND reference_type = 'writes'
                        `).all(name).map((r: any) => r.target_object)
                    };
                }

                const result = {
                    found: true,
                    procedure: {
                        name: proc.name,
                        filePath: proc.file_path,
                        code: proc.full_text,
                        parameters: JSON.parse(proc.parameters_json || '[]'),
                        dependencies
                    },
                    message: 'Found'
                };

                return {
                    content: [{
                        type: 'text',
                        text: formatProcedure(result.procedure)
                    }],
                    structuredContent: result
                };

            } catch (error: any) {
                return {
                    content: [{
                        type: 'text',
                        text: `Error: ${error.message}`
                    }],
                    isError: true
                };
            }
        }
    );
}

function formatProcedure(proc: any): string {
    let output = `Procedure: ${proc.name}\n`;
    output += `File: ${proc.filePath}\n\n`;
    output += `Code:\n${'─'.repeat(60)}\n`;
    output += proc.code;
    output += `\n${'─'.repeat(60)}\n\n`;

    if (proc.dependencies) {
        output += `Dependencies:\n`;
        output += `  Calls: ${proc.dependencies.calls.join(', ') || 'none'}\n`;
        output += `  Reads: ${proc.dependencies.reads.join(', ') || 'none'}\n`;
        output += `  Writes: ${proc.dependencies.writes.join(', ') || 'none'}\n`;
    }

    return output;
}
```

**Deliverables:**
- [ ] get_procedure tool
- [ ] Retrieve by name
- [ ] Include full code
- [ ] Optional dependencies
- [ ] Tests: Get existing and non-existing procedures

---

#### Task C9: analyze_dependencies Tool
**File:** `src/tools/analyze-deps-tool.ts`
**Time:** 3 hours
**Complexity:** 🟡 Medium
**Dependencies:** Task B7 (GraphBuilder)

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { GraphBuilder } from '../dependencies/graph-builder.js';
import type Database from 'better-sqlite3';
import type { Logger } from '../types/index.js';

export function registerAnalyzeDependenciesTool(
    server: McpServer,
    db: Database.Database,
    logger: Logger
): void {
    server.registerTool(
        'analyze_dependencies',
        {
            title: 'Analyze Dependencies',
            description: 'Find what a procedure depends on (tables, other procedures)',
            inputSchema: {
                procedure_name: z.string().describe('Name of procedure to analyze'),
                depth: z.number().min(1).max(5).optional().default(1)
                    .describe('How many levels deep to traverse')
            },
            outputSchema: {
                procedure: z.string(),
                depth: z.number(),
                tree: z.any(),
                summary: z.object({
                    totalProcedures: z.number(),
                    totalTables: z.number()
                })
            }
        },
        async ({ procedure_name, depth }) => {
            try {
                const builder = new GraphBuilder(new DependencyAnalyzer(db));
                const tree = builder.buildDependencyTree(procedure_name, depth);

                // Count nodes
                const summary = countNodes(tree);

                const result = {
                    procedure: procedure_name,
                    depth,
                    tree,
                    summary
                };

                return {
                    content: [{
                        type: 'text',
                        text: builder.formatTree(tree)
                    }],
                    structuredContent: result
                };

            } catch (error: any) {
                return {
                    content: [{
                        type: 'text',
                        text: `Error: ${error.message}`
                    }],
                    isError: true
                };
            }
        }
    );
}

function countNodes(tree: any): { totalProcedures: number; totalTables: number } {
    let procs = 0;
    let tables = 0;

    const count = (node: any) => {
        if (node.type === 'procedure') procs++;
        if (node.type === 'table') tables++;
        for (const child of node.children) {
            count(child);
        }
    };

    count(tree);

    return { totalProcedures: procs, totalTables: tables };
}
```

**Deliverables:**
- [ ] analyze_dependencies tool
- [ ] Build dependency tree
- [ ] Configurable depth
- [ ] Formatted output
- [ ] Tests: Analyze procedure with various depths

---

#### Task C10: refresh_index Tool
**File:** `src/tools/refresh-tool.ts`
**Time:** 2 hours
**Complexity:** 🟢 Easy

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Indexer } from '../indexer/indexer.js';
import type Database from 'better-sqlite3';
import type { Config, Logger } from '../types/index.js';

export function registerRefreshTool(
    server: McpServer,
    db: Database.Database,
    config: Config,
    logger: Logger
): void {
    server.registerTool(
        'refresh_index',
        {
            title: 'Refresh Index',
            description: 'Re-index changed files (incremental update)',
            inputSchema: {
                path: z.string().optional()
                    .describe('Specific path to re-index (default: re-index all)')
            },
            outputSchema: {
                success: z.boolean(),
                stats: z.object({
                    filesChecked: z.number(),
                    filesReindexed: z.number(),
                    timeMs: z.number()
                }),
                message: z.string()
            }
        },
        async ({ path }) => {
            const startTime = Date.now();
            const targetPath = path || config.sqlFilesPath;

            try {
                const indexer = await createIndexer(db, config, logger);
                const stats = await indexer.indexFiles(targetPath);
                const timeMs = Date.now() - startTime;

                const result = {
                    success: true,
                    stats: {
                        filesChecked: stats.filesProcessed,
                        filesReindexed: stats.totalProcedures,
                        timeMs
                    },
                    message: `Refreshed ${stats.totalProcedures} procedures in ${formatDuration(timeMs)}`
                };

                return {
                    content: [{
                        type: 'text',
                        text: result.message
                    }],
                    structuredContent: result
                };

            } catch (error: any) {
                return {
                    content: [{
                        type: 'text',
                        text: `Refresh failed: ${error.message}`
                    }],
                    isError: true
                };
            }
        }
    );
}
```

**Deliverables:**
- [ ] refresh_index tool
- [ ] Re-index changed files only
- [ ] Optional path parameter
- [ ] Statistics
- [ ] Tests: Refresh index, verify only changed files processed

---

## 📅 Timeline & Coordination

### Week-by-Week Plan

**Week 1:**
- **Alice:** Parser foundation (Tasks A1, A2) - 14 hours
- **Bob:** Database setup (Tasks B1, B2, B3) - 10 hours
- **Charlie:** Utils & file operations (Tasks C1, C2, C3, C4, C5) - 8 hours

**Week 2:**
- **Alice:** Chunking & Hybrid search (Tasks A3, A4) - 10 hours
- **Bob:** Vector search & embeddings (Tasks B4, B5) - 9 hours
- **Charlie:** Start MCP tools (Tasks C6, C7) - 7 hours

**Week 3:**
- **Alice:** Main indexer & server (Tasks A5, A6) - 12 hours
- **Bob:** Dependencies (Tasks B6, B7) - 9 hours
- **Charlie:** Finish MCP tools (Tasks C8, C9, C10) - 7 hours

**Week 4:**
- **All:** Integration testing, bug fixes, polish

### Daily Standups

**What to share:**
- Yesterday: What I completed
- Today: What I'm working on
- Blockers: What's blocking me

**Example:**
- **Alice:** "Completed regex patterns (A1). Starting parser implementation (A2). No blockers."
- **Bob:** "Completed database wrapper (B1). Starting embedding storage (B2). Waiting for Alice's parser types."
- **Charlie:** "Completed file scanner (C1). Starting hash tracker (C2). No blockers."

### Integration Points

**When agents need to coordinate:**

1. **Alice → Bob:** Parser types needed for embeddings (Week 1)
2. **Bob → Alice:** Search classes needed for hybrid search (Week 2)
3. **Alice → Charlie:** Indexer needed for tools (Week 2/3)
4. **Bob → Charlie:** Dependencies needed for analyze tool (Week 3)
5. **All → Alice:** All tools needed for server entry point (Week 3)

---

## ✅ Definition of Done

For each task, it's "done" when:

- [ ] Code written and committed to branch
- [ ] All functions/classes implemented
- [ ] Unit tests written and passing
- [ ] No TypeScript errors
- [ ] No linter warnings
- [ ] Code reviewed by peer (another agent)
- [ ] Merged to main branch

---

## 🚀 Getting Started

### Day 1 - Setup

**All agents:**
1. Clone repository
2. Run `npm install`
3. Create feature branches:
   - `alice/parser`
   - `bob/database-search`
   - `charlie/tools`

### Day 2-5 - Week 1 Tasks

**Alice starts:** Task A1 (Regex patterns)
**Bob starts:** Task B1 (Database wrapper)
**Charlie starts:** Task C1 (File scanner)

### Communication

**Use PR comments for:**
- Questions about interfaces
- Code review feedback
- Coordination needs

**Tag others when:**
- You need their types/classes
- You're blocked by their work
- You have a breaking change

---

## 📊 Progress Tracking

Create GitHub Issues for each task:

**Labels:**
- `alice` / `bob` / `charlie` (assignee)
- `week-1` / `week-2` / `week-3` (timeline)
- `easy` / `medium` / `hard` (complexity)
- `blocked` (if waiting on something)

**Project Board Columns:**
- Todo
- In Progress
- In Review
- Done

---

## 🎯 Success Criteria

**End of Week 3:**
- [ ] All 31 tasks completed
- [ ] Integration tests passing
- [ ] Can index procedures
- [ ] Can search procedures
- [ ] All 5 MCP tools working
- [ ] Server starts and responds

**Ready to launch!** 🚀

---

## Questions?

**For Alice (Parser/Core):**
- How should we handle malformed SQL?
- What's the fallback if regex fails?

**For Bob (Database/Search):**
- What if embeddings fail to generate?
- How to optimize vector search for >10k procedures?

**For Charlie (Tools):**
- What error messages should tools return?
- How to format results for best UX?

**Coordinate on these as you build!** 💬
