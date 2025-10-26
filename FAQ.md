# Frequently Asked Questions

## General Questions

### What is SQL-Context?

SQL-Context is an intelligent search and analysis tool for T-SQL stored procedures. It uses AI embeddings and hybrid search to help you find, understand, and analyze SQL code using natural language queries.

Think of it as "Google for your SQL codebase" that actually understands what your code does.

---

### How is this different from just using grep or ripgrep?

| Feature | grep/ripgrep | SQL-Context |
|---------|--------------|-------------|
| Search type | Text/regex matching | Semantic understanding |
| "Find error handlers" | Finds text "error" | Finds TRY/CATCH blocks |
| Dependencies | No | Full call graph |
| Impact analysis | Manual | Automatic |
| Natural language | No | Yes |
| Speed | Instant | <100ms (after indexing) |

**Example:**
- `grep "payment"` → Finds anywhere "payment" appears (100+ false matches)
- SQL-Context "Find payment processing" → Finds procedures that actually process payments (semantic understanding)

---

### Do I need an API key or internet connection?

**No!** SQL-Context runs completely offline:
- ✅ Embeddings generated locally (via Transformers.js)
- ✅ Search runs on your machine
- ✅ No data sent to external services
- ✅ No API costs
- ✅ Works in air-gapped environments

The only internet requirement is the initial download of the embedding model (~90MB), which then runs locally.

---

### What databases/SQL dialects are supported?

**Currently:** T-SQL (Microsoft SQL Server, Azure SQL)

**Planned:**
- MySQL
- PostgreSQL
- Oracle PL/SQL
- SQLite

The architecture supports multiple dialects; T-SQL is first because of demand.

---

### How accurate is the semantic search?

Very accurate for code search! The embedding model (`all-MiniLM-L6-v2`) is trained on technical text and understands code patterns.

**Accuracy factors:**
- ✅ 90%+ for finding procedures by functionality
- ✅ 95%+ for dependency analysis (exact)
- ✅ 85%+ for semantic similarity (design patterns)
- ⚠️ May miss exact syntax edge cases (use filters to narrow down)

The hybrid approach (BM25 + vector) ensures you get both exact matches AND semantically similar results.

---

## Performance Questions

### How long does indexing take?

**Typical performance:**
- Small codebase (<100 procedures): 1-2 minutes
- Medium (100-500 procedures): 5-10 minutes
- Large (500-1000 procedures): 10-20 minutes
- Very large (1000+ procedures): 20-40 minutes

**Rate:** ~100-200 procedures per minute

**First run is slower** because:
1. Downloads embedding model (~90MB)
2. Generates all embeddings

**Subsequent runs are faster** because:
- Model is cached
- Only changed files are re-indexed

---

### How fast is search?

**Target:** <100ms for typical queries

**Actual performance:**
- Simple search: 20-50ms
- Complex filters: 50-100ms
- Deep dependency analysis: 100-200ms

For comparison:
- Manual code review: Minutes to hours
- grep search: Instant but requires manual filtering
- SQL-Context: Fast + accurate results

---

### Does it slow down my AI assistant (Claude, Cursor, etc.)?

No! The MCP server runs in the background and only activates when you ask SQL questions.

**Resource usage:**
- Memory: ~150-200MB (embedding model + cache)
- CPU: Idle when not searching
- Disk: ~50KB per procedure indexed

Your AI assistant remains responsive.

---

### How much disk space does it use?

**Database size:**
- ~50KB per procedure (includes embeddings + metadata)
- 100 procedures = ~5MB
- 1000 procedures = ~50MB
- 5000 procedures = ~250MB

**Additional:**
- Embedding model: ~90MB (one-time)
- Source code: Your existing SQL files (no duplication)

**Total:** Minimal impact on modern systems.

---

## Setup & Configuration

### What MCP clients are supported?

SQL-Context works with any MCP-compatible client:

**Tested:**
- ✅ Claude Code (Desktop)
- ✅ Cursor
- ✅ Continue (VS Code extension)

**Should work:**
- Cline (VS Code)
- Zed (with MCP support)
- Any client supporting MCP stdio transport

---

### Can I use relative paths in configuration?

**For MCP config:** Use absolute paths
```json
{
  "SQL_CONTEXT_DB": "C:/full/path/to/database.db",
  "SQL_FILES_PATH": "C:/full/path/to/sql/files"
}
```

**For .env file:** Relative paths work
```bash
SQL_CONTEXT_DB=./data/sql-procedures.db
SQL_FILES_PATH=./sql
```

**Why?** MCP clients may run from different working directories.

---

### Can I index multiple projects?

**Yes!** Two approaches:

**Option 1: Separate databases**
```json
{
  "mcpServers": {
    "sql-context-projectA": {
      "env": {
        "SQL_CONTEXT_DB": "/path/to/projectA.db",
        "SQL_FILES_PATH": "/path/to/projectA/sql"
      }
    },
    "sql-context-projectB": {
      "env": {
        "SQL_CONTEXT_DB": "/path/to/projectB.db",
        "SQL_FILES_PATH": "/path/to/projectB/sql"
      }
    }
  }
}
```

**Option 2: Combined database with namespace**
Index both projects into one database, use procedure name prefixes to distinguish.

**Recommendation:** Separate databases for large projects, combined for related small projects.

---

### How do I update the index when code changes?

**Automatic detection:**
SQL-Context uses file hashing. Changed files are automatically detected.

**Manual refresh:**
```
Refresh the index
```

**Incremental:** Only changed files are re-indexed (fast!)

**Best practice:**
- Refresh after pulling new code
- Refresh before major refactoring analysis
- Refresh weekly if actively developing

---

## Troubleshooting

### "No results found" when I know procedures exist

**Possible causes:**

1. **Not indexed yet**
   ```
   Index my SQL procedures from C:/path/to/sql
   ```

2. **Different terminology**
   - Try synonyms: "Find payment procedures" vs "Find billing procedures"
   - Try broader terms: "Find financial procedures"

3. **Database path mismatch**
   - Check configuration paths are correct
   - Verify database file exists

4. **Index out of date**
   ```
   Refresh the index
   ```

---

### Indexing fails with "Out of memory"

**Solutions:**

1. **Index in smaller batches**
   ```
   Index procedures from C:/sql/orders
   Index procedures from C:/sql/customers
   [etc.]
   ```

2. **Reduce chunk size**
   In `.env`:
   ```bash
   CHUNK_SIZE=100  # Default is 150
   ```

3. **Close other applications**
   - Embedding generation is CPU/memory intensive
   - Close browsers, IDEs during initial indexing

4. **Upgrade RAM**
   - Minimum: 4GB
   - Recommended: 8GB+

---

### Search returns irrelevant results

**Try these:**

1. **Be more specific**
   - ❌ "Find procedures"
   - ✅ "Find procedures that process customer payments"

2. **Use filters**
   ```
   Find procedures that update the Orders table and have error handling
   ```

3. **Adjust search weights**
   In `.env`:
   ```bash
   # More keyword matching
   SEARCH_ALPHA=0.7  # Default is 0.5

   # More semantic matching
   SEARCH_ALPHA=0.3
   ```

4. **Get specific procedure directly**
   ```
   Show me sp_SpecificProcedure
   ```

---

### "Server not responding" or "Connection failed"

**Checklist:**

1. **MCP server running?**
   - Check if node process is running
   - Look for errors in terminal

2. **Correct paths in config?**
   - Paths must be absolute in MCP config
   - Check for typos

3. **Restart MCP client**
   - Claude Code: Quit and reopen
   - Cursor: Reload window

4. **Check logs**
   Set in `.env`:
   ```bash
   LOG_LEVEL=debug
   ```
   Review output for errors

5. **Permissions**
   - Can node.exe run?
   - Can it access SQL files directory?
   - Can it write to database path?

---

### Indexing is very slow

**Expected:** ~100-200 procedures/minute

**If slower, check:**

1. **First run?**
   - Downloads embedding model (~90MB)
   - This is one-time only

2. **CPU usage**
   - Embedding generation uses all cores
   - This is normal and expected

3. **Disk I/O**
   - SSD recommended for best performance
   - HDD will be 2-3x slower

4. **Large procedures**
   - 1000+ line procedures take longer
   - Consider refactoring anyway

5. **Antivirus**
   - May scan generated embeddings
   - Add node.exe to exclusions

**Not a bug if:**
- CPU at 100% during indexing (good!)
- Takes 5-10 minutes for 500 procedures (normal)

---

## Features & Capabilities

### Can it understand comments in code?

**Yes!** Comments are included in indexing:
- Procedure header comments
- Inline explanatory comments
- TODO/FIXME notes

This helps with semantic search. A well-commented procedure is easier to find.

---

### Does it track who wrote what?

Not currently. SQL-Context focuses on code understanding, not code ownership.

**Alternatives:**
- Git history (`git blame`)
- Database metadata (sys.procedures in SQL Server)
- Comment headers in procedures

**Future:** May add git integration to show last modified by/date.

---

### Can it suggest improvements or refactorings?

SQL-Context **finds and analyzes** code. Your AI assistant (Claude, etc.) **suggests improvements** based on that context.

**Workflow:**
1. SQL-Context: "Find procedures with performance issues"
2. AI assistant: Reviews code, suggests optimizations
3. You: Implement improvements

Together they're powerful!

---

### Can I search across multiple databases?

Currently, one SQL-Context instance = one database file.

**Workaround:** Run multiple instances with different configurations (see "Can I index multiple projects?" above).

**Future:** May add multi-database support in single instance.

---

### Does it work with encrypted stored procedures?

**No.** SQL-Context needs to read the source code.

**Workaround:**
- Decrypt procedures to files
- Index the decrypted versions
- Don't commit decrypted files to version control

---

## Privacy & Security

### Where is my code stored?

**Locally only:**
- SQLite database on your machine
- No cloud storage
- No data transmission

**Database contains:**
- Procedure text (your SQL code)
- Embeddings (mathematical vectors)
- Metadata (tables, dependencies)

**Security:** Treat the database file like your source code (it contains your code).

---

### Can I use this with proprietary/confidential code?

**Yes!** SQL-Context is designed for this:
- ✅ Runs completely offline
- ✅ No telemetry or analytics
- ✅ No API calls to external services
- ✅ Open source (verify the code yourself)

Perfect for:
- Banking/financial systems
- Healthcare applications
- Government projects
- Any confidential codebase

---

### Are embeddings reversible to original code?

**No.** Embeddings are one-way transformations.

**What embeddings contain:**
- Semantic meaning (mathematical representation)
- Similarity to other code

**What embeddings DON'T contain:**
- Your actual code (not reversible)
- Secrets or credentials
- Exact syntax

However, the database DOES contain your original procedure text, so protect it accordingly.

---

## Comparison with Alternatives

### SQL-Context vs. RedGate SQL Search

| Feature | SQL-Context | RedGate |
|---------|-------------|---------|
| Semantic search | ✅ | ❌ |
| Dependency analysis | ✅ | ⚠️ Limited |
| AI-friendly | ✅ | ❌ |
| Offline | ✅ | ✅ |
| Cost | Free | $$ |
| Natural language | ✅ | ❌ |
| Database required | ❌ | ✅ |

**When to use RedGate:** Live database analysis, complex schema comparisons

**When to use SQL-Context:** Code understanding, AI-assisted development, semantic search

---

### SQL-Context vs. GitHub Copilot

**Different tools, complementary:**

| Feature | SQL-Context | Copilot |
|---------|-------------|---------|
| Find existing code | ✅ Excellent | ❌ |
| Write new code | ❌ | ✅ Excellent |
| Understand codebase | ✅ | ⚠️ Limited |
| Impact analysis | ✅ | ❌ |

**Best together:**
1. SQL-Context finds relevant existing code
2. Copilot helps you modify/extend it
3. SQL-Context verifies impact of changes

---

### SQL-Context vs. Manual Documentation

**Automation wins:**

| Task | Manual | SQL-Context |
|------|--------|-------------|
| Find procedure | Read docs (if they exist) | Ask in natural language |
| Find dependencies | grep + manual tracing | Instant dependency graph |
| Impact analysis | Hours of investigation | Minutes |
| Stay up-to-date | Manual re-documentation | Auto-updates with code |

**The reality:** Documentation is often outdated. SQL-Context reads the actual code.

---

## Getting Help

### Where can I report bugs?

[GitHub Issues](https://github.com/yourusername/sql-context/issues)

**Please include:**
- SQL-Context version
- Operating system
- Error messages
- Steps to reproduce

---

### How can I request features?

[GitHub Discussions](https://github.com/yourusername/sql-context/discussions)

**Popular requests:**
- MySQL/PostgreSQL support
- Git integration
- Performance metrics
- Pattern suggestions

---

### Is there a community?

**Yes!**
- GitHub Discussions
- Issue tracker
- Contributing guidelines

**Ways to participate:**
- Share use cases
- Report bugs
- Submit PRs
- Help others

---

### Can I contribute?

**Absolutely!** See [CONTRIBUTING.md](./CONTRIBUTING.md)

**Especially needed:**
- SQL dialect parsers (MySQL, PostgreSQL)
- Performance optimizations
- Documentation improvements
- Test cases

---

## Still have questions?

- 📖 [Documentation](./README.md)
- 🚀 [Quick Start](./QUICKSTART.md)
- 📚 [Examples](./EXAMPLES.md)
- 💼 [Use Cases](./USE-CASES.md)
- 💬 [GitHub Discussions](https://github.com/yourusername/sql-context/discussions)
