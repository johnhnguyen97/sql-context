// Embedding generator using Xenova transformers
// Ported from Memorith approach for SQL-Context

import { pipeline, env, FeatureExtractionPipeline, Tensor } from '@xenova/transformers';
import { Logger } from '../types/index.js';

// Configure transformers to use local cache
env.allowLocalModels = true;
env.allowRemoteModels = true;

/**
 * Configuration for the embedding generator
 */
export interface EmbeddingConfig {
  modelName: string;
  dimensions: number;
  maxTokens: number;
  batchSize: number;
}

/**
 * Default configuration for all-MiniLM-L6-v2
 */
const DEFAULT_CONFIG: EmbeddingConfig = {
  modelName: 'Xenova/all-MiniLM-L6-v2',
  dimensions: 384,
  maxTokens: 512,
  batchSize: 32
};

/**
 * Embedding generator using transformers.js
 * Generates 384-dimensional embeddings for T-SQL code chunks
 */
export class EmbeddingGenerator {
  private pipeline: FeatureExtractionPipeline | null = null;
  private config: EmbeddingConfig;
  private logger: Logger;
  private isInitialized = false;
  private initializationPromise: Promise<void> | null = null;

  constructor(logger: Logger, config: Partial<EmbeddingConfig> = {}) {
    this.logger = logger;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Initialize the embedding model
   * Downloads model on first run (~90MB)
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // If already initializing, wait for that to complete
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    this.initializationPromise = this._initialize();
    return this.initializationPromise;
  }

  private async _initialize(): Promise<void> {
    try {
      this.logger.info(`Initializing embedding model: ${this.config.modelName}`);
      const startTime = Date.now();

      this.pipeline = await pipeline('feature-extraction', this.config.modelName, {
        quantized: true, // Use quantized model for better performance
      }) as FeatureExtractionPipeline;

      const elapsed = Date.now() - startTime;
      this.isInitialized = true;
      this.logger.info(`Embedding model initialized in ${elapsed}ms`);
    } catch (error) {
      this.logger.error('Failed to initialize embedding model:', error);
      this.initializationPromise = null;
      throw new Error(`Embedding model initialization failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate embedding for a single text
   * @param text - Text to embed
   * @returns Float32Array of embeddings (384 dimensions)
   */
  async generate(text: string): Promise<Float32Array> {
    await this.initialize();

    if (!this.pipeline) {
      throw new Error('Embedding pipeline not initialized');
    }

    try {
      // Truncate text if too long
      const truncatedText = this.truncateText(text);

      // Generate embedding
      const output = await this.pipeline(truncatedText, {
        pooling: 'mean',
        normalize: true
      }) as Tensor;

      // Extract Float32Array from output
      const embedding = this.extractEmbedding(output);

      if (embedding.length !== this.config.dimensions) {
        throw new Error(`Expected ${this.config.dimensions} dimensions, got ${embedding.length}`);
      }

      return embedding;
    } catch (error) {
      this.logger.error('Failed to generate embedding:', error);
      throw new Error(`Embedding generation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate embeddings for multiple texts in batches
   * More efficient than calling generate() multiple times
   * @param texts - Array of texts to embed
   * @returns Array of Float32Array embeddings
   */
  async generateBatch(texts: string[]): Promise<Float32Array[]> {
    await this.initialize();

    if (!this.pipeline) {
      throw new Error('Embedding pipeline not initialized');
    }

    if (texts.length === 0) {
      return [];
    }

    const embeddings: Float32Array[] = [];
    const batchSize = this.config.batchSize;

    try {
      // Process in batches for better performance
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const truncatedBatch = batch.map(text => this.truncateText(text));

        this.logger.debug(`Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(texts.length / batchSize)}`);

        // Generate embeddings for batch
        const batchEmbeddings = await Promise.all(
          truncatedBatch.map(async text => {
            const output = await this.pipeline!(text, {
              pooling: 'mean',
              normalize: true
            }) as Tensor;
            return this.extractEmbedding(output);
          })
        );

        embeddings.push(...batchEmbeddings);
      }

      this.logger.debug(`Generated ${embeddings.length} embeddings`);
      return embeddings;
    } catch (error) {
      this.logger.error('Failed to generate batch embeddings:', error);
      throw new Error(`Batch embedding generation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Truncate text to maximum token length
   * Simple character-based truncation (approximate)
   */
  private truncateText(text: string): string {
    // Rough approximation: 1 token ≈ 4 characters
    const maxChars = this.config.maxTokens * 4;

    if (text.length <= maxChars) {
      return text;
    }

    this.logger.debug(`Truncating text from ${text.length} to ${maxChars} characters`);
    return text.slice(0, maxChars);
  }

  /**
   * Extract Float32Array from pipeline output
   * Handles different output formats from transformers.js
   */
  private extractEmbedding(output: Tensor): Float32Array {
    // Handle tensor output
    if (output && output.data && output.data instanceof Float32Array) {
        return new Float32Array(output.data);
    }
    throw new Error(`Unexpected embedding output format: ${typeof output}`);
  }

  /**
   * Get model configuration
   */
  getConfig(): EmbeddingConfig {
    return { ...this.config };
  }

  /**
   * Check if model is initialized
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * Cleanup resources
   */
  async dispose(): Promise<void> {
    this.logger.info('Disposing embedding generator');
    this.pipeline = null;
    this.isInitialized = false;
    this.initializationPromise = null;
  }
}

/**
 * Calculate cosine similarity between two embeddings
 * @param a - First embedding
 * @param b - Second embedding
 * @returns Similarity score between 0 and 1
 */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(`Embedding dimensions do not match: ${a.length} vs ${b.length}`);
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (normA * normB);
}
