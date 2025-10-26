# Quick Start Guide - Auto-Learning System

Get the SQL-Context auto-learning system up and running in 5 minutes.

## Prerequisites

- Node.js 18+ installed
- npm or yarn package manager
- (Optional) GitHub Personal Access Token for higher rate limits

## Step 1: Install Dependencies

```bash
npm install
```

## Step 2: Build the Project

```bash
npm run build
```

## Step 3: Configure Auto-Learning

Copy the example configuration:

```bash
# On Windows
copy auto-learning-config.example.json %USERPROFILE%\.memorith\auto-learning-config.json

# On Linux/Mac
cp auto-learning-config.example.json ~/.memorith/auto-learning-config.json
```

Or create the directory and file manually at `~/.memorith/auto-learning-config.json`:

```json
{
  "schedule": "0 2 * * *",
  "sources": ["github", "stackoverflow", "gitlab"],
  "topics": ["t-sql", "sql-server", "stored-procedures"],
  "maxFilesPerDay": 50,
  "githubToken": "",
  "gitlabToken": "",
  "enabled": true,
  "storagePath": "~/.memorith/sql-context.db"
}
```

### Optional: Add API Tokens

For better rate limits, add your tokens to the config file:

**GitHub Token:**
1. Go to https://github.com/settings/tokens
2. Generate new token (classic)
3. Select `public_repo` scope
4. Copy token and add to config: `"githubToken": "ghp_xxxxx"`

**GitLab Token:**
1. Go to https://gitlab.com/-/profile/personal_access_tokens
2. Create token with `read_api` scope
3. Copy token and add to config: `"gitlabToken": "glpat-xxxxx"`

## Step 4: Start the Daemon

```bash
node dist/cli/index.js daemon start
```

Or if you've linked it globally:

```bash
npm link
sql-context daemon start
```

You should see:

```
Starting auto-learning daemon...
Daemon started successfully
PID: 12345
Log file: /home/user/.memorith/daemon.log
Config file: /home/user/.memorith/auto-learning-config.json
```

## Step 5: Verify It's Running

```bash
node dist/cli/index.js daemon status
```

Or:

```bash
sql-context daemon status
```

You should see:

```
=== Daemon Status ===
Status: RUNNING
PID: 12345

Configuration:
  Config file: /home/user/.memorith/auto-learning-config.json
  Log file: /home/user/.memorith/daemon.log
  PID file: /home/user/.memorith/daemon.pid

Auto-Learning Settings:
  Enabled: true
  Schedule: 0 2 * * *
  Sources: github, stackoverflow, gitlab
  Topics: t-sql, sql-server, stored-procedures
  Max files/day: 50
  Storage: /home/user/.memorith/sql-context.db
```

## Step 6: Monitor Activity

### View logs:

```bash
sql-context daemon logs
```

### Check learning statistics:

```bash
cat ~/.memorith/auto-learning-state.json
```

Example output:

```json
{
  "lastRun": "2025-10-25T02:00:00.000Z",
  "totalFilesIndexed": 42,
  "runCount": 3,
  "filesIndexedToday": 15,
  "lastResetDate": "2025-10-25",
  "errors": []
}
```

## Common Commands

```bash
# Start daemon
sql-context daemon start

# Stop daemon
sql-context daemon stop

# Restart daemon
sql-context daemon restart

# Check status
sql-context daemon status

# View configuration
sql-context daemon config

# View logs
sql-context daemon logs

# Get help
sql-context --help
```

## Testing Without Waiting

To test the system immediately without waiting for the scheduled time, you can:

### Option 1: Use a short schedule

Edit `~/.memorith/auto-learning-config.json`:

```json
{
  "schedule": "*/5 * * * *"
}
```

This runs every 5 minutes. Then restart:

```bash
sql-context daemon restart
```

### Option 2: Run programmatically

Create a test script `test-learning.js`:

```javascript
import { AutoLearner } from './dist/auto-learning/auto-learner.js';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const configPath = join(homedir(), '.memorith', 'auto-learning-config.json');
const config = JSON.parse(readFileSync(configPath, 'utf-8'));

const learner = new AutoLearner(config);
await learner.runOnce();

console.log('Learning cycle completed!');
console.log('State:', learner.getState());
```

Run it:

```bash
node test-learning.js
```

## Customization

### Change Topics

Edit the config to focus on different technologies:

```json
{
  "topics": ["postgresql", "plpgsql", "mysql", "oracle-sql"]
}
```

### Change Schedule

Use cron expressions:

- `0 2 * * *` - Daily at 2 AM (default)
- `0 */6 * * *` - Every 6 hours
- `0 0 * * 0` - Weekly on Sunday
- `*/30 * * * *` - Every 30 minutes
- `0 9 * * 1-5` - Weekdays at 9 AM

### Limit File Count

Reduce to prevent rapid database growth:

```json
{
  "maxFilesPerDay": 20
}
```

### Enable/Disable Sources

Only use specific sources:

```json
{
  "sources": ["github"]
}
```

## Troubleshooting

### Daemon won't start

1. Check if it's already running: `sql-context daemon status`
2. Check logs: `sql-context daemon logs`
3. Verify config is valid JSON: `sql-context daemon config`
4. Ensure `enabled: true` in config

### No files being indexed

1. Check if daily limit reached
2. Verify topics are correct
3. Check API tokens are valid
4. View state file for errors

### Stop everything and reset

```bash
# Stop daemon
sql-context daemon stop

# Remove state
rm ~/.memorith/auto-learning-state.json

# Remove database (optional - will lose all indexed data!)
rm ~/.memorith/sql-context.db

# Start fresh
sql-context daemon start
```

## Next Steps

- Read the full documentation: [AUTO_LEARNING.md](./AUTO_LEARNING.md)
- Customize your configuration
- Set up monitoring/alerts
- Review indexed content periodically

## Support

For issues or questions:
- Check the logs: `~/.memorith/daemon.log`
- Review state file: `~/.memorith/auto-learning-state.json`
- See full docs: [AUTO_LEARNING.md](./AUTO_LEARNING.md)
