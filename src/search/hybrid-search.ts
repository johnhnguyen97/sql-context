// Hybrid search combining vector similarity and BM25 keyword matching
// Score: 0.7×vector + 0.3×BM25 (configurable)

import Database from 'better-sqlite3';
import { Logger, HybridSearchResult, SearchResult, MatchedChunk, Chunk } from '../types/index.js';
import { VectorSearch } from './vector-search.js';
import { BM25Search } from './bm25-search.js';
import { EmbeddingGenerator } from '../embeddings/generator.js';

/**
 * Hybrid search configuration
 */
export interface HybridSearchConfig {
  alpha: number;           // Weight for vector search (0-1), BM25 gets (1-alpha)
  topK: number;            // Total results to return
  vectorTopK: number;      // Results from vector search
  bm25TopK: number;        // Results from BM25 search
  chunksPerProcedure: number; // Max chunks per procedure in results
  includeMetadata: boolean;   // Always include metadata chunk
  minScore: number;        // Minimum hybrid score threshold
}

const DEFAULT_CONFIG: HybridSearchConfig = {
  alpha: 0.7,              // 70% vector, 30% BM25 (as per requirements)
  topK: 10,
  vectorTopK: 40,          // Retrieve 2x for better merging
  bm25TopK: 40,
  chunksPerProcedure: 5,   // Top 5 chunks as per CLAUDE.md
  includeMetadata: true,
  minScore: 0.0
};

/**
 * Internal result with normalized scores
 */
interface ScoredChunk {
  chunkId: number;
  procedureName: string;
  chunk: Chunk;
  vectorScore: number;
  bm25Score: number;
  hybridScore: number;
  source: 'vector' | 'bm25' | 'both';
}

/**
 * Hybrid search engine combining semantic and keyword search
 * Implements mem0ai-inspired "90% lower token usage" through selective retrieval
 */
export class HybridSearch {
  private logger: Logger;
  private vectorSearch: VectorSearch;
  private bm25Search: BM25Search;
  private embeddingGenerator: EmbeddingGenerator;
  private config: HybridSearchConfig;

  constructor(
    db: Database.Database,
    logger: Logger,
    embeddingGenerator: EmbeddingGenerator,
    config: Partial<HybridSearchConfig> = {}
  ) {
    this.logger = logger;
    this.embeddingGenerator = embeddingGenerator;
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Initialize search engines
    this.vectorSearch = new VectorSearch(db, logger, {
      topK: this.config.vectorTopK
    });

    this.bm25Search = new BM25Search(db, logger, {
      topK: this.config.bm25TopK
    });
  }

  /**
   * Execute hybrid search combining vector and BM25 results
   * @param query - Natural language search query
   * @param options - Optional search parameters
   * @returns Array of search results grouped by procedure
   */
  async search(
    query: string,
    options: {
      topK?: number;
      alpha?: number;
      includeMetadata?: boolean;
      procedureFilter?: string;
    } = {}
  ): Promise<SearchResult[]> {
    const startTime = Date.now();

    try {
      this.logger.info(`Hybrid search: "${query}"`);

      // Override config with options
      const searchConfig = {
        alpha: options.alpha ?? this.config.alpha,
        topK: options.topK ?? this.config.topK,
        includeMetadata: options.includeMetadata ?? this.config.includeMetadata
      };

      // Generate query embedding for vector search
      const queryEmbedding = await this.embeddingGenerator.generate(query);

      // Execute both searches in parallel
      const [vectorResults, bm25Results] = await Promise.all([
        this.vectorSearch.search(queryEmbedding, this.config.vectorTopK),
        Promise.resolve(this.bm25Search.search(query, this.config.bm25TopK))
      ]);

      this.logger.debug(`Vector: ${vectorResults.length} results, BM25: ${bm25Results.length} results`);

      // Merge and score results
      const scoredChunks = this.mergeResults(
        vectorResults,
        bm25Results,
        searchConfig.alpha
      );

      // Group by procedure and select top chunks
      const groupedResults = this.groupByProcedure(
        scoredChunks,
        searchConfig.includeMetadata
      );

      // Apply procedure filter if specified
      let filteredResults = groupedResults;
      if (options.procedureFilter) {
        filteredResults = groupedResults.filter(r =>
          r.procedure.toLowerCase().includes(options.procedureFilter!.toLowerCase())
        );
      }

      // Sort by relevance and limit
      const finalResults = filteredResults
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, searchConfig.topK);

      const elapsed = Date.now() - startTime;
      this.logger.info(`Hybrid search completed in ${elapsed}ms, found ${finalResults.length} procedures`);

      return finalResults;
    } catch (error) {
      this.logger.error('Hybrid search failed:', error);
      throw new Error(`Hybrid search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Merge vector and BM25 results with weighted scoring
   * @param vectorResults - Results from vector search
   * @param bm25Results - Results from BM25 search
   * @param alpha - Weight for vector search
   * @returns Array of scored chunks
   */
  private mergeResults(
    vectorResults: Array<{ chunkId: number; distance: number; chunk: Chunk }>,
    bm25Results: Array<{ chunkId: number; score: number; chunk: Chunk }>,
    alpha: number
  ): ScoredChunk[] {
    // Normalize vector scores (distance -> similarity, then normalize)
    const vectorScores = this.normalizeVectorScores(vectorResults);

    // Normalize BM25 scores (already in score format)
    const bm25Scores = this.normalizeBM25Scores(bm25Results);

    // Create maps for fast lookup
    const vectorMap = new Map(vectorScores.map(v => [v.chunkId, v]));
    const bm25Map = new Map(bm25Scores.map(b => [b.chunkId, b]));

    // Get all unique chunk IDs
    const allChunkIds = new Set([
      ...vectorScores.map(v => v.chunkId),
      ...bm25Scores.map(b => b.chunkId)
    ]);

    // Compute hybrid scores
    const scoredChunks: ScoredChunk[] = [];

    for (const chunkId of allChunkIds) {
      const vectorItem = vectorMap.get(chunkId);
      const bm25Item = bm25Map.get(chunkId);

      // Get normalized scores (default to 0 if not found)
      const vectorScore = vectorItem?.normalizedScore || 0;
      const bm25Score = bm25Item?.normalizedScore || 0;

      // Calculate hybrid score: alpha × vector + (1-alpha) × BM25
      const hybridScore = alpha * vectorScore + (1 - alpha) * bm25Score;

      // Determine source
      let source: 'vector' | 'bm25' | 'both';
      if (vectorItem && bm25Item) {
        source = 'both';
      } else if (vectorItem) {
        source = 'vector';
      } else {
        source = 'bm25';
      }

      // Get chunk (prefer vector result for chunk data)
      const chunk = vectorItem?.chunk || bm25Item!.chunk;

      scoredChunks.push({
        chunkId,
        procedureName: chunk.procedureName,
        chunk,
        vectorScore,
        bm25Score,
        hybridScore,
        source
      });
    }

    // Sort by hybrid score descending
    scoredChunks.sort((a, b) => b.hybridScore - a.hybridScore);

    this.logger.debug(`Merged ${scoredChunks.length} unique chunks`);
    return scoredChunks;
  }

  /**
   * Normalize vector search scores (distance -> similarity -> 0-1 range)
   */
  private normalizeVectorScores(
    results: Array<{ chunkId: number; distance: number; chunk: Chunk }>
  ): Array<{ chunkId: number; similarity: number; normalizedScore: number; chunk: Chunk }> {
    if (results.length === 0) {
      return [];
    }

    // Convert distance to similarity (1 - distance)
    const similarities = results.map(r => ({
      chunkId: r.chunkId,
      similarity: 1 - r.distance,
      chunk: r.chunk
    }));

    // Find min/max for normalization
    const scores = similarities.map(s => s.similarity);
    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);
    const range = maxScore - minScore;

    // Normalize to 0-1 range
    return similarities.map(s => ({
      ...s,
      normalizedScore: range > 0 ? (s.similarity - minScore) / range : 1.0
    }));
  }

  /**
   * Normalize BM25 scores to 0-1 range
   */
  private normalizeBM25Scores(
    results: Array<{ chunkId: number; score: number; chunk: Chunk }>
  ): Array<{ chunkId: number; normalizedScore: number; chunk: Chunk }> {
    if (results.length === 0) {
      return [];
    }

    // Find min/max for normalization
    const scores = results.map(r => r.score);
    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);
    const range = maxScore - minScore;

    // Normalize to 0-1 range
    return results.map(r => ({
      chunkId: r.chunkId,
      normalizedScore: range > 0 ? (r.score - minScore) / range : 1.0,
      chunk: r.chunk
    }));
  }

  /**
   * Group chunks by procedure and select top K per procedure
   * @param scoredChunks - Scored chunks
   * @param includeMetadata - Whether to always include metadata chunk
   * @returns Array of search results grouped by procedure
   */
  private groupByProcedure(
    scoredChunks: ScoredChunk[],
    includeMetadata: boolean
  ): SearchResult[] {
    // Group chunks by procedure
    const procedureMap = new Map<string, ScoredChunk[]>();

    for (const chunk of scoredChunks) {
      const existing = procedureMap.get(chunk.procedureName) || [];
      existing.push(chunk);
      procedureMap.set(chunk.procedureName, existing);
    }

    // Build search results for each procedure
    const results: SearchResult[] = [];

    for (const [procedureName, chunks] of procedureMap.entries()) {
      // Find metadata chunk (chunk_index = 0)
      const metadataChunk = chunks.find(c => c.chunk.chunkIndex === 0);

      // Get non-metadata chunks sorted by score
      const contentChunks = chunks
        .filter(c => c.chunk.chunkIndex !== 0)
        .sort((a, b) => b.hybridScore - a.hybridScore)
        .slice(0, this.config.chunksPerProcedure);

      // Build matched chunks array
      const matchedChunks: MatchedChunk[] = [];

      // Add metadata chunk first if available and required
      if (includeMetadata && metadataChunk) {
        matchedChunks.push({
          type: metadataChunk.chunk.chunkType,
          content: metadataChunk.chunk.content,
          lines: `${metadataChunk.chunk.startLine}-${metadataChunk.chunk.endLine}`,
          score: metadataChunk.hybridScore
        });
      }

      // Add top content chunks
      for (const chunk of contentChunks) {
        matchedChunks.push({
          type: chunk.chunk.chunkType,
          content: chunk.chunk.content,
          lines: `${chunk.chunk.startLine}-${chunk.chunk.endLine}`,
          score: chunk.hybridScore
        });
      }

      // Calculate overall procedure relevance score
      // Use max score among all chunks as procedure score
      const procedureScore = Math.max(...chunks.map(c => c.hybridScore));

      // Get file path (from any chunk)
      const filePath = chunks[0].chunk.filePath || '';

      results.push({
        procedure: procedureName,
        filePath,
        relevanceScore: procedureScore,
        matchedChunks
      });
    }

    return results;
  }

  /**
   * Get detailed search results with all scoring information
   * Useful for debugging and analysis
   */
  async searchDetailed(
    query: string,
    options: { topK?: number; alpha?: number } = {}
  ): Promise<HybridSearchResult[]> {
    try {
      const searchConfig = {
        alpha: options.alpha ?? this.config.alpha,
        topK: options.topK ?? this.config.topK
      };

      // Generate query embedding
      const queryEmbedding = await this.embeddingGenerator.generate(query);

      // Execute searches
      const [vectorResults, bm25Results] = await Promise.all([
        this.vectorSearch.search(queryEmbedding, this.config.vectorTopK),
        Promise.resolve(this.bm25Search.search(query, this.config.bm25TopK))
      ]);

      // Merge results
      const scoredChunks = this.mergeResults(
        vectorResults,
        bm25Results,
        searchConfig.alpha
      );

      // Group by procedure
      const procedureMap = new Map<string, ScoredChunk[]>();
      for (const chunk of scoredChunks) {
        const existing = procedureMap.get(chunk.procedureName) || [];
        existing.push(chunk);
        procedureMap.set(chunk.procedureName, existing);
      }

      // Build detailed results
      const results: HybridSearchResult[] = [];

      for (const [procedureName, chunks] of procedureMap.entries()) {
        const maxScore = Math.max(...chunks.map(c => c.hybridScore));
        const avgVectorScore = chunks.reduce((sum, c) => sum + c.vectorScore, 0) / chunks.length;
        const avgBM25Score = chunks.reduce((sum, c) => sum + c.bm25Score, 0) / chunks.length;

        // Get top chunks
        const topChunks = chunks
          .sort((a, b) => b.hybridScore - a.hybridScore)
          .slice(0, this.config.chunksPerProcedure + 1); // +1 for metadata

        results.push({
          procedure: procedureName,
          score: maxScore,
          vectorScore: avgVectorScore,
          bm25Score: avgBM25Score,
          chunks: topChunks.map(c => c.chunk)
        });
      }

      // Sort and limit
      return results
        .sort((a, b) => b.score - a.score)
        .slice(0, searchConfig.topK);
    } catch (error) {
      this.logger.error('Detailed search failed:', error);
      throw new Error(`Detailed search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Update search configuration
   * @param config - New configuration
   */
  updateConfig(config: Partial<HybridSearchConfig>): void {
    this.config = { ...this.config, ...config };

    // Update sub-engine configs
    this.vectorSearch.updateConfig({ topK: this.config.vectorTopK });
    this.bm25Search.updateConfig({ topK: this.config.bm25TopK });

    this.logger.debug('Hybrid search config updated:', this.config);
  }

  /**
   * Get current configuration
   */
  getConfig(): HybridSearchConfig {
    return { ...this.config };
  }

  /**
   * Preload vector search cache for better performance
   */
  async warmup(): Promise<void> {
    this.logger.info('Warming up hybrid search...');
    await this.vectorSearch.preloadCache();
    this.logger.info('Hybrid search ready');
  }

  /**
   * Invalidate caches after indexing
   */
  invalidateCaches(): void {
    this.vectorSearch.invalidateCache();
  }

  /**
   * Get search statistics
   */
  getStats(): {
    config: HybridSearchConfig;
    vectorCache: any;
  } {
    return {
      config: this.config,
      vectorCache: this.vectorSearch.getCacheStats()
    };
  }
}
