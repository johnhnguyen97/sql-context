SQL-Context: T-SQL MCP Server Implementation Plan**

Based on the claude-context architecture, here's how we'll adapt it for T-SQL stored procedures:

---

### **Architecture Overview**

```
┌─────────────────────┐
│   Claude Code/AI    │
│      (Client)       │
└──────────┬──────────┘
           │ MCP Protocol
┌──────────▼──────────┐
│  SQL-Context MCP    │
│      Server         │
├─────────────────────┤
│ • T-SQL Parser      │
│ • Smart Chunker     │
│ • Embedding Gen     │
│ • Hybrid Search     │
└──────────┬──────────┘
           │
┌──────────▼──────────┐
│   SQLite Vector DB  │
│ • Embeddings        │
│ • BM25 Index        │
│ • Metadata          │
└─────────────────────┘
```

---

### **Key Components (Adapted from claude-context)**

#### **1. T-SQL Parser (Instead of Tree-Sitter AST)**
Since Tree-Sitter doesn't have robust T-SQL support, we'll build a custom parser:

**What it extracts:**
- Stored procedure header (name, parameters, return type)
- Variable declarations
- Temp table definitions
- CTEs (Common Table Expressions)
- BEGIN/END blocks (nested scope tracking)
- CRUD operations (SELECT/INSERT/UPDATE/DELETE)
- EXEC calls (procedure dependencies)
- Table/view references
- Error handling blocks (TRY/CATCH)
- Transaction blocks
- Comments (for context)

**Fallback:** If parsing fails, fall back to regex-based chunking by keyword boundaries (CREATE PROCEDURE, BEGIN, END, GO)

---

#### **2. Smart Chunking Strategy**

**Unlike regular code, T-SQL requires special chunking because:**
- Procedures can be 1000+ lines
- Context is non-linear (CTEs at top, used at bottom)
- Dependencies span multiple objects
- Temp tables declared early, used throughout

**Chunking Approach (Hierarchical + Overlapping):**

```
Chunk 1: METADATA CHUNK
├─ Procedure name, parameters, description
├─ All table references (extracted)
├─ All procedure calls (extracted)
├─ All temp table names (extracted)
└─ Purpose summary (from comments)

Chunk 2-N: LOGICAL BLOCK CHUNKS (with overlap)
├─ Each major BEGIN/END block
├─ Each CTE (with context)
├─ Each temp table create + first usage
├─ Each main operation (insert/update/delete)
└─ 20% overlap with previous/next chunk
```

**Example:**
```sql
-- Original procedure (300 lines)
CREATE PROCEDURE sp_ProcessOrder
  @OrderID INT
AS
BEGIN
  -- Chunk 1: METADATA
  -- Name: sp_ProcessOrder
  -- Tables: Orders, OrderItems, Customers, Inventory
  -- Calls: sp_UpdateInventory, sp_SendNotification
  -- Temp Tables: #OrderDetails, #ValidationResults
  
  -- Chunk 2: Parameter validation + temp table setup
  DECLARE @CustomerID INT
  CREATE TABLE #OrderDetails (...)
  
  -- Chunk 3: CTE for order data (with overlap from chunk 2)
  ;WITH OrderCTE AS (
    SELECT ...
  )
  
  -- Chunk 4: Main processing logic (with overlap)
  BEGIN TRY
    UPDATE Orders ...
    EXEC sp_UpdateInventory ...
  END TRY
  
  -- Chunk 5: Error handling
  BEGIN CATCH
    ...
  END CATCH
END
```

Each chunk gets embedded separately, but the metadata chunk is always included in search results.

---

#### **3. Vector Storage (SQLite with sqlite-vec)**

**Schema:**
```sql
-- Chunks table
CREATE TABLE chunks (
  id INTEGER PRIMARY KEY,
  procedure_name TEXT,
  chunk_type TEXT, -- 'metadata', 'block', 'cte', 'error_handler'
  chunk_index INTEGER,
  content TEXT,
  start_line INTEGER,
  end_line INTEGER,
  embedding BLOB, -- sqlite-vec vector
  metadata JSON -- tables, procs, vars referenced
);

-- Lexical search (BM25)
CREATE VIRTUAL TABLE chunks_fts USING fts5(
  procedure_name,
  content,
  metadata
);

-- Dependencies graph
CREATE TABLE dependencies (
  source_proc TEXT,
  target_object TEXT,
  object_type TEXT, -- 'table', 'procedure', 'function', 'view'
  reference_type TEXT -- 'reads', 'writes', 'calls'
);
```

---

#### **4. Hybrid Search (BM25 + Dense Vector)**

**Search Flow:**
1. **User query:** "Find procedures that update customer status and send notifications"
2. **BM25 search:** Find exact keyword matches (UPDATE, Customer, status, notification)
3. **Vector search:** Find semantic matches (embedding similarity)
4. **Merge results:** 
   - Score = 0.5 * BM25_score + 0.5 * vector_similarity
   - Always include metadata chunk + relevant logical chunks
   - Include dependency information

**Result format:**
```json
{
  "procedure": "sp_UpdateCustomerStatus",
  "relevance_score": 0.89,
  "matched_chunks": [
    {
      "type": "metadata",
      "content": "...",
      "tables_used": ["Customers", "StatusHistory"],
      "calls": ["sp_SendStatusNotification"]
    },
    {
      "type": "block",
      "content": "UPDATE Customers SET Status = @NewStatus...",
      "lines": "45-67"
    }
  ],
  "dependencies": {
    "calls": ["sp_SendStatusNotification"],
    "updates": ["Customers", "StatusHistory"]
  }
}
```

---

#### **5. Embedding Generation (Local Model)**

**Model:** `all-MiniLM-L6-v2` via `@xenova/transformers` (runs in Node.js)
- **Dimensions:** 384
- **Fast:** ~50ms per chunk
- **No API costs:** Fully local
- **Good for code:** Trained on diverse text including code

**Alternative:** `all-mpnet-base-v2` (768 dim, higher quality, slower)

---

#### **6. MCP Tools Exposed**

```typescript
// Tool 1: Index T-SQL files
{
  name: "index_sql_files",
  description: "Index T-SQL stored procedures from files or directory",
  parameters: {
    path: "string" // file or directory path
  }
}

// Tool 2: Semantic search
{
  name: "search_procedures",
  description: "Search stored procedures by semantic meaning",
  parameters: {
    query: "string",
    top_k: "number", // default 5
    include_dependencies: "boolean" // default true
  }
}

// Tool 3: Get procedure with full context
{
  name: "get_procedure",
  description: "Get complete procedure with dependencies",
  parameters: {
    name: "string",
    include_called_procs: "boolean", // default false
    include_table_schemas: "boolean" // default false
  }
}

// Tool 4: Find dependencies
{
  name: "analyze_dependencies",
  description: "Find what tables/procs a procedure depends on",
  parameters: {
    procedure_name: "string",
    depth: "number" // how many levels deep, default 1
  }
}

// Tool 5: Refresh index
{
  name: "refresh_index",
  description: "Re-index changed files (incremental)",
  parameters: {
    path: "string" // optional, re-index all if not provided
  }
}
```

---

### **Technology Stack**

```json
{
  "runtime": "Node.js (TypeScript)",
  "mcp": "@modelcontextprotocol/sdk",
  "embedding": "@xenova/transformers (local)",
  "vector_db": "better-sqlite3 + sqlite-vec extension",
  "lexical_search": "SQLite FTS5",
  "parser": "Custom T-SQL parser (regex + state machine)",
  "dependencies": {
    "@modelcontextprotocol/sdk": "^0.5.0",
    "@xenova/transformers": "^2.17.0",
    "better-sqlite3": "^9.4.0",
    "sqlite-vec": "^0.1.0"
  }
}
```

---

### **Project Structure**

```
sql-context/
├── src/
│   ├── index.ts                 # MCP server entry
│   ├── parser/
│   │   ├── tsql-parser.ts       # T-SQL AST builder
│   │   ├── chunker.ts           # Smart chunking logic
│   │   └── extractor.ts         # Metadata extraction
│   ├── embeddings/
│   │   ├── generator.ts         # Local embedding generation
│   │   └── models.ts            # Model management
│   ├── storage/
│   │   ├── vector-db.ts         # SQLite vector operations
│   │   ├── bm25.ts              # FTS5 search
│   │   └── schema.ts            # Database schema
│   ├── search/
│   │   ├── hybrid-search.ts     # Combined search
│   │   └── ranking.ts           # Result scoring
│   ├── indexer/
│   │   ├── file-watcher.ts      # Incremental indexing
│   │   └── indexer.ts           # Main indexing logic
│   └── tools/
│       └── mcp-tools.ts         # MCP tool definitions
├── test/
│   └── fixtures/                # Sample T-SQL files
├── package.json
├── tsconfig.json
└── README.md
```

---

### **Implementation Phases**

#### **Phase 1: Core Parser & Chunker**
- Build T-SQL parser to extract structure
- Implement smart chunking algorithm
- Extract metadata (tables, procs, variables)
- Unit tests with real stored procedures

#### **Phase 2: Embedding & Storage**
- Set up SQLite with sqlite-vec
- Integrate @xenova/transformers
- Store chunks with embeddings
- Build FTS5 index for BM25

#### **Phase 3: Search & Retrieval**
- Implement vector similarity search
- Implement BM25 lexical search
- Build hybrid scoring algorithm
- Format results with context

#### **Phase 4: MCP Integration**
- Build MCP server with tools
- Implement file indexing tool
- Implement search tools
- Implement dependency analysis

#### **Phase 5: Polish & Optimization**
- Incremental indexing (only changed files)
- Caching for frequent queries
- Performance optimization
- Documentation

---

### **Questions Before We Start:**

1. **Do you have sample T-SQL stored procedures** I can use as test fixtures? (The more complex, the better for testing chunking)

2. **File organization:** Will your SQL files be:
   - One procedure per file?
   - Multiple procedures per file?
   - Mixed with other SQL (tables, views)?

3. **Initial scope:** Should we start with JUST stored procedures, or also index:
   - Functions (scalar, table-valued)?
   - Views?
   - Triggers?

4. **Embedding model:** Should I use the faster `all-MiniLM-L6-v2` or better quality `all-mpnet-base-v2`?

5. **Configuration:** Should database path, chunk size, overlap be configurable via a config file?