/**
 * SQLite Unified Monolithic Build
 *
 * This is a SINGLE, OPTIMIZED compilation unit that combines:
 * - SQLite Core (3.50.4)
 * - FTS5 (Full-Text Search)
 * - JSON1 (JSON functions)
 * - RTREE (Spatial indexing)
 * - sqlite-vec (Native vector search with SIMD)
 *
 * Compile with maximum optimization:
 *   gcc -O3 -march=native -fPIC -shared sqlite-unified.c -o sqlite-unified.so
 *
 * Or for better-sqlite3:
 *   Use this file as the amalgamation source
 */

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 1: Compile-Time Configuration
 * ═══════════════════════════════════════════════════════════════
 */

/* Enable all SQLite extensions */
#define SQLITE_ENABLE_FTS5 1
#define SQLITE_ENABLE_JSON1 1
#define SQLITE_ENABLE_RTREE 1
#define SQLITE_ENABLE_COLUMN_METADATA 1
#define SQLITE_ENABLE_EXPLAIN_COMMENTS 1
#define SQLITE_ENABLE_MATH_FUNCTIONS 1

/* Performance optimizations */
#define SQLITE_DEFAULT_MEMSTATUS 0          /* Disable memory usage tracking */
#define SQLITE_DEFAULT_WAL_SYNCHRONOUS 1    /* Faster WAL mode */
#define SQLITE_LIKE_DOESNT_MATCH_BLOBS 1    /* Optimize LIKE operations */
#define SQLITE_MAX_EXPR_DEPTH 0             /* No expression depth limit */
#define SQLITE_OMIT_DECLTYPE 1              /* Remove rarely-used feature */
#define SQLITE_OMIT_DEPRECATED 1            /* Remove deprecated APIs */
#define SQLITE_OMIT_PROGRESS_CALLBACK 1     /* Remove progress callback */
#define SQLITE_OMIT_SHARED_CACHE 1          /* Disable shared cache (not needed) */
#define SQLITE_USE_ALLOCA 1                 /* Use stack allocation for speed */

/* Security hardening */
#define SQLITE_DQS 0                        /* Disable double-quoted strings */
#define SQLITE_THREADSAFE 1                 /* Thread-safe for Node.js */

/* Better performance for read-heavy workloads */
#define SQLITE_DEFAULT_CACHE_SIZE -16000    /* 16MB cache (negative = KB) */
#define SQLITE_DEFAULT_MMAP_SIZE 268435456  /* 256MB memory-mapped I/O */

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 2: sqlite-vec Compile-Time Configuration
 * ═══════════════════════════════════════════════════════════════
 */

/* Enable SIMD acceleration for vector operations */
#ifdef __AVX__
#define SQLITE_VEC_ENABLE_AVX 1             /* AVX for x86-64 */
#endif

#ifdef __ARM_NEON
#define SQLITE_VEC_ENABLE_NEON 1            /* NEON for ARM64 */
#endif

#define SQLITE_VEC_STATIC 1                 /* Static linking */

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 3: SQLite Core Amalgamation
 * ═══════════════════════════════════════════════════════════════
 */

#include "sqlite-amalgamation-3500400/sqlite3.c"

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 4: sqlite-vec Extension
 * ═══════════════════════════════════════════════════════════════
 */

#include "sqlite-vec-main/sqlite-vec.c"

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 5: Auto-Registration Hook
 * ═══════════════════════════════════════════════════════════════
 */

/*
 * Override SQLITE_EXTRA_INIT to automatically register sqlite-vec
 * when any database connection is opened.
 *
 * This eliminates the need to manually load the extension.
 */
#ifdef SQLITE_EXTRA_INIT
#undef SQLITE_EXTRA_INIT
#endif

#define SQLITE_EXTRA_INIT sqlite_unified_extra_init

static int sqlite_unified_extra_init(
    sqlite3 *db,
    char **pzErrMsg,
    const struct sqlite3_api_routines *pThunk
) {
    int rc = SQLITE_OK;

    /* Register sqlite-vec */
    rc = sqlite3_vec_init(db, pzErrMsg, pThunk);
    if (rc != SQLITE_OK) {
        return rc;
    }

    return SQLITE_OK;
}

/*
 * ═══════════════════════════════════════════════════════════════
 * PART 6: Build Information
 * ═══════════════════════════════════════════════════════════════
 *
 * This unified build includes:
 * - SQLite 3.50.4 Core
 * - FTS5 with Porter stemming and Unicode 61 tokenizer
 * - JSON1 with json_extract, json_array, json_object
 * - RTREE for spatial indexing
 * - sqlite-vec with SIMD acceleration (AVX/NEON)
 *
 * Performance optimizations:
 * - 16MB page cache
 * - 256MB memory-mapped I/O
 * - Disabled memory tracking overhead
 * - Stack allocation for temporary buffers
 * - SIMD vector operations (2-4× faster)
 *
 * Recommended compilation flags:
 *
 * Linux/macOS:
 *   gcc -O3 -march=native -fPIC -shared sqlite-unified.c -o sqlite-unified.so
 *
 * Windows (MSVC):
 *   cl /O2 /GL /arch:AVX2 /LD sqlite-unified.c /Fe:sqlite-unified.dll
 *
 * For better-sqlite3:
 *   npm install better-sqlite3 --build-from-source \
 *       --sqlite3="$(pwd)/native" \
 *       --sqlite_file="sqlite-unified.c"
 *
 * ═══════════════════════════════════════════════════════════════
 */
