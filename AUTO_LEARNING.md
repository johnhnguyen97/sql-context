# Auto-Learning System

The SQL-Context auto-learning system automatically crawls and indexes SQL code from multiple sources to continuously expand the knowledge base.

## Features

- **Scheduled Learning**: Runs on a configurable cron schedule (default: daily at 2 AM)
- **Multi-Source Support**: Crawls GitHub, StackOverflow, and GitLab
- **Rate Limiting**: Respects API limits and includes daily file limits
- **Topic-Based**: Configurable topics to focus learning on relevant content
- **Background Daemon**: Runs as a detached background process
- **State Persistence**: Tracks progress and handles daily resets
- **Error Handling**: Gracefully handles errors and logs them for review

## Architecture

### Components

1. **AutoLearner** (`src/auto-learning/auto-learner.ts`)
   - Main class managing the learning cycle
   - Handles scheduling with node-cron
   - Manages state and configuration
   - Coordinates crawling across sources

2. **Crawler Manager** (`src/crawlers/crawler-manager.ts`)
   - Source-specific crawlers for GitHub, StackOverflow, GitLab
   - Rate limiting and API integration
   - File extraction and content processing

3. **Daemon** (`src/cli/commands/daemon.ts`)
   - Background process management
   - PID file handling
   - Graceful shutdown
   - Status reporting

## Installation

```bash
# Install dependencies
npm install

# Build the project
npm run build

# Link the CLI globally (optional)
npm link
```

## Configuration

Configuration is stored in `~/.memorith/auto-learning-config.json`:

```json
{
  "schedule": "0 2 * * *",
  "sources": ["github", "stackoverflow", "gitlab"],
  "topics": ["t-sql", "sql-server", "stored-procedures"],
  "maxFilesPerDay": 50,
  "githubToken": "your_github_token_here",
  "gitlabToken": "your_gitlab_token_here",
  "enabled": true,
  "storagePath": "/home/user/.memorith/sql-context.db"
}
```

### Configuration Options

- **schedule**: Cron expression for when to run (default: `0 2 * * *` - daily at 2 AM)
- **sources**: Array of sources to crawl (`github`, `stackoverflow`, `gitlab`)
- **topics**: Array of topics/keywords to search for
- **maxFilesPerDay**: Maximum files to index per day (prevents runaway growth)
- **githubToken**: GitHub personal access token (recommended for higher rate limits)
- **gitlabToken**: GitLab personal access token
- **enabled**: Whether auto-learning is enabled
- **storagePath**: Path to the vector database

### Cron Schedule Examples

- `0 2 * * *` - Daily at 2:00 AM
- `0 */6 * * *` - Every 6 hours
- `0 0 * * 0` - Weekly on Sunday at midnight
- `0 9 * * 1-5` - Weekdays at 9:00 AM
- `*/30 * * * *` - Every 30 minutes

## Usage

### Starting the Daemon

```bash
# Start the daemon
sql-context daemon start

# Or if not linked globally
node dist/cli/index.js daemon start
```

### Checking Status

```bash
sql-context daemon status
```

Output includes:
- Running status and PID
- Configuration settings
- Learning statistics (files indexed, runs completed)
- Recent log entries
- Error count

### Stopping the Daemon

```bash
sql-context daemon stop
```

### Restarting the Daemon

```bash
sql-context daemon restart
```

### Viewing Logs

```bash
sql-context daemon logs
```

### Viewing Configuration

```bash
sql-context daemon config
```

## File Locations

All auto-learning files are stored in `~/.memorith/`:

- `auto-learning-config.json` - Configuration
- `auto-learning-state.json` - Current state (progress, stats)
- `daemon.pid` - Process ID of running daemon
- `daemon.log` - Daemon output logs
- `sql-context.db` - Vector database (configurable)

## How It Works

### Learning Cycle

1. **Schedule Check**: Cron scheduler triggers at configured time
2. **Daily Reset**: If it's a new day, reset the daily file counter
3. **Source Crawling**: For each configured source:
   - Search for repositories/questions matching topics
   - Extract SQL files or code snippets
   - Respect rate limits between requests
4. **Indexing**: For each file:
   - Parse SQL content
   - Create semantic chunks
   - Generate embeddings
   - Store in vector database
5. **State Update**: Save progress and statistics

### Rate Limiting

- **GitHub**: 1 second between repositories, uses token if provided
- **StackOverflow**: 2 seconds between requests (strict limits)
- **GitLab**: 1 second between projects, uses token if provided
- **Between Sources**: 5 seconds pause
- **Daily Limit**: Configurable max files per day

### State Management

The state file tracks:
- Last run timestamp
- Total files indexed (all time)
- Run count
- Files indexed today
- Last reset date
- Recent errors (last 50)

Daily counters reset at midnight to prevent exceeding daily limits.

## API Tokens

### GitHub Token

1. Go to GitHub Settings → Developer settings → Personal access tokens
2. Generate new token with `public_repo` scope
3. Add to config: `"githubToken": "ghp_..."`

Benefits:
- Higher rate limits (5000 requests/hour vs 60)
- Access to more repositories

### GitLab Token

1. Go to GitLab Settings → Access Tokens
2. Create token with `read_api` scope
3. Add to config: `"gitlabToken": "glpat-..."`

## Monitoring

### Check Daemon Status

```bash
sql-context daemon status
```

### View Recent Activity

```bash
sql-context daemon logs | tail -n 50
```

### Check State File

```bash
cat ~/.memorith/auto-learning-state.json
```

## Troubleshooting

### Daemon Won't Start

1. Check if already running: `sql-context daemon status`
2. Check configuration: `sql-context daemon config`
3. Verify `enabled: true` in config
4. Check logs: `sql-context daemon logs`

### No Files Being Indexed

1. Verify topics are correct
2. Check API tokens are valid
3. Review error log in state file
4. Check daily limit hasn't been reached

### High Error Count

1. Review errors: `cat ~/.memorith/auto-learning-state.json`
2. Common issues:
   - Invalid API tokens
   - Rate limit exceeded
   - Network connectivity
   - Invalid topic keywords

### Reset State

```bash
# Stop daemon
sql-context daemon stop

# Remove state file
rm ~/.memorith/auto-learning-state.json

# Start daemon (creates fresh state)
sql-context daemon start
```

## Development

### Running Manually (No Daemon)

```typescript
import { AutoLearner, DEFAULT_CONFIG } from './src/auto-learning/auto-learner.js';

const config = {
  ...DEFAULT_CONFIG,
  enabled: true,
  topics: ['postgresql', 'plpgsql']
};

const learner = new AutoLearner(config);

// Run once immediately
await learner.runOnce();

// Or start scheduler
learner.start();
```

### Testing Crawlers

```typescript
import { crawlAndIndex } from './src/crawlers/crawler-manager.js';
import { UnifiedVectorStorage } from './src/storage/UnifiedVectorStorage.js';

const storage = new UnifiedVectorStorage('./test.db');

const result = await crawlAndIndex({
  source: 'github',
  topics: ['sql-server'],
  maxFiles: 5,
  githubToken: 'your_token'
}, storage);

console.log(`Indexed ${result.filesIndexed} files`);
console.log(`Errors: ${result.errors}`);
```

## Best Practices

1. **Start Small**: Begin with a low `maxFilesPerDay` (10-20) and increase gradually
2. **Use Tokens**: Always use API tokens for better rate limits
3. **Specific Topics**: Use specific, relevant topics to get quality results
4. **Monitor Regularly**: Check status and logs weekly
5. **Tune Schedule**: Adjust cron schedule based on your needs
6. **Review Errors**: Periodically check and address errors in state file

## Extending

### Adding New Sources

1. Create crawler function in `crawler-manager.ts`:
```typescript
async function crawlNewSource(config: CrawlerConfig): Promise<FileContent[]> {
  // Implementation
}
```

2. Add to source switch in `crawlAndIndex()`
3. Update type definitions
4. Add configuration options

### Custom Indexing Logic

Modify `indexFile()` in `crawler-manager.ts` to customize how files are processed and stored.

### Custom Scheduling

Use cron expressions for complex schedules:
- Run only on weekdays
- Multiple times per day
- Different times on different days

## Performance Considerations

- **Database Growth**: Monitor database size, implement cleanup if needed
- **API Rate Limits**: Respect source-specific limits
- **Disk Space**: Vector embeddings can grow large
- **CPU Usage**: Embedding generation is CPU-intensive
- **Memory**: Keep maxFilesPerDay reasonable to avoid memory issues

## Future Enhancements

- [ ] Deduplicate indexed content
- [ ] Quality scoring for crawled files
- [ ] Incremental updates (only new/changed files)
- [ ] More sources (GitLab snippets, Bitbucket, etc.)
- [ ] Advanced filtering (file size, complexity, etc.)
- [ ] Webhook integration for real-time learning
- [ ] Web UI for monitoring and configuration
- [ ] Metrics and analytics dashboard
