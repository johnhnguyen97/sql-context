// BM25 keyword search using SQLite FTS5
// Provides fast full-text search for T-SQL code

import Database from 'better-sqlite3';
import { Chunk, Logger, BM25SearchResult } from '../types/index.js';

/**
 * BM25 search configuration
 */
export interface BM25SearchConfig {
  topK: number;
  minScore: number;
  useSnippets: boolean;
  snippetTokens: number;
}

const DEFAULT_CONFIG: BM25SearchConfig = {
  topK: 20,
  minScore: 0.0,
  useSnippets: false,
  snippetTokens: 64
};

/**
 * BM25 keyword search using SQLite FTS5
 * Optimized for fast text-based search of T-SQL code
 */
export class BM25Search {
  private db: Database.Database;
  private logger: Logger;
  private config: BM25SearchConfig;

  constructor(
    db: Database.Database,
    logger: Logger,
    config: Partial<BM25SearchConfig> = {}
  ) {
    this.db = db;
    this.logger = logger;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Search chunks using BM25 keyword matching
   * @param query - Search query (natural language or keywords)
   * @param topK - Number of results to return (default from config)
   * @returns Array of search results sorted by BM25 score
   */
  search(query: string, topK?: number): BM25SearchResult[] {
    const k = topK || this.config.topK;
    const startTime = Date.now();

    try {
      // Sanitize query for FTS5
      const sanitizedQuery = this.sanitizeQuery(query);

      if (!sanitizedQuery) {
        this.logger.warn('Query is empty after sanitization');
        return [];
      }

      this.logger.debug(`BM25 search query: "${sanitizedQuery}"`);

      // Execute FTS5 search
      const results = this.executeSearch(sanitizedQuery, k);

      const elapsed = Date.now() - startTime;
      this.logger.debug(`BM25 search completed in ${elapsed}ms, found ${results.length} results`);

      return results;
    } catch (error) {
      this.logger.error('BM25 search failed:', error);
      throw new Error(`BM25 search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Search within a specific procedure
   * @param query - Search query
   * @param procedureName - Name of the procedure to search within
   * @param topK - Number of results to return
   * @returns Array of search results
   */
  searchProcedure(
    query: string,
    procedureName: string,
    topK?: number
  ): BM25SearchResult[] {
    const k = topK || this.config.topK;

    try {
      const sanitizedQuery = this.sanitizeQuery(query);

      if (!sanitizedQuery) {
        return [];
      }

      // Add procedure name filter to query
      const ftsQuery = `${sanitizedQuery} AND procedure_name:${this.escapeToken(procedureName)}`;
      this.logger.debug(`Procedure search query: "${ftsQuery}"`);

      return this.executeSearch(ftsQuery, k);
    } catch (error) {
      this.logger.error(`Search in procedure ${procedureName} failed:`, error);
      throw new Error(`Procedure search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Execute FTS5 search query
   * @param ftsQuery - Sanitized FTS5 query
   * @param limit - Maximum number of results
   * @returns Array of search results
   */
  private executeSearch(ftsQuery: string, limit: number): BM25SearchResult[] {
    try {
      // Query FTS5 table with BM25 ranking
      const stmt = this.db.prepare(`
        SELECT
          chunks.id,
          chunks.procedure_name,
          chunks.file_path,
          chunks.chunk_type,
          chunks.chunk_index,
          chunks.content,
          chunks.start_line,
          chunks.end_line,
          chunks.metadata_json,
          ABS(chunks_fts.rank) as score
        FROM chunks_fts
        JOIN chunks ON chunks.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ?
        ORDER BY score DESC
        LIMIT ?
      `);

      const rows = stmt.all(ftsQuery, limit) as Array<{
        id: number;
        procedure_name: string;
        file_path: string;
        chunk_type: string;
        chunk_index: number;
        content: string;
        start_line: number;
        end_line: number;
        metadata_json: string;
        score: number;
      }>;

      // Convert rows to BM25SearchResult
      const results: BM25SearchResult[] = rows
        .filter(row => row.score >= this.config.minScore)
        .map(row => {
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

          return {
            chunkId: row.id,
            score: row.score,
            chunk
          };
        });

      return results;
    } catch (error) {
      // If FTS5 query syntax error, log and return empty results
      if (error instanceof Error && error.message.includes('fts5')) {
        this.logger.warn(`FTS5 query syntax error: ${error.message}`);
        return [];
      }
      throw error;
    }
  }

  /**
   * Sanitize query for FTS5
   * Removes special characters that could break FTS5 syntax
   * @param query - Raw query string
   * @returns Sanitized query or empty string if invalid
   */
  private sanitizeQuery(query: string): string {
    if (!query || typeof query !== 'string') {
      return '';
    }

    // Remove/escape FTS5 special characters: ():"*
    let sanitized = query
      .replace(/[():"*]/g, ' ') // Remove special chars
      .replace(/\s+/g, ' ')      // Normalize whitespace
      .trim();

    if (!sanitized) {
      return '';
    }

    // Split into tokens and join with OR for broader matching
    const tokens = sanitized
      .split(/\s+/)
      .filter(token => token.length > 0)
      .map(token => this.escapeToken(token));

    if (tokens.length === 0) {
      return '';
    }

    // Join tokens with OR for broad matching
    return tokens.join(' OR ');
  }

  /**
   * Escape a single token for FTS5
   * @param token - Token to escape
   * @returns Escaped token
   */
  private escapeToken(token: string): string {
    // Remove any remaining special chars
    return token.replace(/[^\w\s-]/g, '');
  }

  /**
   * Get snippet (context) for a match
   * @param chunkId - ID of the matched chunk
   * @param query - Original query
   * @returns Highlighted snippet or null
   */
  getSnippet(chunkId: number, query: string): string | null {
    try {
      const sanitizedQuery = this.sanitizeQuery(query);

      if (!sanitizedQuery) {
        return null;
      }

      const stmt = this.db.prepare(`
        SELECT snippet(chunks_fts, -1, '<mark>', '</mark>', '...', ?) as snippet
        FROM chunks_fts
        WHERE rowid = ? AND chunks_fts MATCH ?
      `);

      const row = stmt.get(this.config.snippetTokens, chunkId, sanitizedQuery) as {
        snippet: string | null;
      } | undefined;

      return row?.snippet || null;
    } catch (error) {
      this.logger.warn(`Failed to get snippet for chunk ${chunkId}:`, error);
      return null;
    }
  }

  /**
   * Get match highlights for a chunk
   * @param chunkId - ID of the chunk
   * @param query - Search query
   * @returns Array of matched terms
   */
  getHighlights(chunkId: number, query: string): string[] {
    try {
      const sanitizedQuery = this.sanitizeQuery(query);

      if (!sanitizedQuery) {
        return [];
      }

      // Get the chunk content
      const chunkStmt = this.db.prepare('SELECT content FROM chunks WHERE id = ?');
      const chunk = chunkStmt.get(chunkId) as { content: string } | undefined;

      if (!chunk) {
        return [];
      }

      // Extract query tokens
      const tokens = sanitizedQuery
        .split(/\s+OR\s+/)
        .map(t => t.trim().toLowerCase())
        .filter(t => t.length > 0);

      // Find matching tokens in content
      const content = chunk.content.toLowerCase();
      const matches = tokens.filter(token => content.includes(token));

      return matches;
    } catch (error) {
      this.logger.warn(`Failed to get highlights for chunk ${chunkId}:`, error);
      return [];
    }
  }

  /**
   * Get search suggestions based on partial query
   * @param partialQuery - Partial query string
   * @param limit - Maximum number of suggestions
   * @returns Array of suggested terms
   */
  getSuggestions(partialQuery: string, limit: number = 10): string[] {
    try {
      const sanitized = this.sanitizeQuery(partialQuery);

      if (!sanitized || sanitized.length < 2) {
        return [];
      }

      // Use FTS5 to find chunks matching the partial query
      const stmt = this.db.prepare(`
        SELECT DISTINCT procedure_name
        FROM chunks_fts
        WHERE chunks_fts MATCH ?
        LIMIT ?
      `);

      const rows = stmt.all(`${sanitized}*`, limit) as Array<{ procedure_name: string }>;
      return rows.map(row => row.procedure_name);
    } catch (error) {
      this.logger.warn('Failed to get suggestions:', error);
      return [];
    }
  }

  /**
   * Count total matches for a query
   * @param query - Search query
   * @returns Number of matching chunks
   */
  countMatches(query: string): number {
    try {
      const sanitizedQuery = this.sanitizeQuery(query);

      if (!sanitizedQuery) {
        return 0;
      }

      const stmt = this.db.prepare(`
        SELECT COUNT(*) as count
        FROM chunks_fts
        WHERE chunks_fts MATCH ?
      `);

      const row = stmt.get(sanitizedQuery) as { count: number };
      return row.count;
    } catch (error) {
      this.logger.warn('Failed to count matches:', error);
      return 0;
    }
  }

  /**
   * Update configuration
   * @param config - New configuration
   */
  updateConfig(config: Partial<BM25SearchConfig>): void {
    this.config = { ...this.config, ...config };
    this.logger.debug('BM25 search config updated:', this.config);
  }

  /**
   * Get current configuration
   * @returns Current configuration
   */
  getConfig(): BM25SearchConfig {
    return { ...this.config };
  }

  /**
   * Rebuild FTS5 index (for maintenance)
   * Call this if search results seem inconsistent
   */
  rebuildIndex(): void {
    try {
      this.logger.info('Rebuilding FTS5 index...');
      this.db.prepare("INSERT INTO chunks_fts(chunks_fts) VALUES('rebuild')").run();
      this.logger.info('FTS5 index rebuilt successfully');
    } catch (error) {
      this.logger.error('Failed to rebuild FTS5 index:', error);
      throw new Error(`Index rebuild failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Optimize FTS5 index (for performance)
   * Call this periodically after large batch inserts
   */
  optimizeIndex(): void {
    try {
      this.logger.info('Optimizing FTS5 index...');
      this.db.prepare("INSERT INTO chunks_fts(chunks_fts) VALUES('optimize')").run();
      this.logger.info('FTS5 index optimized successfully');
    } catch (error) {
      this.logger.error('Failed to optimize FTS5 index:', error);
      throw new Error(`Index optimization failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
