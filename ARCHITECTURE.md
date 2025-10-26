# SQL-Context MCP Server - Architecture & Implementation Plan

## Research Summary

Based on documentation research for the key libraries, here's the comprehensive plan for building the SQL-Context MCP server.

---

## Core Technologies

### 1. Model Context Protocol SDK (`@modelcontextprotocol/sdk`)

**Key Findings:**
- Use `McpServer` class for high-level server implementation (recommended over low-level `Server`)
- `StdioServerTransport` is perfect for local CLI integrations (Claude Code, Cursor, etc.)
- Tool registration uses `server.registerTool()` with Zod schemas for validation
- Support for structured input/output with automatic type safety

**Implementation Pattern:**
```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({
    name: 'sql-context',
    version: '0.1.0'
});

// Register tools with Zod schemas
server.registerTool(
    'search_procedures',
    {
        title: 'Search Procedures',
        description: 'Search stored procedures by natural language',
        inputSchema: {
            query: z.string().describe('Natural language search query'),
            top_k: z.number().optional().describe('Number of results')
        },
        outputSchema: {
            results: z.array(z.object({
                procedure: z.string(),
                score: z.number(),
                content: z.string()
            }))
        }
    },
    async ({ query, top_k = 5 }) => {
        // Implementation here
        const results = await searchProcedures(query, top_k);
        return {
            content: [{ type: 'text', text: JSON.stringify(results) }],
            structuredContent: { results }
        };
    }
);

// Connect via stdio
const transport = new StdioServerTransport();
await server.connect(transport);
```

---

### 2. Better-SQLite3

**Key Findings:**
- Synchronous API - simpler than async, perfect for our use case
- Excellent transaction support with automatic rollback on errors
- Prepared statements for performance and security
- FTS5 (Full-Text Search) built-in for BM25 search
- Pragmas for performance optimization (WAL mode, cache size)

**Implementation Pattern:**
```typescript
import Database from 'better-sqlite3';

const db = new Database('sql-context.db');

// Optimize for performance
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -64000'); // 64MB cache

// Prepared statements
const insertChunk = db.prepare(`
    INSERT INTO chunks (procedure_name, chunk_type, content, embedding)
    VALUES (?, ?, ?, ?)
`);

// Transactions for batch operations
const insertMany = db.transaction((chunks) => {
    for (const chunk of chunks) {
        insertChunk.run(chunk.name, chunk.type, chunk.content, chunk.embedding);
    }
});

// FTS5 for BM25 search
db.exec(`
    CREATE VIRTUAL TABLE chunks_fts USING fts5(
        procedure_name,
        content,
        content='chunks',
        content_rowid='id'
    );
`);

// Search with BM25
const searchBM25 = db.prepare(`
    SELECT chunks.*, rank
    FROM chunks_fts
    JOIN chunks ON chunks.id = chunks_fts.rowid
    WHERE chunks_fts MATCH ?
    ORDER BY rank
    LIMIT ?
`);
```

**Note on Vector Extension:**
- Research shows `sqlite-vec` is the recommended extension for vector operations
- However, it requires loading as a native extension
- **Alternative approach**: Store embeddings as BLOBs and implement cosine similarity in JavaScript
- This avoids native dependency complexity while maintaining functionality

---

### 3. Transformers.js (`@xenova/transformers`)

**Key Findings:**
- Perfect for local embedding generation - no API costs
- `feature-extraction` pipeline for embeddings
- Supports popular models like `Xenova/all-MiniLM-L6-v2` (384 dimensions)
- `pooling: 'mean'` and `normalize: true` for semantic search
- Built-in cosine similarity function (`cos_sim`)
- Can run on WebGPU for speed, but CPU is fine for our use case

**Implementation Pattern:**
```typescript
import { pipeline, cos_sim } from '@xenova/transformers';

// Initialize once and reuse
const embedder = await pipeline(
    'feature-extraction',
    'Xenova/all-MiniLM-L6-v2'
);

// Generate embeddings
async function generateEmbedding(text: string): Promise<Float32Array> {
    const result = await embedder(text, {
        pooling: 'mean',
        normalize: true
    });
    return result.data; // Float32Array of 384 dimensions
}

// Compute similarity
function computeSimilarity(emb1: Float32Array, emb2: Float32Array): number {
    return cos_sim(emb1, emb2);
}

// For vector search without sqlite-vec
function vectorSearch(queryEmbedding: Float32Array, chunks: Chunk[], topK: number) {
    const results = chunks.map(chunk => ({
        chunk,
        similarity: cos_sim(queryEmbedding, chunk.embedding)
    }));

    return results
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, topK);
}
```

---

## Simplified Architecture (Without Native Extensions)

```
┌─────────────────────────────────────────────────────────┐
│                    MCP Client                            │
│              (Claude Code, Cursor, etc.)                 │
└────────────────────┬────────────────────────────────────┘
                     │ stdio (JSON-RPC)
┌────────────────────▼────────────────────────────────────┐
│                 MCP Server Layer                         │
│  • McpServer with StdioServerTransport                   │
│  • Tool registration & validation (Zod)                  │
│  • Error handling & logging                              │
└────────────────────┬────────────────────────────────────┘
                     │
      ┌──────────────┼──────────────┐
      │              │              │
┌─────▼─────┐  ┌────▼────┐  ┌─────▼──────┐
│  Indexer  │  │ Search  │  │Dependencies│
│  Module   │  │ Module  │  │   Module   │
└─────┬─────┘  └────┬────┘  └─────┬──────┘
      │             │              │
      └──────┬──────┴──────┬───────┘
             │             │
      ┌──────▼──────┐ ┌────▼────────────┐
      │   Parser    │ │   Embeddings    │
      │   (T-SQL)   │ │  (@xenova/...)  │
      └──────┬──────┘ └────┬────────────┘
             │             │
             └──────┬──────┘
                    │
         ┌──────────▼──────────────┐
         │   SQLite Database        │
         │  • Chunks table (BLOBs)  │
         │  • FTS5 for BM25         │
         │  • Dependencies table    │
         │  • Procedures table      │
         └─────────────────────────┘
```

---

## Database Schema (Simplified)

```sql
-- Main chunks table
CREATE TABLE chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    procedure_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    chunk_type TEXT NOT NULL,  -- 'metadata', 'block', 'cte', etc.
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    embedding BLOB,  -- Float32Array stored as BLOB
    metadata_json TEXT,  -- JSON with tables, procedures, etc.
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- FTS5 for BM25 search
CREATE VIRTUAL TABLE chunks_fts USING fts5(
    procedure_name,
    content,
    metadata_json,
    content='chunks',
    content_rowid='id'
);

-- Dependencies graph
CREATE TABLE dependencies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_proc TEXT NOT NULL,
    target_object TEXT NOT NULL,
    object_type TEXT NOT NULL,  -- 'table', 'procedure', 'function'
    reference_type TEXT NOT NULL,  -- 'reads', 'writes', 'calls'
    line_number INTEGER
);

-- Procedures metadata
CREATE TABLE procedures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    file_path TEXT NOT NULL,
    file_hash TEXT NOT NULL,  -- For incremental indexing
    full_text TEXT NOT NULL,
    parameters_json TEXT,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    indexed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_chunks_procedure ON chunks(procedure_name);
CREATE INDEX idx_chunks_type ON chunks(chunk_type);
CREATE INDEX idx_dependencies_source ON dependencies(source_proc);
CREATE INDEX idx_dependencies_target ON dependencies(target_object);
CREATE INDEX idx_procedures_name ON procedures(name);
```

---

## Implementation Strategy

### Phase 1: Foundation (Core Infrastructure)

**Files to create:**
1. `src/utils/logger.ts` - Simple console logger with levels
2. `src/utils/config.ts` - Load configuration from env vars
3. `src/storage/database.ts` - SQLite database wrapper
4. `src/storage/schema.ts` - Database initialization (already created)
5. `src/storage/embedding-storage.ts` - BLOB storage for embeddings

**Key decisions:**
- Store embeddings as BLOBs (Float32Array → Buffer)
- Simple conversion: `Buffer.from(embedding.buffer)`
- Retrieval: `new Float32Array(blob.buffer)`

### Phase 2: T-SQL Parser (Regex-Based)

**Strategy:** Use regex patterns instead of full AST parser

**Files to create:**
1. `src/parser/patterns.ts` - Regex patterns for T-SQL
2. `src/parser/tsql-parser.ts` - Main parser logic
3. `src/parser/extractor.ts` - Extract metadata

**Parsing approach:**
```typescript
// Extract procedure header
const procRegex = /CREATE\s+PROCEDURE\s+(\[?[\w.]+\]?)\s*(.*?)AS/is;

// Extract parameters
const paramRegex = /@(\w+)\s+([\w()]+)(?:\s*=\s*([^,]+))?,?/g;

// Extract table references
const selectRegex = /SELECT.*?FROM\s+(\[?[\w.]+\]?)/gis;
const updateRegex = /UPDATE\s+(\[?[\w.]+\]?)/gis;
const insertRegex = /INSERT\s+INTO\s+(\[?[\w.]+\]?)/gis;

// Extract procedure calls
const execRegex = /EXEC(?:UTE)?\s+(\[?[\w.]+\]?)/gis;

// Extract CTEs
const cteRegex = /;?\s*WITH\s+(\w+)\s+AS\s*\((.*?)\)/gis;

// Extract temp tables
const tempTableRegex = /CREATE\s+TABLE\s+(#[\w]+)/gis;

// Extract blocks
const beginEndRegex = /BEGIN(.*?)END/gis;
const tryCatchRegex = /BEGIN\s+TRY(.*?)END\s+TRY\s+BEGIN\s+CATCH(.*?)END\s+CATCH/gis;
```

### Phase 3: Smart Chunking

**Strategy:** Create overlapping chunks with metadata

**Files to create:**
1. `src/parser/chunker.ts` - Main chunking logic

**Chunking algorithm:**
```typescript
interface ChunkingConfig {
    maxLines: number;  // 150
    overlapRatio: number;  // 0.2
}

function chunkProcedure(parsed: ParsedProcedure): Chunk[] {
    const chunks: Chunk[] = [];

    // Chunk 1: Always create metadata chunk
    chunks.push({
        type: 'metadata',
        content: createMetadataSummary(parsed),
        metadata: {
            tables: parsed.tableReferences.map(t => t.tableName),
            procedures: parsed.procedureCalls.map(p => p.procedureName),
            variables: parsed.variables.map(v => v.name),
            operations: parsed.tableReferences.map(t => t.operation)
        }
    });

    // Chunk 2-N: Logical blocks with overlap
    for (const block of parsed.blocks) {
        chunks.push({
            type: 'block',
            content: block.content,
            startLine: block.startLine,
            endLine: block.endLine
        });
    }

    // Special chunks for CTEs
    for (const cte of parsed.ctes) {
        chunks.push({
            type: 'cte',
            content: cte.query,
            startLine: cte.startLine,
            endLine: cte.endLine
        });
    }

    return chunks;
}
```

### Phase 4: Embeddings Generation

**Files to create:**
1. `src/embeddings/generator.ts` - Embedding generation
2. `src/embeddings/model-manager.ts` - Model loading and caching

**Implementation:**
```typescript
class EmbeddingGenerator {
    private pipeline: any;
    private model: string;

    async initialize(model: string = 'Xenova/all-MiniLM-L6-v2') {
        this.model = model;
        this.pipeline = await pipeline('feature-extraction', model);
    }

    async generateEmbedding(text: string): Promise<Float32Array> {
        const result = await this.pipeline(text, {
            pooling: 'mean',
            normalize: true
        });
        return result.data;
    }

    async generateBatch(texts: string[]): Promise<Float32Array[]> {
        const results = await this.pipeline(texts, {
            pooling: 'mean',
            normalize: true
        });
        return Array.from({ length: texts.length }, (_, i) =>
            results.slice([i]).data
        );
    }
}
```

### Phase 5: Search Implementation

**Files to create:**
1. `src/search/bm25.ts` - BM25 search using FTS5
2. `src/search/vector-search.ts` - Vector similarity search
3. `src/search/hybrid-search.ts` - Combine both approaches

**Hybrid search:**
```typescript
async function hybridSearch(
    query: string,
    topK: number = 5,
    alpha: number = 0.5  // BM25 weight
): Promise<SearchResult[]> {
    // 1. Generate query embedding
    const queryEmbedding = await embedder.generateEmbedding(query);

    // 2. BM25 search (keyword matching)
    const bm25Results = searchBM25(query, topK * 2);

    // 3. Vector search (semantic matching)
    const allChunks = getAllChunksWithEmbeddings();
    const vectorResults = vectorSearch(queryEmbedding, allChunks, topK * 2);

    // 4. Merge and re-rank
    const merged = mergeResults(bm25Results, vectorResults, alpha);

    // 5. Group by procedure and return top K
    return groupAndRank(merged, topK);
}

function mergeResults(bm25: any[], vector: any[], alpha: number) {
    const scoreMap = new Map();

    // Normalize and combine scores
    for (const result of bm25) {
        const normalized = normalizeScore(result.rank);
        scoreMap.set(result.id, (scoreMap.get(result.id) || 0) + alpha * normalized);
    }

    for (const result of vector) {
        const normalized = result.similarity;  // Already 0-1
        scoreMap.set(result.id, (scoreMap.get(result.id) || 0) + (1 - alpha) * normalized);
    }

    return Array.from(scoreMap.entries())
        .map(([id, score]) => ({ id, score }))
        .sort((a, b) => b.score - a.score);
}
```

### Phase 6: MCP Tools Implementation

**Files to create:**
1. `src/tools/index-tool.ts`
2. `src/tools/search-tool.ts`
3. `src/tools/get-procedure-tool.ts`
4. `src/tools/analyze-dependencies-tool.ts`
5. `src/tools/refresh-tool.ts`

**Example tool:**
```typescript
server.registerTool(
    'search_procedures',
    {
        title: 'Search Stored Procedures',
        description: 'Search through indexed T-SQL stored procedures using natural language',
        inputSchema: {
            query: z.string().describe('Natural language search query'),
            top_k: z.number().min(1).max(20).optional().default(5).describe('Number of results'),
            include_dependencies: z.boolean().optional().default(true)
        },
        outputSchema: {
            results: z.array(z.object({
                procedure: z.string(),
                filePath: z.string(),
                relevanceScore: z.number(),
                matchedChunks: z.array(z.object({
                    type: z.string(),
                    content: z.string(),
                    lines: z.string()
                })),
                dependencies: z.object({
                    calls: z.array(z.string()),
                    reads: z.array(z.string()),
                    writes: z.array(z.string())
                }).optional()
            }))
        }
    },
    async ({ query, top_k, include_dependencies }) => {
        const results = await searchProcedures(query, top_k, include_dependencies);
        return {
            content: [{
                type: 'text',
                text: formatSearchResults(results)
            }],
            structuredContent: { results }
        };
    }
);
```

---

## Key Implementation Decisions

### 1. No Native Vector Extension
**Decision:** Store embeddings as BLOBs, compute similarity in JavaScript
**Rationale:**
- Avoids complex native dependencies
- Easier to deploy across platforms
- Performance acceptable for typical codebase sizes (<1000 procedures)
- Simplifies build and distribution

### 2. Regex-Based Parser vs. Full AST
**Decision:** Use regex patterns for T-SQL parsing
**Rationale:**
- No mature T-SQL parser in JavaScript/TypeScript
- Tree-sitter T-SQL grammar incomplete
- Regex sufficient for extracting key metadata
- Fallback to line-based chunking if parsing fails

### 3. Synchronous SQLite
**Decision:** Use better-sqlite3 (synchronous) over async libraries
**Rationale:**
- Simpler code (no async/await everywhere)
- Better performance for our use case
- Transactions more straightforward
- MCP tools are async anyway, so no blocking issues

### 4. Single Embedding Model
**Decision:** Default to `Xenova/all-MiniLM-L6-v2`, make configurable
**Rationale:**
- Fast (384 dimensions)
- Good quality for code/technical text
- Small model size (~90MB)
- Users can switch to `all-mpnet-base-v2` if needed

### 5. Incremental Indexing
**Decision:** Store file hashes, only re-index changed files
**Rationale:**
- Huge time savings for large codebases
- Hash comparison is fast
- SQLite transactions make updates atomic

---

## File Structure (Final)

```
sql-context/
├── src/
│   ├── index.ts                    # MCP server entry point
│   ├── types/
│   │   └── index.ts                # TypeScript interfaces (✓ created)
│   ├── utils/
│   │   ├── logger.ts               # Logging utility
│   │   ├── config.ts               # Configuration loader
│   │   └── helpers.ts              # Common helpers
│   ├── storage/
│   │   ├── schema.ts               # Database schema (✓ created)
│   │   ├── database.ts             # Database wrapper
│   │   └── embedding-storage.ts    # BLOB storage for embeddings
│   ├── parser/
│   │   ├── patterns.ts             # T-SQL regex patterns
│   │   ├── tsql-parser.ts          # Main parser
│   │   ├── extractor.ts            # Metadata extraction
│   │   └── chunker.ts              # Smart chunking
│   ├── embeddings/
│   │   ├── generator.ts            # Embedding generation
│   │   └── model-manager.ts        # Model loading/caching
│   ├── search/
│   │   ├── bm25.ts                 # BM25 search (FTS5)
│   │   ├── vector-search.ts        # Vector similarity
│   │   └── hybrid-search.ts        # Hybrid ranking
│   ├── indexer/
│   │   ├── indexer.ts              # Main indexing logic
│   │   ├── file-scanner.ts         # File discovery
│   │   └── hash-tracker.ts         # Incremental updates
│   ├── dependencies/
│   │   ├── analyzer.ts             # Dependency analysis
│   │   └── graph-builder.ts        # Build dependency graphs
│   └── tools/
│       ├── index-tool.ts           # index_sql_files
│       ├── search-tool.ts          # search_procedures
│       ├── get-procedure-tool.ts   # get_procedure
│       ├── analyze-deps-tool.ts    # analyze_dependencies
│       └── refresh-tool.ts         # refresh_index
├── test/
│   └── fixtures/
│       └── sample-procedures/      # Test T-SQL files
├── package.json                    # (✓ created)
├── tsconfig.json                   # (✓ created)
├── .env.example                    # (✓ created)
├── .gitignore                      # (✓ created)
├── README.md                       # (✓ created)
├── USAGE.md                        # (✓ created)
├── ARCHITECTURE.md                 # (this file)
└── config.example.json             # (✓ created)
```

---

## Next Steps

1. **Create utility modules** (logger, config)
2. **Build T-SQL parser** with regex patterns
3. **Implement chunking** logic
4. **Set up embeddings** with Transformers.js
5. **Build search** (BM25 + vector + hybrid)
6. **Implement MCP tools**
7. **Testing** with real T-SQL procedures
8. **Documentation** and examples

---

## Performance Estimates

**Indexing:**
- ~100-200 procedures/minute (including embedding generation)
- ~50KB storage per procedure (with embeddings)
- 1000 procedures = ~50MB database

**Search:**
- BM25: <10ms
- Vector search (1000 chunks): ~50ms
- Hybrid: ~60ms total
- Acceptable for interactive use

**Memory:**
- Embedding model: ~90MB (one-time load)
- Database cache: 64MB (configurable)
- Total: ~150-200MB baseline
