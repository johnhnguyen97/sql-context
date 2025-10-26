// Embedding storage utilities for SQLite
// Lossless Float32Array ↔ BLOB conversion

import Database from 'better-sqlite3';
import { Chunk, Logger } from '../types/index.js';

/**
 * Utilities for storing and retrieving embeddings from SQLite
 * Embeddings are stored as BLOBs for efficiency
 */
export class EmbeddingStorage {
  private db: Database.Database;
  private logger: Logger;

  // Prepared statements for performance
  private stmtInsertChunk: Database.Statement;
  private stmtUpdateEmbedding: Database.Statement;
  private stmtGetEmbedding: Database.Statement;
  private stmtGetAllEmbeddings: Database.Statement;
  private stmtGetProcedureEmbeddings: Database.Statement;

  constructor(db: Database.Database, logger: Logger) {
    this.db = db;
    this.logger = logger;

    // Prepare statements
    this.stmtInsertChunk = this.db.prepare(`
      INSERT INTO chunks (
        procedure_name, file_path, chunk_type, chunk_index,
        content, start_line, end_line, embedding, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.stmtUpdateEmbedding = this.db.prepare(`
      UPDATE chunks SET embedding = ? WHERE id = ?
    `);

    this.stmtGetEmbedding = this.db.prepare(`
      SELECT id, embedding FROM chunks WHERE id = ?
    `);

    this.stmtGetAllEmbeddings = this.db.prepare(`
      SELECT id, embedding FROM chunks WHERE embedding IS NOT NULL
    `);

    this.stmtGetProcedureEmbeddings = this.db.prepare(`
      SELECT id, chunk_index, chunk_type, embedding
      FROM chunks
      WHERE procedure_name = ? AND embedding IS NOT NULL
      ORDER BY chunk_index
    `);
  }

  /**
   * Convert Float32Array to Buffer for BLOB storage
   * @param embedding - Float32Array embedding (384 dimensions)
   * @returns Buffer for SQLite BLOB
   */
  embeddingToBlob(embedding: Float32Array): Buffer {
    if (!embedding || embedding.length === 0) {
      throw new Error('Cannot convert empty embedding to BLOB');
    }

    // Direct buffer access - lossless conversion
    return Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);
  }

  /**
   * Convert BLOB Buffer back to Float32Array
   * @param blob - Buffer from SQLite BLOB
   * @returns Float32Array embedding
   */
  blobToEmbedding(blob: Buffer): Float32Array {
    if (!blob || blob.length === 0) {
      throw new Error('Cannot convert empty BLOB to embedding');
    }

    // CRITICAL: Divide by 4 because Float32Array elements are 4 bytes each
    const length = blob.length / 4;

    if (blob.length % 4 !== 0) {
      throw new Error(`Invalid BLOB length: ${blob.length} (not divisible by 4)`);
    }

    return new Float32Array(blob.buffer, blob.byteOffset, length);
  }

  /**
   * Store a chunk with its embedding
   * @param chunk - Chunk to store
   * @returns Inserted chunk ID
   */
  storeChunk(chunk: Chunk): number {
    try {
      const embeddingBlob = chunk.embedding ? this.embeddingToBlob(chunk.embedding) : null;
      const metadataJson = JSON.stringify(chunk.metadata);

      const result = this.stmtInsertChunk.run(
        chunk.procedureName,
        chunk.filePath || '',
        chunk.chunkType,
        chunk.chunkIndex,
        chunk.content,
        chunk.startLine,
        chunk.endLine,
        embeddingBlob,
        metadataJson
      );

      return result.lastInsertRowid as number;
    } catch (error) {
      this.logger.error('Failed to store chunk:', error);
      throw new Error(`Chunk storage failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Store multiple chunks in a transaction
   * @param chunks - Array of chunks to store
   * @returns Array of inserted chunk IDs
   */
  storeChunksBatch(chunks: Chunk[]): number[] {
    const insertMany = this.db.transaction((chunksToInsert: Chunk[]) => {
      const ids: number[] = [];
      for (const chunk of chunksToInsert) {
        const id = this.storeChunk(chunk);
        ids.push(id);
      }
      return ids;
    });

    try {
      return insertMany(chunks);
    } catch (error) {
      this.logger.error('Failed to store chunks batch:', error);
      throw new Error(`Batch storage failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Update embedding for an existing chunk
   * @param chunkId - Chunk ID
   * @param embedding - New embedding
   */
  updateEmbedding(chunkId: number, embedding: Float32Array): void {
    try {
      const blob = this.embeddingToBlob(embedding);
      this.stmtUpdateEmbedding.run(blob, chunkId);
    } catch (error) {
      this.logger.error(`Failed to update embedding for chunk ${chunkId}:`, error);
      throw new Error(`Embedding update failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get embedding for a specific chunk
   * @param chunkId - Chunk ID
   * @returns Float32Array embedding or null if not found
   */
  getEmbedding(chunkId: number): Float32Array | null {
    try {
      const row = this.stmtGetEmbedding.get(chunkId) as { id: number; embedding: Buffer | null } | undefined;

      if (!row || !row.embedding) {
        return null;
      }

      return this.blobToEmbedding(row.embedding);
    } catch (error) {
      this.logger.error(`Failed to get embedding for chunk ${chunkId}:`, error);
      return null;
    }
  }

  /**
   * Get all embeddings as a Map for efficient lookup
   * Used by vector search to load embeddings into memory
   * @returns Map of chunkId -> embedding
   */
  getAllEmbeddings(): Map<number, Float32Array> {
    const embeddings = new Map<number, Float32Array>();

    try {
      const rows = this.stmtGetAllEmbeddings.all() as Array<{ id: number; embedding: Buffer }>;

      for (const row of rows) {
        try {
          const embedding = this.blobToEmbedding(row.embedding);
          embeddings.set(row.id, embedding);
        } catch (error) {
          this.logger.warn(`Skipping invalid embedding for chunk ${row.id}:`, error);
        }
      }

      this.logger.debug(`Loaded ${embeddings.size} embeddings into memory`);
      return embeddings;
    } catch (error) {
      this.logger.error('Failed to load all embeddings:', error);
      throw new Error(`Failed to load embeddings: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get embeddings for a specific procedure
   * @param procedureName - Name of the procedure
   * @returns Array of embeddings with their chunk info
   */
  getProcedureEmbeddings(procedureName: string): Array<{
    id: number;
    chunkIndex: number;
    chunkType: string;
    embedding: Float32Array;
  }> {
    try {
      const rows = this.stmtGetProcedureEmbeddings.all(procedureName) as Array<{
        id: number;
        chunk_index: number;
        chunk_type: string;
        embedding: Buffer;
      }>;

      return rows.map(row => ({
        id: row.id,
        chunkIndex: row.chunk_index,
        chunkType: row.chunk_type,
        embedding: this.blobToEmbedding(row.embedding)
      }));
    } catch (error) {
      this.logger.error(`Failed to get embeddings for procedure ${procedureName}:`, error);
      return [];
    }
  }

  /**
   * Delete all chunks for a procedure (cascade delete)
   * @param procedureName - Name of the procedure
   * @returns Number of chunks deleted
   */
  deleteChunks(procedureName: string): number {
    try {
      const stmt = this.db.prepare('DELETE FROM chunks WHERE procedure_name = ?');
      const result = stmt.run(procedureName);
      return result.changes;
    } catch (error) {
      this.logger.error(`Failed to delete chunks for ${procedureName}:`, error);
      throw new Error(`Chunk deletion failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get count of chunks with embeddings
   * @returns Number of chunks with embeddings
   */
  getEmbeddingCount(): number {
    try {
      const row = this.db.prepare('SELECT COUNT(*) as count FROM chunks WHERE embedding IS NOT NULL').get() as { count: number };
      return row.count;
    } catch (error) {
      this.logger.error('Failed to get embedding count:', error);
      return 0;
    }
  }

  /**
   * Verify embedding integrity
   * @param expectedDimensions - Expected embedding dimensions (default 384)
   * @returns Object with verification results
   */
  verifyEmbeddings(expectedDimensions: number = 384): {
    total: number;
    valid: number;
    invalid: number;
    invalidIds: number[];
  } {
    const result = {
      total: 0,
      valid: 0,
      invalid: 0,
      invalidIds: [] as number[]
    };

    try {
      const rows = this.stmtGetAllEmbeddings.all() as Array<{ id: number; embedding: Buffer }>;
      result.total = rows.length;

      for (const row of rows) {
        try {
          const embedding = this.blobToEmbedding(row.embedding);

          if (embedding.length === expectedDimensions) {
            result.valid++;
          } else {
            result.invalid++;
            result.invalidIds.push(row.id);
            this.logger.warn(`Invalid embedding dimensions for chunk ${row.id}: ${embedding.length}`);
          }
        } catch (error) {
          result.invalid++;
          result.invalidIds.push(row.id);
          this.logger.warn(`Failed to verify embedding for chunk ${row.id}:`, error);
        }
      }

      this.logger.info(`Embedding verification: ${result.valid}/${result.total} valid`);
      return result;
    } catch (error) {
      this.logger.error('Failed to verify embeddings:', error);
      return result;
    }
  }

  /**
   * Get storage statistics
   * @returns Statistics about embedding storage
   */
  getStorageStats(): {
    totalChunks: number;
    chunksWithEmbeddings: number;
    averageEmbeddingSize: number;
    totalEmbeddingSize: number;
  } {
    try {
      const totalChunks = this.db.prepare('SELECT COUNT(*) as count FROM chunks').get() as { count: number };

      const embeddingStats = this.db.prepare(`
        SELECT
          COUNT(*) as count,
          AVG(LENGTH(embedding)) as avg_size,
          SUM(LENGTH(embedding)) as total_size
        FROM chunks
        WHERE embedding IS NOT NULL
      `).get() as {
        count: number;
        avg_size: number | null;
        total_size: number | null;
      };

      return {
        totalChunks: totalChunks.count,
        chunksWithEmbeddings: embeddingStats.count,
        averageEmbeddingSize: embeddingStats.avg_size || 0,
        totalEmbeddingSize: embeddingStats.total_size || 0
      };
    } catch (error) {
      this.logger.error('Failed to get storage stats:', error);
      return {
        totalChunks: 0,
        chunksWithEmbeddings: 0,
        averageEmbeddingSize: 0,
        totalEmbeddingSize: 0
      };
    }
  }
}
