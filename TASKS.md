# Implementation Tasks

A structured task breakdown for implementing SQL-Context. Tasks are organized by module and can be distributed across team members.

---

## 🎯 How to Use This Guide

- **Each section** can be assigned to different developers
- **Dependencies** are noted (some tasks must complete before others)
- **Estimated time** helps with planning
- **Complexity** indicates skill level needed

**Legend:**
- 🟢 Easy (Junior dev can handle)
- 🟡 Medium (Mid-level dev)
- 🔴 Hard (Senior dev or specialized skill)
- ⏱️ Time estimate (rough)
- 🔗 Dependencies (must be done first)

---

## Phase 1: Foundation & Setup

### Task 1.1: Project Infrastructure
**Assignable to: DevOps/Infrastructure Lead**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 1 hour
**Dependencies:** None

- [ ] Set up Node.js project structure
- [ ] Configure TypeScript build process
- [ ] Set up ESLint and Prettier
- [ ] Configure test framework (Jest)
- [ ] Set up GitHub repository
- [ ] Add .gitignore and .npmignore
- [ ] Create initial package.json scripts

**Deliverables:**
- Working `npm install`
- Working `npm run build`
- Working `npm test` (even if no tests yet)

---

### Task 1.2: Utility Modules
**Assignable to: Junior/Mid Developer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 2 hours
**Dependencies:** Task 1.1

**Files to create:**
```
src/utils/
├── logger.ts        # Console logger with levels
├── config.ts        # Load env vars with validation
└── helpers.ts       # Common utility functions
```

**Requirements:**
```typescript
// logger.ts - Simple console logger
class Logger {
    debug(message: string, ...args: any[]): void
    info(message: string, ...args: any[]): void
    warn(message: string, ...args: any[]): void
    error(message: string, ...args: any[]): void
}

// config.ts - Load and validate config
function loadConfig(): Config {
    // Read from env vars
    // Validate required fields
    // Return Config object
}

// helpers.ts - Common functions
function computeFileHash(filePath: string): string
function ensureDirectory(path: string): void
```

**Tests needed:**
- Logger outputs at correct levels
- Config throws on missing required vars
- File hash is consistent

---

### Task 1.3: Database Schema Setup
**Assignable to: Database Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** Task 1.1

**Files to create:**
```
src/storage/
├── database.ts      # Database wrapper class
└── schema.ts        # Schema initialization (already created)
```

**Requirements:**
```typescript
// database.ts
class Database {
    constructor(dbPath: string)
    initialize(): void
    close(): void

    // Transaction support
    transaction<T>(fn: () => T): T

    // Prepared statements
    prepare(sql: string): Statement
}
```

**Tests needed:**
- Database creates file
- Schema initializes correctly
- Transactions rollback on error
- Prepared statements work

---

## Phase 2: T-SQL Parser

### Task 2.1: Regex Patterns
**Assignable to: Mid/Senior Developer (SQL knowledge required)**
**Complexity:** 🔴 Hard
**Time:** ⏱️ 6 hours
**Dependencies:** Task 1.1

**File to create:**
```
src/parser/patterns.ts
```

**Requirements:**
Create regex patterns to extract:
- Procedure headers (name, parameters)
- Table references (SELECT, INSERT, UPDATE, DELETE)
- Procedure calls (EXEC)
- CTEs (WITH ... AS)
- Variables (DECLARE)
- Temp tables (CREATE TABLE #)
- BEGIN/END blocks
- TRY/CATCH blocks
- Comments

**Tests needed:**
- Each pattern tested with 5+ real examples
- Edge cases (nested blocks, multiple CTEs)
- Performance (should be fast)

**Example test cases needed:**
```sql
-- Simple procedure
CREATE PROCEDURE sp_Simple AS BEGIN SELECT 1 END

-- Complex procedure with everything
CREATE PROCEDURE sp_Complex
    @Param1 INT,
    @Param2 VARCHAR(50) = 'default'
AS
BEGIN
    DECLARE @Var1 INT;
    CREATE TABLE #Temp (ID INT);

    ;WITH CTE AS (SELECT * FROM Orders)
    SELECT * FROM CTE;

    BEGIN TRY
        UPDATE Customers SET Name = @Param2;
        EXEC sp_OtherProc @Param1;
    END TRY
    BEGIN CATCH
        THROW;
    END CATCH
END
```

---

### Task 2.2: T-SQL Parser Implementation
**Assignable to: Senior Developer**
**Complexity:** 🔴 Hard
**Time:** ⏱️ 8 hours
**Dependencies:** Task 2.1

**Files to create:**
```
src/parser/
├── tsql-parser.ts   # Main parser
└── extractor.ts     # Metadata extraction
```

**Requirements:**
```typescript
// tsql-parser.ts
function parseProcedure(sqlText: string, filePath: string): ParsedProcedure {
    // Use patterns from Task 2.1
    // Extract all metadata
    // Handle parse errors gracefully
    // Return ParsedProcedure object
}

// extractor.ts
function extractMetadata(parsed: ParsedProcedure): ProcedureMetadata {
    // Extract tables used
    // Extract procedures called
    // Extract variables
    // Extract complexity metrics
}
```

**Tests needed:**
- Parse simple procedures
- Parse complex procedures
- Handle malformed SQL gracefully
- Extract all metadata correctly
- Performance test (100 procedures in <10 seconds)

---

### Task 2.3: Smart Chunking
**Assignable to: Mid/Senior Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 2.2

**File to create:**
```
src/parser/chunker.ts
```

**Requirements:**
```typescript
function chunkProcedure(
    parsed: ParsedProcedure,
    config: ChunkingConfig
): Chunk[] {
    // Create metadata chunk (always)
    // Create chunks for CTEs
    // Create chunks for major blocks
    // Add 20% overlap between chunks
    // Return array of chunks
}
```

**Tests needed:**
- Small procedure = 2-3 chunks
- Large procedure = appropriate chunks with overlap
- Metadata chunk always included
- Chunks have proper line numbers

---

## Phase 3: Embeddings

### Task 3.1: Embedding Generator
**Assignable to: ML/AI Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 1.1

**Files to create:**
```
src/embeddings/
├── generator.ts     # Embedding generation
└── model-manager.ts # Model loading/caching
```

**Requirements:**
```typescript
// generator.ts
class EmbeddingGenerator {
    async initialize(modelName: string): Promise<void>
    async generateEmbedding(text: string): Promise<Float32Array>
    async generateBatch(texts: string[]): Promise<Float32Array[]>
}

// model-manager.ts
class ModelManager {
    async loadModel(name: string): Promise<Pipeline>
    getCachedModel(name: string): Pipeline | null
}
```

**Tests needed:**
- Model downloads and loads
- Embeddings are 384 dimensions
- Batch generation works
- Embeddings are normalized
- Similar text has high cosine similarity

---

### Task 3.2: Embedding Storage
**Assignable to: Database Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** Task 1.3, Task 3.1

**File to create:**
```
src/storage/embedding-storage.ts
```

**Requirements:**
```typescript
class EmbeddingStorage {
    saveEmbedding(chunkId: number, embedding: Float32Array): void
    getEmbedding(chunkId: number): Float32Array | null
    getAllEmbeddings(): Map<number, Float32Array>

    // Convert Float32Array <-> BLOB
    private embeddingToBlob(embedding: Float32Array): Buffer
    private blobToEmbedding(blob: Buffer): Float32Array
}
```

**Tests needed:**
- Store and retrieve embeddings
- Conversion is lossless
- Bulk operations work
- Performance (1000 embeddings in <1 second)

---

## Phase 4: Search Implementation

### Task 4.1: BM25 Search (FTS5)
**Assignable to: Database Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 1.3

**File to create:**
```
src/search/bm25.ts
```

**Requirements:**
```typescript
class BM25Search {
    search(query: string, limit: number): BM25SearchResult[]

    // Uses SQLite FTS5
    // Returns ranked results with scores
}
```

**Tests needed:**
- Simple keyword search works
- Multi-word queries work
- Ranking is sensible
- Performance (<10ms for 1000 docs)

---

### Task 4.2: Vector Search
**Assignable to: ML/AI Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 5 hours
**Dependencies:** Task 3.2

**File to create:**
```
src/search/vector-search.ts
```

**Requirements:**
```typescript
class VectorSearch {
    search(
        queryEmbedding: Float32Array,
        limit: number
    ): VectorSearchResult[]

    // Compute cosine similarity in JavaScript
    // Rank by similarity
    // Return top K results
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number
```

**Tests needed:**
- Similar embeddings rank highly
- Dissimilar embeddings rank low
- Performance (<100ms for 1000 vectors)
- Top K are actually the highest scoring

---

### Task 4.3: Hybrid Search
**Assignable to: Senior Developer**
**Complexity:** 🔴 Hard
**Time:** ⏱️ 6 hours
**Dependencies:** Task 4.1, Task 4.2

**File to create:**
```
src/search/hybrid-search.ts
```

**Requirements:**
```typescript
class HybridSearch {
    async search(
        query: string,
        topK: number,
        alpha: number  // BM25 weight
    ): Promise<SearchResult[]> {
        // 1. Generate query embedding
        // 2. BM25 search
        // 3. Vector search
        // 4. Merge and re-rank
        // 5. Group by procedure
        // 6. Return top K
    }
}
```

**Tests needed:**
- Both search methods contribute
- Alpha parameter works (0 = all vector, 1 = all BM25)
- Results are properly merged
- Duplicate procedures handled
- Performance (<100ms)

---

## Phase 5: Indexer

### Task 5.1: File Scanner
**Assignable to: Junior/Mid Developer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 2 hours
**Dependencies:** Task 1.2

**File to create:**
```
src/indexer/file-scanner.ts
```

**Requirements:**
```typescript
class FileScanner {
    scanDirectory(path: string): string[]  // Returns .sql files
    readFile(filePath: string): string     // Returns content
}
```

**Tests needed:**
- Finds all .sql files recursively
- Handles missing directories
- Ignores non-.sql files

---

### Task 5.2: Hash Tracker (Incremental Indexing)
**Assignable to: Mid Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** Task 1.3, Task 5.1

**File to create:**
```
src/indexer/hash-tracker.ts
```

**Requirements:**
```typescript
class HashTracker {
    getStoredHash(filePath: string): string | null
    hasChanged(filePath: string, currentHash: string): boolean
    updateHash(filePath: string, hash: string): void
}
```

**Tests needed:**
- Detects changed files
- Unchanged files skipped
- New files detected

---

### Task 5.3: Main Indexer
**Assignable to: Senior Developer**
**Complexity:** 🔴 Hard
**Time:** ⏱️ 8 hours
**Dependencies:** Task 2.2, Task 2.3, Task 3.1, Task 5.1, Task 5.2

**File to create:**
```
src/indexer/indexer.ts
```

**Requirements:**
```typescript
class Indexer {
    async indexFiles(path: string): Promise<IndexStats> {
        // 1. Scan for SQL files
        // 2. Check which are new/changed
        // 3. Parse procedures
        // 4. Chunk procedures
        // 5. Generate embeddings
        // 6. Store in database
        // 7. Update dependencies
        // 8. Return statistics
    }
}
```

**Tests needed:**
- Index single file
- Index directory
- Incremental indexing works
- Statistics are accurate
- Performance (100+ procs/min)

---

## Phase 6: Dependencies

### Task 6.1: Dependency Analyzer
**Assignable to: Mid Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 2.2

**File to create:**
```
src/dependencies/analyzer.ts
```

**Requirements:**
```typescript
class DependencyAnalyzer {
    analyzeProcedure(name: string): Dependencies

    // Returns:
    // - Tables read
    // - Tables written
    // - Procedures called
    // - Called by (reverse lookup)
}
```

**Tests needed:**
- Finds all dependencies
- Distinguishes reads vs writes
- Handles circular dependencies

---

### Task 6.2: Dependency Graph Builder
**Assignable to: Mid/Senior Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 6.1

**File to create:**
```
src/dependencies/graph-builder.ts
```

**Requirements:**
```typescript
class GraphBuilder {
    buildDependencyTree(
        procedureName: string,
        depth: number
    ): DependencyNode

    // Builds tree structure
    // Limits to specified depth
    // Handles cycles
}
```

**Tests needed:**
- Builds tree correctly
- Depth limiting works
- Circular dependencies don't cause infinite loops

---

## Phase 7: MCP Tools

### Task 7.1: index_sql_files Tool
**Assignable to: Mid Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** Task 5.3

**File to create:**
```
src/tools/index-tool.ts
```

**Requirements:**
```typescript
server.registerTool(
    'index_sql_files',
    {
        title: 'Index SQL Files',
        description: '...',
        inputSchema: { path: z.string() },
        outputSchema: { ... }
    },
    async ({ path }) => {
        // Call indexer
        // Return statistics
    }
);
```

**Tests needed:**
- Tool registers successfully
- Parameters validated
- Returns proper format
- Error handling works

---

### Task 7.2: search_procedures Tool
**Assignable to: Mid Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 4.3

**File to create:**
```
src/tools/search-tool.ts
```

**Requirements:**
- Natural language search
- Optional filters
- Returns formatted results
- Includes dependencies if requested

---

### Task 7.3: get_procedure Tool
**Assignable to: Junior/Mid Developer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 2 hours
**Dependencies:** Task 1.3

**File to create:**
```
src/tools/get-procedure-tool.ts
```

**Requirements:**
- Retrieve by name
- Include full code
- Optional: include called procedures
- Formatted output

---

### Task 7.4: analyze_dependencies Tool
**Assignable to: Mid Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** Task 6.2

**File to create:**
```
src/tools/analyze-deps-tool.ts
```

**Requirements:**
- Analyze single procedure
- Configurable depth
- Formatted tree output

---

### Task 7.5: refresh_index Tool
**Assignable to: Junior/Mid Developer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 2 hours
**Dependencies:** Task 5.3

**File to create:**
```
src/tools/refresh-tool.ts
```

**Requirements:**
- Re-index changed files
- Optional: specific path
- Return statistics

---

## Phase 8: MCP Server Setup

### Task 8.1: MCP Server Entry Point
**Assignable to: Senior Developer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** All Task 7.x

**File to create:**
```
src/index.ts
```

**Requirements:**
```typescript
// Initialize MCP server
const server = new McpServer({
    name: 'sql-context',
    version: '0.1.0'
});

// Register all tools
// Set up stdio transport
// Connect and run
```

**Tests needed:**
- Server starts
- All tools registered
- Stdio transport works
- Error handling

---

## Phase 9: Testing & Quality

### Task 9.1: Unit Tests
**Assignable to: QA/Test Engineer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 8 hours
**Dependencies:** All implementation tasks

**Requirements:**
- Test coverage >80%
- All modules have tests
- Edge cases covered
- Performance tests

---

### Task 9.2: Integration Tests
**Assignable to: QA/Test Engineer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 6 hours
**Dependencies:** Task 8.1

**Requirements:**
- End-to-end workflow tests
- Index → search → retrieve
- MCP protocol tests
- Real SQL file fixtures

---

### Task 9.3: Performance Testing
**Assignable to: Performance Engineer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 4 hours
**Dependencies:** Task 9.2

**Requirements:**
- Benchmark indexing speed
- Benchmark search speed
- Memory profiling
- Identify bottlenecks

---

## Phase 10: Documentation & Polish

### Task 10.1: Code Documentation
**Assignable to: Technical Writer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 4 hours
**Dependencies:** All implementation

**Requirements:**
- JSDoc comments on all public APIs
- Inline comments for complex logic
- Type definitions documented

---

### Task 10.2: Sample Fixtures
**Assignable to: Junior Developer**
**Complexity:** 🟢 Easy
**Time:** ⏱️ 2 hours
**Dependencies:** None

**File to create:**
```
test/fixtures/sample-procedures/
├── simple/
│   └── sp_GetCustomer.sql
├── complex/
│   └── sp_ProcessOrder.sql
└── edge-cases/
    └── sp_WeirdSyntax.sql
```

**Requirements:**
- 10+ sample procedures
- Range of complexity
- Cover all patterns
- Real-world examples

---

### Task 10.3: Build & Release
**Assignable to: DevOps Engineer**
**Complexity:** 🟡 Medium
**Time:** ⏱️ 3 hours
**Dependencies:** All tasks

**Requirements:**
- CI/CD pipeline (GitHub Actions)
- Automated tests on PR
- Build artifacts
- Release process
- npm package publishing

---

## 📊 Task Summary

### By Complexity
- 🟢 Easy: 8 tasks (~18 hours)
- 🟡 Medium: 20 tasks (~83 hours)
- 🔴 Hard: 5 tasks (~28 hours)

**Total Estimated Time: ~129 hours**

### By Phase
1. Foundation: ~6 hours (3 tasks)
2. Parser: ~18 hours (3 tasks)
3. Embeddings: ~7 hours (2 tasks)
4. Search: ~15 hours (3 tasks)
5. Indexer: ~13 hours (3 tasks)
6. Dependencies: ~8 hours (2 tasks)
7. MCP Tools: ~14 hours (5 tasks)
8. Server Setup: ~4 hours (1 task)
9. Testing: ~18 hours (3 tasks)
10. Documentation: ~9 hours (3 tasks)

### Parallel Work Opportunities

**Can work simultaneously:**
- Phase 1 (Foundation) → Phase 2 (Parser)
- Phase 3 (Embeddings) → Phase 4 (Search) (different developers)
- Phase 6 (Dependencies) → Phase 5 (Indexer) (after Phase 2)
- Phase 7 (All tools can be built in parallel)

**Critical Path:**
Phase 1 → Phase 2 → Phase 5 → Phase 7 → Phase 8

---

## 👥 Suggested Team Assignments

### Team of 3 Developers

**Developer 1 (Senior - Backend Focus):**
- Task 2.1, 2.2 (Parser) - 14 hours
- Task 4.3 (Hybrid search) - 6 hours
- Task 5.3 (Indexer) - 8 hours
- Task 8.1 (Server) - 4 hours
- **Total: ~32 hours**

**Developer 2 (Mid - Database/Search Focus):**
- Task 1.3 (Schema) - 3 hours
- Task 4.1, 4.2 (Search) - 9 hours
- Task 3.2 (Storage) - 3 hours
- Task 6.1, 6.2 (Dependencies) - 8 hours
- **Total: ~23 hours**

**Developer 3 (Mid - Tools/Integration):**
- Task 1.1, 1.2 (Setup) - 3 hours
- Task 2.3 (Chunking) - 4 hours
- Task 3.1 (Embeddings) - 4 hours
- Task 7.x (All tools) - 14 hours
- Task 5.1, 5.2 (Scanner/Tracker) - 5 hours
- **Total: ~30 hours**

**Plus QA/Testing:**
- Task 9.x (Testing) - 18 hours
- Task 10.x (Docs/Polish) - 9 hours

### Team of 5 Developers

**Senior Dev 1:** Parser & Core Logic (Task 2.x, 8.1)
**Senior Dev 2:** Search Implementation (Task 4.x)
**Mid Dev 1:** Database & Storage (Task 1.3, 3.2, 6.x)
**Mid Dev 2:** Embeddings & Indexer (Task 3.1, 5.x)
**Mid Dev 3:** MCP Tools (Task 7.x, 1.1, 1.2)
**QA Engineer:** Testing & Quality (Task 9.x, 10.x)

---

## �� Task Tracking

Use GitHub Issues/Projects to track:

**Labels:**
- `phase-1-foundation`
- `phase-2-parser`
- `phase-3-embeddings`
- etc.

**Milestones:**
- M1: Foundation Complete
- M2: Parser Complete
- M3: Search Complete
- M4: MCP Server Complete
- M5: Testing Complete
- M6: Launch Ready

**Status:**
- Todo
- In Progress
- In Review
- Done

---

## ✅ Definition of Done

Each task is "done" when:
- [ ] Code written and committed
- [ ] Unit tests pass (>80% coverage for that module)
- [ ] Code reviewed by peer
- [ ] Documentation updated (JSDoc)
- [ ] No linter warnings
- [ ] Integration test passes (if applicable)

---

## 🚀 Getting Started

1. **Assign Phase 1 tasks** (Foundation) - Start immediately
2. **Assign Phase 2 tasks** (Parser) - Can start in parallel with Phase 1
3. **Weekly sync** - Review progress, adjust assignments
4. **Milestone reviews** - Demo at end of each phase

**Estimated Timeline:**
- With 3 developers: 3-4 weeks
- With 5 developers: 2-3 weeks
- With single developer: 6-8 weeks

---

## 📞 Questions?

For task clarification, see:
- [ARCHITECTURE.md](./ARCHITECTURE.md) - Technical details
- [MEM0-INSIGHTS.md](./MEM0-INSIGHTS.md) - Design patterns
- [README.md](./README.md) - Overview

**Ready to build!** 🎉
