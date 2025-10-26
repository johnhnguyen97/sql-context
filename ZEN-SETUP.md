# Zen MCP Server Integration Guide for SQL-Context

Complete guide for integrating SQL-Context MCP server with Zen MCP Server and its task management capabilities.

## Table of Contents
- [Prerequisites](#prerequisites)
- [Quick Setup](#quick-setup)
- [Configuration](#configuration)
- [Using the Task System](#using-the-task-system)
- [Verification](#verification)
- [Available Tools](#available-tools)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

1. **Zen MCP Server** installed and running from `C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main`
2. **Node.js** v18 or higher
3. **SQL-Context** built and ready:
   ```bash
   cd C:\Users\jnguyen\Documents\Project\MCP\sql-context
   npm install
   npm run build
   ```

---

## Quick Setup

### Step 1: Build SQL-Context (2 minutes)

```bash
# Navigate to SQL-Context directory
cd C:\Users\jnguyen\Documents\Project\MCP\sql-context

# Install dependencies and build
npm install
npm run build

# Verify the build
dir dist\index.js
```

### Step 2: Configure Zen MCP Server (3 minutes)

Add SQL-Context to your Zen MCP Server configuration:

**Option A: Environment Configuration**

Create or edit `.env` in the Zen MCP Server directory:

```bash
# SQL-Context MCP Tool
SQL_CONTEXT_ENABLED=true
SQL_CONTEXT_PATH=C:\Users\jnguyen\Documents\Project\MCP\sql-context\dist\index.js
SQL_CONTEXT_DB=C:\databases\sql-procedures.db
SQL_FILES_PATH=C:\projects\sql
```

**Option B: Zen Configuration File**

Edit `C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main\conf\mcp_tools.json`:

```json
{
  "tools": [
    {
      "name": "sql-context",
      "enabled": true,
      "command": "node",
      "args": [
        "C:\\Users\\jnguyen\\Documents\\Project\\MCP\\sql-context\\dist\\index.js"
      ],
      "env": {
        "SQL_CONTEXT_DB": "C:\\databases\\sql-procedures.db",
        "SQL_FILES_PATH": "C:\\projects\\sql",
        "EMBEDDING_MODEL": "all-MiniLM-L6-v2",
        "CHUNK_SIZE": "150",
        "CHUNK_OVERLAP": "0.2",
        "SEARCH_ALPHA": "0.5",
        "LOG_LEVEL": "info"
      }
    }
  ]
}
```

### Step 3: Configure Zen Tasks (1 minute)

Create or edit `.zen/tasks.json` in your workspace:

```json
{
  "tasks": [
    {
      "id": "index-sql",
      "label": "📚 Index SQL Procedures",
      "tool": "sql-context",
      "action": "index_sql_files",
      "args": {
        "path": "${env:SQL_FILES_PATH}"
      },
      "description": "Index SQL procedures for semantic search"
    },
    {
      "id": "search-procedures",
      "label": "🔍 Search Procedures",
      "tool": "sql-context",
      "action": "search_procedures",
      "args": {
        "query": "${input:query}",
        "top_k": 5
      },
      "description": "Search indexed SQL procedures"
    },
    {
      "id": "analyze-deps",
      "label": "🌲 Analyze Dependencies",
      "tool": "sql-context",
      "action": "analyze_dependencies",
      "args": {
        "procedure_name": "${input:procedureName}",
        "depth": 2
      },
      "description": "Analyze procedure dependencies"
    },
    {
      "id": "table-impact",
      "label": "📊 Table Impact Analysis",
      "tool": "sql-context",
      "action": "get_procedures_by_table",
      "args": {
        "table_name": "${input:tableName}"
      },
      "description": "Find procedures affecting a table"
    }
  ]
}
```

### Step 4: Verify Connection (30 seconds)

```bash
# Start Zen MCP Server
cd C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main
python server.py

# Check that sql-context is loaded
# Look for: "✅ sql-context MCP tool loaded"
```

---

## Configuration

### Full Configuration Example

```json
{
  "mcp_tools": {
    "sql-context": {
      "enabled": true,
      "command": "node",
      "args": [
        "C:\\Users\\jnguyen\\Documents\\Project\\MCP\\sql-context\\dist\\index.js"
      ],
      "env": {
        "SQL_CONTEXT_DB": "C:\\databases\\sql-procedures.db",
        "SQL_FILES_PATH": "C:\\projects\\sql",
        "EMBEDDING_MODEL": "all-MiniLM-L6-v2",
        "CHUNK_SIZE": "150",
        "CHUNK_OVERLAP": "0.2",
        "SEARCH_ALPHA": "0.5",
        "LOG_LEVEL": "info"
      },
      "timeout": 30000,
      "retries": 3
    }
  }
}
```

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SQL_CONTEXT_DB` | ✅ Yes | - | Path to SQLite database file |
| `SQL_FILES_PATH` | ✅ Yes | - | Path to SQL files directory |
| `EMBEDDING_MODEL` | ❌ No | `all-MiniLM-L6-v2` | Embedding model name |
| `CHUNK_SIZE` | ❌ No | `150` | Tokens per chunk |
| `CHUNK_OVERLAP` | ❌ No | `0.2` | Overlap between chunks (0.0-1.0) |
| `SEARCH_ALPHA` | ❌ No | `0.5` | BM25 vs Vector weight (0.0-1.0) |
| `LOG_LEVEL` | ❌ No | `info` | Logging verbosity |

### Path Configuration Tips

**Windows Paths:**
- Use double backslashes: `C:\\path\\to\\file`
- Or forward slashes: `C:/path/to/file`
- Use absolute paths, not relative

**Example:**
```json
"env": {
  "SQL_CONTEXT_DB": "C:\\Users\\jnguyen\\Documents\\databases\\sql.db",
  "SQL_FILES_PATH": "C:\\projects\\company\\sql\\procedures"
}
```

---

## Using the Task System

Zen MCP Server has a powerful task system. Here's how to use it with SQL-Context:

### Task Configuration Structure

```json
{
  "tasks": [
    {
      "id": "unique-task-id",
      "label": "Display Name",
      "tool": "sql-context",
      "action": "mcp_tool_name",
      "args": { /* tool arguments */ },
      "description": "What this task does"
    }
  ]
}
```

### Available Actions (MCP Tools)

1. **index_sql_files** - Index SQL files
2. **search_procedures** - Search procedures
3. **get_procedure** - Get specific procedure
4. **analyze_dependencies** - Analyze dependencies
5. **get_procedures_by_table** - Find procedures by table

### Task Examples

**Example 1: Index SQL Procedures**
```json
{
  "id": "index-all",
  "label": "📚 Index All SQL Procedures",
  "tool": "sql-context",
  "action": "index_sql_files",
  "args": {
    "path": "C:\\projects\\sql"
  },
  "description": "Index all SQL procedures for semantic search"
}
```

**Example 2: Search with Custom Parameters**
```json
{
  "id": "search-auth",
  "label": "🔐 Find Authentication Code",
  "tool": "sql-context",
  "action": "search_procedures",
  "args": {
    "query": "user authentication login session",
    "top_k": 10,
    "include_dependencies": true
  },
  "description": "Find authentication-related procedures"
}
```

**Example 3: Deep Dependency Analysis**
```json
{
  "id": "deep-deps",
  "label": "🌲 Deep Dependency Tree",
  "tool": "sql-context",
  "action": "analyze_dependencies",
  "args": {
    "procedure_name": "${input:procedureName}",
    "depth": 3
  },
  "description": "Show 3 levels of dependencies"
}
```

### Task Variables

Zen supports these input variables:

| Variable | Description | Example |
|----------|-------------|---------|
| `${input:name}` | Prompt user for input | `${input:procedureName}` |
| `${env:VAR}` | Environment variable | `${env:SQL_FILES_PATH}` |
| `${workspace}` | Current workspace path | `${workspace}/sql` |
| `${file}` | Current file path | `${file}` |

### Running Tasks

**Via Zen CLI:**
```bash
# List available tasks
zen tasks list

# Run a specific task
zen task run index-sql

# Run with input
zen task run search-procedures --query "payment processing"
```

**Via Zen API:**
```python
from zen_mcp import ZenClient

client = ZenClient()
result = client.run_task("index-sql")
print(result)
```

---

## Verification

### Test Your Setup

**1. Check Zen MCP Server logs:**
```bash
cd C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main
python server.py --verbose

# Look for:
# ✅ Loading MCP tools...
# ✅ sql-context: READY
# ✅ 5 tools available
```

**2. Test via Zen CLI:**
```bash
# List available tools
zen tools list
# Should show: sql-context (5 actions available)

# Test indexing
zen tool sql-context index_sql_files --path "C:/projects/sql"

# Test search
zen tool sql-context search_procedures --query "order processing"
```

### Expected Behavior

**Successful connection:**
```
✅ sql-context MCP tool initialized
✅ Node.js subprocess started (PID: 12345)
✅ 5 MCP actions available:
   - index_sql_files
   - search_procedures
   - get_procedure
   - analyze_dependencies
   - get_procedures_by_table
```

**Successful indexing:**
```
Indexing SQL procedures...
✅ Indexed 247 procedures
   - 145 stored procedures
   - 82 functions
   - 20 triggers
✅ Generated 1,234 chunks
✅ Search index ready
```

**Successful search:**
```
Found 12 procedures related to "order processing":

1. sp_ProcessOrder (relevance: 0.94)
   - Handles order creation and validation
   - Dependencies: sp_ValidateOrder, sp_UpdateInventory

2. sp_CancelOrder (relevance: 0.87)
   - Cancels orders and refunds payments
   - Dependencies: sp_ProcessRefund, sp_NotifyCustomer

[...]
```

---

## Available Tools

When SQL-Context is integrated with Zen, these MCP tools are available:

### 1. `index_sql_files`
**Purpose:** Index T-SQL files from a directory or specific file

**Arguments:**
- `path` (string, required): File or directory path to index

**Example:**
```bash
zen tool sql-context index_sql_files --path "C:/projects/sql"
```

### 2. `search_procedures`
**Purpose:** Search procedures using natural language

**Arguments:**
- `query` (string, required): Natural language search query
- `top_k` (number, optional): Number of results (default: 5)
- `include_dependencies` (boolean, optional): Include deps (default: true)

**Example:**
```bash
zen tool sql-context search_procedures --query "payment processing" --top_k 10
```

### 3. `get_procedure`
**Purpose:** Get specific procedure with full context

**Arguments:**
- `name` (string, required): Procedure name
- `include_called_procs` (boolean, optional): Include called procedures
- `include_table_schemas` (boolean, optional): Include table schemas

**Example:**
```bash
zen tool sql-context get_procedure --name "sp_ProcessOrder" --include_called_procs true
```

### 4. `analyze_dependencies`
**Purpose:** Analyze procedure dependencies

**Arguments:**
- `procedure_name` (string, required): Procedure to analyze
- `depth` (number, optional): Levels deep to traverse (default: 1)

**Example:**
```bash
zen tool sql-context analyze_dependencies --procedure_name "sp_ProcessOrder" --depth 2
```

### 5. `get_procedures_by_table`
**Purpose:** Find all procedures that use a table

**Arguments:**
- `table_name` (string, required): Table name to search for

**Example:**
```bash
zen tool sql-context get_procedures_by_table --table_name "Orders"
```

---

## Troubleshooting

### SQL-Context Not Loading

**Possible causes:**
1. Node.js not in PATH
2. Incorrect file paths in config
3. Build not completed
4. Permission issues

**Solutions:**

```powershell
# Verify Node.js
node --version  # Should be v18+

# Verify build
dir C:\Users\jnguyen\Documents\Project\MCP\sql-context\dist\index.js

# Check Zen logs
cd C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main
python server.py --log-level debug
```

### "Cannot find module" Error

**Solution:** Rebuild the project
```bash
cd C:\Users\jnguyen\Documents\Project\MCP\sql-context
npm run clean
npm install
npm run build
```

### Database Connection Issues

**Check:**
1. Database path exists and is writable
2. SQL files path exists and contains .sql files
3. Paths use correct Windows format

**Example fix:**
```json
"env": {
  "SQL_CONTEXT_DB": "C:\\databases\\sql.db",  // ✅ Correct
  "SQL_FILES_PATH": "./sql"                    // ❌ Wrong (relative)
}
```

### Slow Search Performance

**Optimize configuration:**
```json
"env": {
  "CHUNK_SIZE": "100",        // Smaller chunks = faster
  "SEARCH_ALPHA": "0.7",      // Favor BM25 (faster than vector)
  "LOG_LEVEL": "warn"         // Less logging overhead
}
```

### Zen Server Crashes

**Common causes:**
1. Indexing very large SQL files (>10MB each)
2. Memory issues with embeddings
3. Corrupted database

**Solutions:**
```bash
# Delete and rebuild database
del C:\databases\sql-procedures.db

# Restart Zen with more memory
set NODE_OPTIONS=--max-old-space-size=4096
python server.py
```

---

## Best Practices

### 1. Database Location
Store the database in a persistent location:
```
✅ C:\databases\sql-procedures.db
❌ C:\temp\sql.db
```

### 2. Task Organization
Group related tasks by function:
```json
{
  "tasks": [
    // Indexing
    { "id": "index-all", "label": "📚 Index All" },
    { "id": "index-changed", "label": "🔄 Re-index Changed" },

    // Search
    { "id": "search", "label": "🔍 Search" },
    { "id": "find-table", "label": "📊 Find by Table" },

    // Analysis
    { "id": "deps", "label": "🌲 Dependencies" },
    { "id": "impact", "label": "⚡ Impact Analysis" }
  ]
}
```

### 3. Use Environment Variables
Reference paths via environment variables for portability:
```json
{
  "args": {
    "path": "${env:SQL_FILES_PATH}"
  }
}
```

### 4. Multiple Projects
Create separate tool configurations for different projects:
```json
{
  "mcp_tools": {
    "sql-context-main": { /* main project */ },
    "sql-context-legacy": { /* legacy project */ }
  }
}
```

---

## Example Workflows

### Workflow 1: Onboarding to Legacy Code

```bash
# 1. Index all procedures
zen task run index-all

# 2. Explore by topic
zen tool sql-context search_procedures --query "order processing"
zen tool sql-context search_procedures --query "authentication"

# 3. Deep dive
zen tool sql-context get_procedure --name "sp_ProcessOrder" --include_called_procs true
```

### Workflow 2: Impact Analysis

```bash
# 1. Find table usage
zen task run table-impact --tableName "Orders"

# 2. Analyze dependencies
zen task run analyze-deps --procedureName "sp_ProcessOrder"

# 3. Assess impact
zen tool sql-context search_procedures --query "what would break if Orders table changes"
```

### Workflow 3: Code Reuse Discovery

```bash
# 1. Search for patterns
zen tool sql-context search_procedures --query "error handling patterns"
zen tool sql-context search_procedures --query "transaction management"

# 2. Compare implementations
zen tool sql-context get_procedure --name "sp_ProcessOrder"
zen tool sql-context get_procedure --name "sp_CancelOrder"
```

---

## Advanced Configuration

### Multiple SQL Projects

```json
{
  "mcp_tools": {
    "sql-context-main": {
      "enabled": true,
      "command": "node",
      "args": ["C:\\...\\sql-context\\dist\\index.js"],
      "env": {
        "SQL_CONTEXT_DB": "C:\\db\\main.db",
        "SQL_FILES_PATH": "C:\\projects\\main\\sql"
      }
    },
    "sql-context-legacy": {
      "enabled": true,
      "command": "node",
      "args": ["C:\\...\\sql-context\\dist\\index.js"],
      "env": {
        "SQL_CONTEXT_DB": "C:\\db\\legacy.db",
        "SQL_FILES_PATH": "C:\\projects\\legacy\\sql"
      }
    }
  }
}
```

### Performance Tuning

```json
{
  "env": {
    // Fast search, less accuracy
    "SEARCH_ALPHA": "0.8",      // 80% BM25, 20% semantic
    "CHUNK_SIZE": "75",

    // Balanced (recommended)
    "SEARCH_ALPHA": "0.5",      // 50/50 mix
    "CHUNK_SIZE": "150",

    // Best accuracy, slower
    "SEARCH_ALPHA": "0.2",      // 80% semantic, 20% BM25
    "CHUNK_SIZE": "200"
  }
}
```

### Timeout Configuration

```json
{
  "mcp_tools": {
    "sql-context": {
      "timeout": 60000,          // 60 seconds for large indexing jobs
      "retries": 3,              // Retry failed operations
      "retry_delay": 1000        // 1 second between retries
    }
  }
}
```

---

## Next Steps

1. ✅ Build SQL-Context
2. ✅ Configure Zen MCP Server to load SQL-Context
3. ✅ Create `.zen/tasks.json` for common workflows
4. ✅ Start Zen server and verify SQL-Context loads
5. ✅ Index your SQL procedures
6. ✅ Try example tasks and queries
7. 📚 Read [QUICKSTART.md](./QUICKSTART.md) for more examples
8. 📚 Read [EXAMPLES.md](./EXAMPLES.md) for advanced queries
9. 📚 Check [FAQ.md](./FAQ.md) for common questions

---

## Support

**Documentation:**
- [README.md](./README.md) - Overview and features
- [QUICKSTART.md](./QUICKSTART.md) - 5-minute setup
- [USAGE.md](./USAGE.md) - Comprehensive usage guide
- [EXAMPLES.md](./EXAMPLES.md) - Detailed query examples
- [FAQ.md](./FAQ.md) - Frequently asked questions

**Zen MCP Server:**
- Zen documentation: `C:\Users\jnguyen\Documents\Project\MCP\zen-mcp-server-main\docs`
- Zen GitHub: Check README in zen-mcp-server directory

**Issues & Feedback:**
- Report issues in the project repository
- Share feedback and suggestions

---

**Happy coding with SQL-Context + Zen MCP Server! 🚀**
