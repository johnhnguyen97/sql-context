#!/usr/bin/env node
/**
 * Test Script for Unified SQLite Build
 *
 * Verifies that all extensions are properly compiled:
 * - FTS5 (Full-Text Search)
 * - JSON1 (JSON functions)
 * - RTREE (R-Tree indexing)
 * - sqlite-vec (Native vector search)
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const TEST_DB = path.join(__dirname, '..', 'test-native.db');

console.log('🧪 Testing Unified SQLite Build\n');

// Clean up previous test database
if (fs.existsSync(TEST_DB)) {
    fs.unlinkSync(TEST_DB);
}

let db;
let allTestsPassed = true;

try {
    db = new Database(TEST_DB);
    console.log('✅ Database opened successfully\n');

    // Test 1: Basic SQLite
    console.log('📋 Test 1: Basic SQLite');
    const version = db.prepare('SELECT sqlite_version() as version').get();
    console.log(`   SQLite Version: ${version.version}`);
    console.log('   ✅ PASSED\n');

    // Test 2: FTS5
    console.log('📋 Test 2: FTS5 (Full-Text Search)');
    try {
        db.exec(`
            CREATE VIRTUAL TABLE docs_fts USING fts5(content);
            INSERT INTO docs_fts VALUES ('Hello world from FTS5');
            INSERT INTO docs_fts VALUES ('Another document here');
        `);
        const ftsResult = db.prepare(`
            SELECT * FROM docs_fts WHERE docs_fts MATCH 'FTS5'
        `).all();

        if (ftsResult.length === 1) {
            console.log('   ✅ PASSED - FTS5 is working');
            console.log(`   Found ${ftsResult.length} matching document\n`);
        } else {
            throw new Error('FTS5 search returned unexpected results');
        }
    } catch (error) {
        console.log('   ❌ FAILED:', error.message, '\n');
        allTestsPassed = false;
    }

    // Test 3: JSON1
    console.log('📋 Test 3: JSON1 (JSON functions)');
    try {
        const jsonResult = db.prepare(`
            SELECT json_extract('{"name":"SQLite","version":3.50}', '$.name') as name
        `).get();

        if (jsonResult.name === 'SQLite') {
            console.log('   ✅ PASSED - JSON1 is working');
            console.log(`   Extracted: ${jsonResult.name}\n`);
        } else {
            throw new Error('JSON1 returned unexpected result');
        }
    } catch (error) {
        console.log('   ❌ FAILED:', error.message, '\n');
        allTestsPassed = false;
    }

    // Test 4: RTREE
    console.log('📋 Test 4: RTREE (Spatial indexing)');
    try {
        db.exec(`
            CREATE VIRTUAL TABLE rtree_test USING rtree(id, minX, maxX, minY, maxY);
            INSERT INTO rtree_test VALUES (1, 0.0, 10.0, 0.0, 10.0);
            INSERT INTO rtree_test VALUES (2, 5.0, 15.0, 5.0, 15.0);
        `);
        const rtreeResult = db.prepare(`
            SELECT * FROM rtree_test WHERE minX <= 5.0 AND maxX >= 5.0
        `).all();

        if (rtreeResult.length === 2) {
            console.log('   ✅ PASSED - RTREE is working');
            console.log(`   Found ${rtreeResult.length} overlapping rectangles\n`);
        } else {
            throw new Error('RTREE query returned unexpected results');
        }
    } catch (error) {
        console.log('   ❌ FAILED:', error.message, '\n');
        allTestsPassed = false;
    }

    // Test 5: sqlite-vec
    console.log('📋 Test 5: sqlite-vec (Native vector search)');
    try {
        // Check if vec0 virtual table module is available
        db.exec(`
            CREATE VIRTUAL TABLE vec_test USING vec0(
                embedding float[3]
            );
        `);

        // Insert some test vectors
        db.prepare(`
            INSERT INTO vec_test(rowid, embedding)
            VALUES (?, ?)
        `).run(1, '[1.0, 0.0, 0.0]');

        db.prepare(`
            INSERT INTO vec_test(rowid, embedding)
            VALUES (?, ?)
        `).run(2, '[0.0, 1.0, 0.0]');

        db.prepare(`
            INSERT INTO vec_test(rowid, embedding)
            VALUES (?, ?)
        `).run(3, '[0.8, 0.2, 0.0]');

        // Perform vector search (find vectors similar to [1.0, 0.0, 0.0])
        const vecResults = db.prepare(`
            SELECT rowid, distance
            FROM vec_test
            WHERE embedding MATCH ?
            ORDER BY distance
            LIMIT 2
        `).all('[1.0, 0.0, 0.0]');

        if (vecResults.length === 2 && vecResults[0].rowid === 1) {
            console.log('   ✅ PASSED - sqlite-vec is working');
            console.log(`   Found ${vecResults.length} nearest neighbors:`);
            vecResults.forEach(r => {
                console.log(`      rowid=${r.rowid}, distance=${r.distance.toFixed(4)}`);
            });
            console.log('');
        } else {
            throw new Error('sqlite-vec returned unexpected results');
        }
    } catch (error) {
        console.log('   ❌ FAILED:', error.message, '\n');
        allTestsPassed = false;
    }

    // Final summary
    console.log('═══════════════════════════════════════════════════');
    if (allTestsPassed) {
        console.log('✅ ALL TESTS PASSED!');
        console.log('\n🎉 Your unified SQLite build is working correctly!');
        console.log('\nEnabled extensions:');
        console.log('   ✓ FTS5 - Full-text search with BM25 ranking');
        console.log('   ✓ JSON1 - JSON manipulation functions');
        console.log('   ✓ RTREE - Spatial indexing');
        console.log('   ✓ sqlite-vec - Native vector search');
        console.log('\n📝 You can now use UnifiedVectorStorage in your application');
    } else {
        console.log('❌ SOME TESTS FAILED');
        console.log('\nPlease check the build process and ensure:');
        console.log('   1. SQLite amalgamation includes all extensions');
        console.log('   2. sqlite-vec.c is properly compiled');
        console.log('   3. SQLITE_EXTRA_INIT is defined correctly');
    }
    console.log('═══════════════════════════════════════════════════\n');

} catch (error) {
    console.error('\n❌ Critical error:', error.message);
    allTestsPassed = false;
} finally {
    if (db) {
        db.close();
    }

    // Clean up test database
    if (fs.existsSync(TEST_DB)) {
        fs.unlinkSync(TEST_DB);
    }
}

process.exit(allTestsPassed ? 0 : 1);
