// Database schema setup for SQLite with vector support

import Database from 'better-sqlite3';
import { Logger } from '../types/index.js';

export class DatabaseSchema {
  private db: Database.Database;
  private logger: Logger;

  constructor(db: Database.Database, logger: Logger) {
    this.db = db;
    this.logger = logger;
  }

  /**
   * Initialize all database tables and indexes
   */
  initializeSchema(): void {
    this.logger.info('Initializing database schema...');

    // Enable WAL mode for better concurrency
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('cache_size = -64000'); // 64MB cache

    // Create chunks table for storing code chunks
    this.createChunksTable();

    // Create full-text search table (BM25)
    this.createFTSTable();

    // Create dependencies table
    this.createDependenciesTable();

    // Create metadata table
    this.createMetadataTable();

    // Create procedures table for tracking indexed files
    this.createProceduresTable();

    // Create indexes
    this.createIndexes();

    this.logger.info('Database schema initialized successfully');
  }

  private createChunksTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        procedure_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        chunk_type TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        embedding BLOB,
        metadata_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(procedure_name, chunk_index)
      );
    `);
    this.logger.debug('Created chunks table');
  }

  private createFTSTable(): void {
    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
        procedure_name,
        content,
        metadata_json,
        content='chunks',
        content_rowid='id'
      );
    `);

    // Create triggers to keep FTS in sync
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
        INSERT INTO chunks_fts(rowid, procedure_name, content, metadata_json)
        VALUES (new.id, new.procedure_name, new.content, new.metadata_json);
      END;
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
        INSERT INTO chunks_fts(chunks_fts, rowid, procedure_name, content, metadata_json)
        VALUES('delete', old.id, old.procedure_name, old.content, old.metadata_json);
      END;
    `);

    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
        INSERT INTO chunks_fts(chunks_fts, rowid, procedure_name, content, metadata_json)
        VALUES('delete', old.id, old.procedure_name, old.content, old.metadata_json);
        INSERT INTO chunks_fts(rowid, procedure_name, content, metadata_json)
        VALUES (new.id, new.procedure_name, new.content, new.metadata_json);
      END;
    `);

    this.logger.debug('Created FTS5 table with triggers');
  }

  private createDependenciesTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dependencies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_proc TEXT NOT NULL,
        target_object TEXT NOT NULL,
        object_type TEXT NOT NULL,
        reference_type TEXT NOT NULL,
        line_number INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(source_proc, target_object, reference_type)
      );
    `);
    this.logger.debug('Created dependencies table');
  }

  private createMetadataTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    this.logger.debug('Created metadata table');
  }

  private createProceduresTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS procedures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        file_path TEXT NOT NULL,
        file_hash TEXT NOT NULL,
        full_text TEXT NOT NULL,
        parameters_json TEXT,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        indexed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        modified_at DATETIME
      );
    `);
    this.logger.debug('Created procedures table');
  }

  private createIndexes(): void {
    // Index for chunk lookups
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_chunks_procedure
      ON chunks(procedure_name);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_chunks_type
      ON chunks(chunk_type);
    `);

    // Index for dependency lookups
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_dependencies_source
      ON dependencies(source_proc);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_dependencies_target
      ON dependencies(target_object);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_dependencies_type
      ON dependencies(object_type, reference_type);
    `);

    // Index for procedure lookups
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_procedures_name
      ON procedures(name);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_procedures_file
      ON procedures(file_path);
    `);

    this.logger.debug('Created indexes');
  }

  /**
   * Drop all tables (for testing/reset)
   */
  dropAllTables(): void {
    this.logger.warn('Dropping all tables...');

    this.db.exec(`DROP TABLE IF EXISTS chunks_fts;`);
    this.db.exec(`DROP TABLE IF EXISTS chunks;`);
    this.db.exec(`DROP TABLE IF EXISTS dependencies;`);
    this.db.exec(`DROP TABLE IF EXISTS procedures;`);
    this.db.exec(`DROP TABLE IF EXISTS metadata;`);

    this.logger.info('All tables dropped');
  }

  /**
   * Get database statistics
   */
  getStats(): {
    chunks: number;
    procedures: number;
    dependencies: number;
    dbSize: number;
  } {
    const chunks = this.db.prepare('SELECT COUNT(*) as count FROM chunks').get() as { count: number };
    const procedures = this.db.prepare('SELECT COUNT(*) as count FROM procedures').get() as { count: number };
    const dependencies = this.db.prepare('SELECT COUNT(*) as count FROM dependencies').get() as { count: number };

    // Get database file size
    const pageCount = this.db.pragma('page_count', { simple: true }) as number;
    const pageSize = this.db.pragma('page_size', { simple: true }) as number;
    const dbSize = pageCount * pageSize;

    return {
      chunks: chunks.count,
      procedures: procedures.count,
      dependencies: dependencies.count,
      dbSize
    };
  }

  /**
   * Vacuum database to reclaim space
   */
  vacuum(): void {
    this.logger.info('Vacuuming database...');
    this.db.exec('VACUUM;');
    this.logger.info('Vacuum completed');
  }

  /**
   * Analyze database for query optimization
   */
  analyze(): void {
    this.logger.info('Analyzing database...');
    this.db.exec('ANALYZE;');
    this.logger.info('Analysis completed');
  }
}
