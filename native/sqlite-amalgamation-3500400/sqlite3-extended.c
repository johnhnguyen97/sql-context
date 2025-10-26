/*
** SQLite Extended Amalgamation
**
** This file combines:
** 1. SQLite Core (sqlite3.c) with FTS5, JSON1, RTREE enabled
** 2. sqlite-vec extension for native vector search
**
** Build with better-sqlite3 using:
**   npm install better-sqlite3 --build-from-source --sqlite3="./native/sqlite-amalgamation-3500400"
*/

/* Enable SQLite extensions */
#define SQLITE_ENABLE_FTS5 1
#define SQLITE_ENABLE_JSON1 1
#define SQLITE_ENABLE_RTREE 1
#define SQLITE_ENABLE_COLUMN_METADATA 1

/* Include the main SQLite amalgamation */
#include "sqlite3.c"

/* Include sqlite-vec extension */
#include "../sqlite-vec-main/sqlite-vec.c"

/* Auto-register sqlite-vec extension on database open */
#ifdef SQLITE_EXTRA_INIT
#undef SQLITE_EXTRA_INIT
#endif
#define SQLITE_EXTRA_INIT(db) sqlite3_vec_init(db, 0, 0)
