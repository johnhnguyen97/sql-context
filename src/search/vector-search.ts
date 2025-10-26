// Vector similarity search using cosine similarity
// Loads embeddings into memory for fast search

import Database from 'better-sqlite3';
import { Chunk, Logger, VectorSearchResult } from '../types/index.js';
import { EmbeddingStorage } from '../embeddings/storage.js';
import { cosineSimilarity } from '../embeddings/generator.js';

/**
 * Vector search configuration
 */
export interface VectorSearchConfig {
  topK: number;
  minSimilarity: number;
  useCache: boolean;
}

const DEFAULT_CONFIG: VectorSearchConfig = {
  topK: 20,
  minSimilarity: 0.0,
  useCache: true
};

/**
 * Vector-based semantic search using cosine similarity
 * Embeddings are loaded into memory for fast comparison
 */
export class VectorSearch {
  private db: Database.Database;
  private logger: Logger;
  private embeddingStorage: EmbeddingStorage;
  private config: VectorSearchConfig;

  // In-memory embedding cache for fast search
  private embeddingCache: Map<number, Float32Array> | null = null;
  private cacheTimestamp: number = 0;
  private cacheTTL: number = 5 * 60 * 1000; // 5 minutes

  constructor(
    db: Database.Database,
    logger: Logger,
    config: Partial<VectorSearchConfig> = {}
  ) {
    this.db = db;
    this.logger = logger;
    this.embeddingStorage = new EmbeddingStorage(db, logger);
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Search for similar chunks using vector similarity
   * @param queryEmbedding - Embedding vector for the search query
   * @param topK - Number of results to return (default from config)
   * @returns Array of search results sorted by similarity
   */
  async search(
    queryEmbedding: Float32Array,
    topK?: number
  ): Promise<VectorSearchResult[]> {
    const k = topK || this.config.topK;
    const startTime = Date.now();

    try {
      // Load or refresh embedding cache
      const embeddings = await this.getEmbeddingCache();

      if (embeddings.size === 0) {
        this.logger.warn('No embeddings found in database');
        return [];
      }

      this.logger.debug(`Computing similarity for ${embeddings.size} embeddings`);

      // Compute similarity scores for all embeddings
      const scores: Array<{ chunkId: number; similarity: number }> = [];

      for (const [chunkId, embedding] of embeddings.entries()) {
        try {
          const similarity = cosineSimilarity(queryEmbedding, embedding);

          // Filter by minimum similarity threshold
          if (similarity >= this.config.minSimilarity) {
            scores.push({ chunkId, similarity });
          }
        } catch (error) {
          this.logger.warn(`Failed to compute similarity for chunk ${chunkId}:`, error);
        }
      }

      // Sort by similarity (descending) and take top K
      scores.sort((a, b) => b.similarity - a.similarity);
      const topScores = scores.slice(0, k);

      // Fetch chunk details for top results
      const results = await this.fetchChunkDetails(topScores);

      const elapsed = Date.now() - startTime;
      this.logger.debug(`Vector search completed in ${elapsed}ms, found ${results.length} results`);

      return results;
    } catch (error) {
      this.logger.error('Vector search failed:', error);
      throw new Error(`Vector search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Search within a specific procedure
   * @param queryEmbedding - Embedding vector for the search query
   * @param procedureName - Name of the procedure to search within
   * @param topK - Number of results to return
   * @returns Array of search results
   */
  async searchProcedure(
    queryEmbedding: Float32Array,
    procedureName: string,
    topK?: number
  ): Promise<VectorSearchResult[]> {
    const k = topK || this.config.topK;

    try {
      // Get embeddings for specific procedure
      const procedureEmbeddings = this.embeddingStorage.getProcedureEmbeddings(procedureName);

      if (procedureEmbeddings.length === 0) {
        this.logger.warn(`No embeddings found for procedure ${procedureName}`);
        return [];
      }

      // Compute similarity scores
      const scores: Array<{ chunkId: number; similarity: number }> = [];

      for (const embInfo of procedureEmbeddings) {
        try {
          const similarity = cosineSimilarity(queryEmbedding, embInfo.embedding);

          if (similarity >= this.config.minSimilarity) {
            scores.push({ chunkId: embInfo.id, similarity });
          }
        } catch (error) {
          this.logger.warn(`Failed to compute similarity for chunk ${embInfo.id}:`, error);
        }
      }

      // Sort and limit
      scores.sort((a, b) => b.similarity - a.similarity);
      const topScores = scores.slice(0, k);

      // Fetch chunk details
      const results = await this.fetchChunkDetails(topScores);

      this.logger.debug(`Found ${results.length} results in procedure ${procedureName}`);
      return results;
    } catch (error) {
      this.logger.error(`Search in procedure ${procedureName} failed:`, error);
      throw new Error(`Procedure search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Find similar chunks to a given chunk
   * @param chunkId - ID of the reference chunk
   * @param topK - Number of similar chunks to return
   * @returns Array of similar chunks
   */
  async findSimilar(chunkId: number, topK?: number): Promise<VectorSearchResult[]> {
    const k = topK || this.config.topK;

    try {
      // Get embedding for reference chunk
      const queryEmbedding = this.embeddingStorage.getEmbedding(chunkId);

      if (!queryEmbedding) {
        throw new Error(`No embedding found for chunk ${chunkId}`);
      }

      // Search for similar chunks
      const results = await this.search(queryEmbedding, k + 1); // +1 to account for self

      // Filter out the reference chunk itself
      return results.filter(r => r.chunkId !== chunkId).slice(0, k);
    } catch (error) {
      this.logger.error(`Find similar failed for chunk ${chunkId}:`, error);
      throw new Error(`Find similar failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get or refresh the embedding cache
   * @returns Map of chunk ID to embedding
   */
  private async getEmbeddingCache(): Promise<Map<number, Float32Array>> {
    const now = Date.now();

    // Check if cache is valid
    if (
      this.config.useCache &&
      this.embeddingCache !== null &&
      now - this.cacheTimestamp < this.cacheTTL
    ) {
      this.logger.debug('Using cached embeddings');
      return this.embeddingCache;
    }

    // Refresh cache
    this.logger.debug('Refreshing embedding cache');
    const startTime = Date.now();

    this.embeddingCache = this.embeddingStorage.getAllEmbeddings();
    this.cacheTimestamp = now;

    const elapsed = Date.now() - startTime;
    this.logger.debug(`Loaded ${this.embeddingCache.size} embeddings in ${elapsed}ms`);

    return this.embeddingCache;
  }

  /**
   * Fetch full chunk details for search results
   * @param scores - Array of chunk IDs with similarity scores
   * @returns Array of VectorSearchResult with full chunk data
   */
  private async fetchChunkDetails(
    scores: Array<{ chunkId: number; similarity: number }>
  ): Promise<VectorSearchResult[]> {
    if (scores.length === 0) {
      return [];
    }

    try {
      const chunkIds = scores.map(s => s.chunkId);
      const placeholders = chunkIds.map(() => '?').join(',');

      const stmt = this.db.prepare(`
        SELECT
          id,
          procedure_name,
          file_path,
          chunk_type,
          chunk_index,
          content,
          start_line,
          end_line,
          metadata_json
        FROM chunks
        WHERE id IN (${placeholders})
      `);

      const rows = stmt.all(...chunkIds) as Array<{
        id: number;
        procedure_name: string;
        file_path: string;
        chunk_type: string;
        chunk_index: number;
        content: string;
        start_line: number;
        end_line: number;
        metadata_json: string;
      }>;

      // Create map for fast lookup
      const chunkMap = new Map(rows.map(row => [row.id, row]));

      // Build results in original score order
      const results: VectorSearchResult[] = [];

      for (const { chunkId, similarity } of scores) {
        const row = chunkMap.get(chunkId);

        if (!row) {
          this.logger.warn(`Chunk ${chunkId} not found in database`);
          continue;
        }

        const chunk: Chunk = {
          id: row.id,
          procedureName: row.procedure_name,
          filePath: row.file_path,
          chunkType: row.chunk_type as any,
          chunkIndex: row.chunk_index,
          content: row.content,
          startLine: row.start_line,
          endLine: row.end_line,
          metadata: JSON.parse(row.metadata_json || '{}')
        };

        results.push({
          chunkId,
          distance: 1 - similarity, // Convert similarity to distance
          chunk
        });
      }

      return results;
    } catch (error) {
      this.logger.error('Failed to fetch chunk details:', error);
      throw new Error(`Failed to fetch chunk details: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Invalidate the embedding cache
   * Call this after indexing new chunks
   */
  invalidateCache(): void {
    this.logger.debug('Invalidating embedding cache');
    this.embeddingCache = null;
    this.cacheTimestamp = 0;
  }

  /**
   * Preload embeddings into cache
   * Useful for warming up the cache before searches
   */
  async preloadCache(): Promise<void> {
    this.logger.info('Preloading embedding cache');
    await this.getEmbeddingCache();
  }

  /**
   * Get cache statistics
   * @returns Cache stats
   */
  getCacheStats(): {
    isCached: boolean;
    size: number;
    age: number;
    ttl: number;
  } {
    return {
      isCached: this.embeddingCache !== null,
      size: this.embeddingCache?.size || 0,
      age: this.embeddingCache ? Date.now() - this.cacheTimestamp : 0,
      ttl: this.cacheTTL
    };
  }

  /**
   * Update configuration
   * @param config - New configuration
   */
  updateConfig(config: Partial<VectorSearchConfig>): void {
    this.config = { ...this.config, ...config };
    this.logger.debug('Vector search config updated:', this.config);
  }

  /**
   * Get current configuration
   * @returns Current configuration
   */
  getConfig(): VectorSearchConfig {
    return { ...this.config };
  }
}
