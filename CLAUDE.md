# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SQL-Context is an MCP (Model Context Protocol) server that provides semantic search and smart code understanding for T-SQL stored procedures. It uses hybrid search (BM25 + vector embeddings) to help AI assistants find and analyze SQL code using natural language queries.

**Key Goal:** Return only relevant context (metadata + top 5 chunks), not entire procedures - inspired by mem0ai's "90% lower token usage" through selective retrieval.

## Build Commands

```bash
# Development
npm run build        # Compile TypeScript to dist/
npm run watch        # Watch mode for development
npm run dev          # Alias for watch

# Production
npm run start        # Run compiled server (requires build first)
npm run rebuild      # Clean build (removes dist/ and rebuilds)

# Quality
npm run lint         # ESLint check
npm run format       # Prettier formatting
npm run test         # Run tests (Jest)

# Clean
npm run clean        # Remove dist/ directory
```

## Architecture: The Big Picture

### Core Data Flow

```
SQL Files → Parser → Chunker → Embeddings → SQLite → Hybrid Search → Results
```

**Critical Design Decisions:**

1. **No Native Vector Extension**: Embeddings stored as BLOBs (Float32Array → Buffer), similarity computed in JavaScript. Avoids native dependencies while maintaining functionality.

2. **Synchronous SQLite**: Uses `better-sqlite3` (sync API) instead of async libraries. Simpler code, better performance for this use case.

3. **Regex-Based Parser**: No mature T-SQL AST parser exists for Node.js. Custom regex patterns extract metadata with fallback to line-based chunking on parse failure.

4. **Smart Chunking Strategy**:
   - Chunk 0: Always metadata (procedure summary with ALL dependencies)
   - Chunks 1-N: Logical blocks (CTEs, operations, error handlers)
   - 20% overlap between chunks for continuity
   - **Limit: Return metadata + top 5 most relevant chunks only**

5. **Hybrid Search Scoring**: `final_score = (alpha × BM25_score) + ((1-alpha) × vector_similarity)` where alpha defaults to 0.5

### Module Structure

**src/parser/** - T-SQL parsing and chunking
- `patterns.ts`: Regex patterns for T-SQL elements (procedures, tables, CTEs, etc.)
- `tsql-parser.ts`: Main parser using patterns to extract metadata
- `chunker.ts`: Intelligent chunking with overlap and metadata chunk creation

**src/embeddings/** - Local embedding generation
- `generator.ts`: Wraps `@xenova/transformers` (model: `Xenova/all-MiniLM-L6-v2`, 384 dims)
- `model-manager.ts`: Model loading and caching (~90MB one-time download)

**src/storage/** - SQLite database layer
- `schema.ts`: Database schema initialization (chunks, FTS5, dependencies, procedures)
- `database.ts`: Database wrapper with transaction support
- `embedding-storage.ts`: Float32Array ↔ BLOB conversion (lossless)

**src/search/** - Hybrid search implementation
- `bm25.ts`: Keyword search using SQLite FTS5
- `vector-search.ts`: Cosine similarity search (JavaScript implementation)
- `hybrid-search.ts`: Merge BM25 + vector results, group by procedure, return top K

**src/indexer/** - File processing and indexing
- `file-scanner.ts`: Recursive .sql file discovery
- `hash-tracker.ts`: Incremental indexing (MD5 hashes detect changes)
- `indexer.ts`: Main orchestrator (parse → chunk → embed → store)

**src/dependencies/** - Dependency analysis
- `analyzer.ts`: Extract what procedures call/read/write
- `graph-builder.ts`: Build dependency trees with configurable depth

**src/tools/** - MCP tool implementations
- `index-tool.ts`: `index_sql_files` - Parse and index procedures
- `search-tool.ts`: `search_procedures` - Natural language search
- `get-procedure-tool.ts`: `get_procedure` - Retrieve specific procedure
- `analyze-deps-tool.ts`: `analyze_dependencies` - Dependency graph
- `refresh-tool.ts`: `refresh_index` - Incremental re-indexing

**src/index.ts** - MCP server entry point
- Initializes `McpServer` with `StdioServerTransport`
- Registers all 5 tools with Zod schemas
- Loads config from env vars

### Database Schema

**chunks table**: Stores code chunks with embeddings (BLOB)
**chunks_fts**: FTS5 virtual table for BM25 search (synced via triggers)
**dependencies**: Graph of procedure→table/procedure relationships
**procedures**: Metadata (name, file_path, file_hash, full_text, parameters)

**Key Insight**: Use FTS5 triggers to auto-sync chunks_fts with chunks table on INSERT/UPDATE/DELETE.

### Embedding Storage Pattern

```typescript
// Store: Float32Array → Buffer → BLOB
private embeddingToBlob(embedding: Float32Array): Buffer {
    return Buffer.from(embedding.buffer);
}

// Retrieve: BLOB → Buffer → Float32Array
private blobToEmbedding(blob: Buffer): Float32Array {
    return new Float32Array(blob.buffer, blob.byteOffset, blob.length / 4);
}
```

**Critical**: The `/4` is because Float32Array elements are 4 bytes each.

### MCP Tool Pattern

All tools follow this structure:
```typescript
server.registerTool(
    'tool_name',
    {
        title: 'Human Title',
        description: 'What it does',
        inputSchema: { /* Zod schemas */ },
        outputSchema: { /* Zod schemas */ }
    },
    async (params) => {
        // Implementation
        return {
            content: [{ type: 'text', text: 'formatted output' }],
            structuredContent: { /* JSON result */ }
        };
    }
);
```

**Important**: Return both `content` (formatted for humans) and `structuredContent` (JSON for parsing).

## Implementation Guidelines

### T-SQL Parser (src/parser/)

**When writing extraction functions:**
- Always handle null/undefined gracefully
- Use `exec()` for single match, `matchAll()` for multiple
- Test with nested structures (CTEs in CTEs, nested BEGIN/END)
- Fallback: If parse fails, create single chunk with full procedure text

**Chunking rules:**
- Metadata chunk is ALWAYS index 0
- Don't exceed `CHUNK_SIZE` lines (default 150)
- Overlap calculation: `overlap_lines = Math.floor(chunk_size * 0.2)`
- Include line numbers for all chunks (startLine, endLine)

### Search Implementation (src/search/)

**BM25 Search:**
- Sanitize query: Remove FTS5 special chars `():"*`
- Use `rank` column from FTS5 (negative values, take absolute)
- Query format: Words joined with `OR` for broad matching

**Vector Search:**
- Load ALL embeddings into memory (Map<chunkId, Float32Array>)
- Compute cosine similarity for every embedding vs query
- Sort by similarity descending
- **Performance target**: <100ms for 1000 vectors

**Hybrid Search:**
- Retrieve `top_k * 2` from both BM25 and vector
- Normalize BM25 scores to 0-1 range
- Combine: `score = alpha * bm25_normalized + (1-alpha) * vector_similarity`
- Group by procedure, select top 5 chunks per procedure
- **Always include metadata chunk in results**

### Incremental Indexing (src/indexer/)

**Hash-based change detection:**
```typescript
const newHash = computeHash(fileContent);
const storedHash = hashTracker.getStoredHash(filePath);
if (newHash !== storedHash) {
    // Re-index this file
}
```

**Transaction pattern for indexing:**
```typescript
db.transaction(() => {
    // 1. Delete old chunks for this procedure
    db.prepare('DELETE FROM chunks WHERE procedure_name = ?').run(name);

    // 2. Insert new procedure metadata
    // 3. Insert new chunks with embeddings
    // 4. Insert dependencies
})();

// 5. Update hash (outside transaction)
hashTracker.updateHash(filePath, newHash);
```

### Performance Targets

- **Indexing**: 100-200 procedures/minute
- **Search**: <100ms for hybrid search
- **Embedding**: ~50ms per chunk (batched is faster)
- **Storage**: ~50KB per procedure including embeddings

## Configuration

**Required env vars:**
- `SQL_CONTEXT_DB`: Path to SQLite database file
- `SQL_FILES_PATH`: Default path to SQL files directory

**Optional env vars:**
- `EMBEDDING_MODEL`: Default `Xenova/all-MiniLM-L6-v2`
- `CHUNK_SIZE`: Lines per chunk (default 150)
- `CHUNK_OVERLAP`: Overlap ratio (default 0.2)
- `SEARCH_ALPHA`: BM25 weight in hybrid search (default 0.5, range 0-1)
- `LOG_LEVEL`: debug | info | warn | error

## Testing MCP Server

**Manual test with MCP client:**
```json
// In Claude Code settings.json
{
  "mcpServers": {
    "sql-context": {
      "command": "node",
      "args": ["C:/path/to/sql-context/dist/index.js"],
      "env": {
        "SQL_CONTEXT_DB": "./test.db",
        "SQL_FILES_PATH": "./test/fixtures"
      }
    }
  }
}
```

**Test queries:**
- "Index my SQL procedures from ./test/fixtures"
- "Find procedures that process orders"
- "Show me sp_ProcessOrder with dependencies"
- "Analyze dependencies for sp_ProcessOrder"

## Key Implementation Notes

### Why Synchronous SQLite?

Better-sqlite3 (sync) performs better than async libraries for our access patterns:
- Small, frequent queries (search results)
- Batch inserts (indexing) use transactions anyway
- No I/O blocking since MCP tools are async at the boundary

### Why No sqlite-vec Extension?

Native extensions complicate deployment. Storing embeddings as BLOBs and computing similarity in JavaScript is:
- Simpler to deploy (no native compilation)
- Platform-independent
- Fast enough for typical codebases (<5000 procedures)

### Why Limit Results to Top 5 Chunks?

From mem0ai research: "90% lower token usage" by returning only relevant context. For SQL-Context:
- Metadata chunk (always): Summary with dependencies
- Top 5 chunks (only): Most relevant code sections
- Benefits: Faster responses, lower token usage, better AI comprehension

### Critical Error Handling

**Parser failures**: Never crash - fallback to single chunk with full text
**Embedding failures**: Log error, skip chunk, continue indexing
**Database errors**: Roll back transaction, report to user
**MCP tool errors**: Return `isError: true` with error message

## Common Gotchas

1. **Float32Array from BLOB**: Remember to divide by 4 for element count
2. **FTS5 rank scores**: They're negative - use `Math.abs()`
3. **Embeddings batch size**: Don't load all at once - batch in chunks of 32
4. **Transaction scope**: Update hash AFTER transaction commits
5. **Chunk overlap**: Calculate from previous chunk end, not start
6. **Metadata chunk**: Must be chunk_index = 0 and chunk_type = 'metadata'

## Documentation Reference

- **README.md**: User-facing overview and quick start
- **ARCHITECTURE.md**: Technical implementation details and patterns
- **MEM0-INSIGHTS.md**: Design decisions from mem0ai research
- **TEAM-ASSIGNMENT.md**: Task breakdown for 3-agent implementation
- **QUICKSTART.md**: 5-minute setup guide
- **USE-CASES.md**: Real-world usage scenarios
- **EXAMPLES.md**: Detailed query/response examples
- **FAQ.md**: Common questions and troubleshooting

## When Working on This Codebase

**Adding a new MCP tool:**
1. Create file in `src/tools/`
2. Follow the tool pattern (registerTool with Zod schemas)
3. Return both `content` and `structuredContent`
4. Register in `src/index.ts`
5. Add tests

**Modifying the parser:**
1. Update patterns in `src/parser/patterns.ts`
2. Test with real T-SQL examples (simple and complex)
3. Update tests to cover new patterns
4. Ensure fallback behavior still works

**Optimizing search:**
1. Profile first (measure, don't guess)
2. BM25 is usually the bottleneck (check query sanitization)
3. Vector search: Consider caching query embeddings
4. Hybrid merge: Ensure proper score normalization

**Database schema changes:**
1. Update `src/storage/schema.ts`
2. Create migration logic if needed
3. Bump version number
4. Document in ARCHITECTURE.md
