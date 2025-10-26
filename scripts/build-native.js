#!/usr/bin/env node
/**
 * Build Script for Unified SQLite with sqlite-vec
 *
 * This script builds better-sqlite3 with a custom SQLite amalgamation that includes:
 * - FTS5 (Full-Text Search)
 * - JSON1 (JSON functions)
 * - RTREE (R-Tree indexing)
 * - sqlite-vec (Native vector search)
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT_DIR = path.join(__dirname, '..');
const SQLITE_DIR = path.join(ROOT_DIR, 'native', 'sqlite-amalgamation-3500400');
const SQLITE_VEC_DIR = path.join(ROOT_DIR, 'native', 'sqlite-vec-main');

console.log('🔧 Building better-sqlite3 with unified SQLite...\n');

// Verify directories exist
if (!fs.existsSync(SQLITE_DIR)) {
    console.error('❌ SQLite amalgamation not found!');
    console.error('   Expected at:', SQLITE_DIR);
    console.error('\n   Run the following commands:');
    console.error('   1. mkdir -p native/sqlite-amalgamation');
    console.error('   2. Download from https://www.sqlite.org/download.html');
    process.exit(1);
}

if (!fs.existsSync(SQLITE_VEC_DIR)) {
    console.error('❌ sqlite-vec not found!');
    console.error('   Expected at:', SQLITE_VEC_DIR);
    console.error('\n   Run: curl -L -o native/sqlite-vec.zip https://github.com/asg017/sqlite-vec/archive/refs/heads/main.zip');
    console.error('        tar -xf native/sqlite-vec.zip -C native/');
    process.exit(1);
}

// Verify the extended wrapper exists
const EXTENDED_WRAPPER = path.join(SQLITE_DIR, 'sqlite3-extended.c');
if (!fs.existsSync(EXTENDED_WRAPPER)) {
    console.error('❌ sqlite3-extended.c wrapper not found!');
    console.error('   Expected at:', EXTENDED_WRAPPER);
    console.error('\n   This file should include both sqlite3.c and sqlite-vec.c');
    process.exit(1);
}

console.log('✅ All source files verified\n');
console.log('📦 Building better-sqlite3 with custom SQLite...');
console.log('   SQLite: 3.50.4');
console.log('   Extensions: FTS5, JSON1, RTREE, sqlite-vec');
console.log('   Source:', SQLITE_DIR);
console.log('');

try {
    // Build better-sqlite3 with custom SQLite
    const buildCommand = `npm install better-sqlite3@11.8.1 --build-from-source --sqlite3="${SQLITE_DIR}"`;

    console.log('🚀 Running:', buildCommand);
    console.log('');

    execSync(buildCommand, {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        env: {
            ...process.env,
            npm_config_build_from_source: 'true',
            npm_config_sqlite3: SQLITE_DIR
        }
    });

    console.log('\n✅ Build completed successfully!');
    console.log('\n📝 Next steps:');
    console.log('   1. Run: node scripts/test-native.js');
    console.log('   2. Verify FTS5, JSON1, RTREE, and sqlite-vec are working');
    console.log('   3. Update src/storage/UnifiedVectorStorage.ts to use the new build');

} catch (error) {
    console.error('\n❌ Build failed!');
    console.error(error.message);
    process.exit(1);
}
