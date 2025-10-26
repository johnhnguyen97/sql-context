/**
 * Auto-Learning System for SQL-Context
 *
 * Automatically crawls and indexes code from GitHub, StackOverflow, and GitLab
 * on a scheduled basis to continuously expand the knowledge base.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import cron from 'node-cron';
import { UnifiedVectorStorage } from '../storage/UnifiedVectorStorage.js';
import { crawlAndIndex, CrawlerConfig } from '../crawlers/crawler-manager.js';

export interface AutoLearningConfig {
  schedule: string; // Cron expression (default: '0 2 * * *' - daily at 2 AM)
  sources: Array<'github' | 'stackoverflow' | 'gitlab'>;
  topics: string[];
  maxFilesPerDay: number;
  githubToken?: string;
  gitlabToken?: string;
  enabled: boolean;
  storagePath: string; // Path to vector database
}

export interface AutoLearningState {
  lastRun: Date | null;
  totalFilesIndexed: number;
  runCount: number;
  filesIndexedToday: number;
  lastResetDate: string; // ISO date string for daily reset
  errors: string[];
}

export class AutoLearner {
  private config: AutoLearningConfig;
  private state: AutoLearningState;
  private stateFilePath: string;
  private cronTask: cron.ScheduledTask | null = null;
  private storage: UnifiedVectorStorage | null = null;
  private isRunning: boolean = false;

  constructor(config: AutoLearningConfig) {
    this.config = config;
    this.stateFilePath = path.join(
      os.homedir(),
      '.memorith',
      'auto-learning-state.json'
    );

    // Ensure .memorith directory exists
    const memoritDir = path.dirname(this.stateFilePath);
    if (!fs.existsSync(memoritDir)) {
      fs.mkdirSync(memoritDir, { recursive: true });
    }

    this.state = this.loadState();
  }

  /**
   * Start the auto-learning scheduler
   */
  start(): void {
    if (!this.config.enabled) {
      console.log('Auto-learning is disabled');
      return;
    }

    if (this.cronTask) {
      console.log('Auto-learning scheduler is already running');
      return;
    }

    // Validate cron expression
    if (!cron.validate(this.config.schedule)) {
      throw new Error(`Invalid cron expression: ${this.config.schedule}`);
    }

    console.log(`Starting auto-learning scheduler with schedule: ${this.config.schedule}`);

    this.cronTask = cron.schedule(this.config.schedule, async () => {
      await this.runLearningCycle();
    });

    console.log('Auto-learning scheduler started successfully');
  }

  /**
   * Stop the auto-learning scheduler
   */
  stop(): void {
    if (this.cronTask) {
      this.cronTask.stop();
      this.cronTask = null;
      console.log('Auto-learning scheduler stopped');
    }

    if (this.storage) {
      this.storage.close();
      this.storage = null;
    }
  }

  /**
   * Run a learning cycle manually (bypasses schedule)
   */
  async runOnce(): Promise<void> {
    console.log('Running manual learning cycle...');
    await this.runLearningCycle();
  }

  /**
   * Get current state
   */
  getState(): AutoLearningState {
    return { ...this.state };
  }

  /**
   * Get current configuration
   */
  getConfig(): AutoLearningConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<AutoLearningConfig>): void {
    const wasEnabled = this.config.enabled;
    this.config = { ...this.config, ...newConfig };

    // Restart scheduler if it was running and config changed
    if (wasEnabled && this.cronTask) {
      this.stop();
      this.start();
    } else if (this.config.enabled && !this.cronTask) {
      this.start();
    }
  }

  /**
   * Main learning cycle - crawls sources for configured topics
   */
  private async runLearningCycle(): Promise<void> {
    if (this.isRunning) {
      console.log('Learning cycle already in progress, skipping...');
      return;
    }

    this.isRunning = true;

    try {
      console.log(`\n=== Starting Learning Cycle at ${new Date().toISOString()} ===`);

      // Reset daily counter if needed
      this.resetDailyCounterIfNeeded();

      // Initialize storage if not already done
      if (!this.storage) {
        this.storage = new UnifiedVectorStorage(this.config.storagePath);
      }

      // Check if we've hit the daily limit
      if (this.state.filesIndexedToday >= this.config.maxFilesPerDay) {
        console.log(`Daily limit of ${this.config.maxFilesPerDay} files reached. Skipping cycle.`);
        return;
      }

      const remainingFiles = this.config.maxFilesPerDay - this.state.filesIndexedToday;
      const filesPerSource = Math.ceil(remainingFiles / this.config.sources.length);

      // Crawl each source
      for (const source of this.config.sources) {
        if (this.state.filesIndexedToday >= this.config.maxFilesPerDay) {
          console.log('Daily limit reached, stopping crawl');
          break;
        }

        const crawlerConfig: CrawlerConfig = {
          source,
          topics: this.config.topics,
          maxFiles: Math.min(filesPerSource, remainingFiles),
          githubToken: this.config.githubToken,
          gitlabToken: this.config.gitlabToken
        };

        try {
          console.log(`\nCrawling ${source} for topics: ${this.config.topics.join(', ')}`);
          const result = await crawlAndIndex(crawlerConfig, this.storage);

          console.log(`Crawl complete: ${result.filesIndexed} files indexed`);

          if (result.errors.length > 0) {
            console.error(`Errors encountered: ${result.errors.length}`);
            result.errors.forEach(err => console.error(`  - ${err}`));
            this.state.errors.push(...result.errors);
          }

          // Update state
          this.state.filesIndexedToday += result.filesIndexed;
          this.state.totalFilesIndexed += result.filesIndexed;

        } catch (error) {
          const errorMsg = `Failed to crawl ${source}: ${error}`;
          console.error(errorMsg);
          this.state.errors.push(errorMsg);
        }

        // Rate limiting between sources - wait 5 seconds
        if (source !== this.config.sources[this.config.sources.length - 1]) {
          console.log('Waiting 5 seconds before next source...');
          await new Promise(resolve => setTimeout(resolve, 5000));
        }
      }

      // Update state
      this.state.lastRun = new Date();
      this.state.runCount++;

      // Trim error log to last 50 errors
      if (this.state.errors.length > 50) {
        this.state.errors = this.state.errors.slice(-50);
      }

      console.log(`\n=== Learning Cycle Complete ===`);
      console.log(`Files indexed this cycle: ${this.state.filesIndexedToday}`);
      console.log(`Total files indexed: ${this.state.totalFilesIndexed}`);
      console.log(`Total runs: ${this.state.runCount}`);

    } catch (error) {
      const errorMsg = `Learning cycle failed: ${error}`;
      console.error(errorMsg);
      this.state.errors.push(errorMsg);
    } finally {
      this.isRunning = false;
      this.saveState();
    }
  }

  /**
   * Reset daily counter if it's a new day
   */
  private resetDailyCounterIfNeeded(): void {
    const today = new Date().toISOString().split('T')[0];

    if (this.state.lastResetDate !== today) {
      console.log(`New day detected. Resetting daily counter (was ${this.state.filesIndexedToday})`);
      this.state.filesIndexedToday = 0;
      this.state.lastResetDate = today;
      this.saveState();
    }
  }

  /**
   * Load state from disk
   */
  private loadState(): AutoLearningState {
    try {
      if (fs.existsSync(this.stateFilePath)) {
        const data = fs.readFileSync(this.stateFilePath, 'utf-8');
        const state = JSON.parse(data);

        // Convert lastRun back to Date object
        if (state.lastRun) {
          state.lastRun = new Date(state.lastRun);
        }

        return state;
      }
    } catch (error) {
      console.error('Failed to load state:', error);
    }

    // Default state
    return {
      lastRun: null,
      totalFilesIndexed: 0,
      runCount: 0,
      filesIndexedToday: 0,
      lastResetDate: new Date().toISOString().split('T')[0],
      errors: []
    };
  }

  /**
   * Save state to disk
   */
  private saveState(): void {
    try {
      const data = JSON.stringify(this.state, null, 2);
      fs.writeFileSync(this.stateFilePath, data, 'utf-8');
    } catch (error) {
      console.error('Failed to save state:', error);
    }
  }
}

/**
 * Default configuration
 */
export const DEFAULT_CONFIG: AutoLearningConfig = {
  schedule: '0 2 * * *', // Daily at 2 AM
  sources: ['github', 'stackoverflow', 'gitlab'],
  topics: ['t-sql', 'sql-server', 'stored-procedures'],
  maxFilesPerDay: 50,
  enabled: false,
  storagePath: path.join(os.homedir(), '.memorith', 'sql-context.db')
};
