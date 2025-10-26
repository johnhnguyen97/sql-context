/**
 * Daemon Command for SQL-Context Auto-Learning
 *
 * Manages the background daemon process that runs the auto-learning system.
 *
 * Commands:
 * - start: Start the daemon in the background
 * - stop: Stop the running daemon
 * - status: Check daemon status
 * - restart: Restart the daemon
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { spawn } from 'child_process';
import { DEFAULT_CONFIG, AutoLearningConfig } from '../../auto-learning/auto-learner.js';

const DAEMON_DIR = path.join(os.homedir(), '.memorith');
const PID_FILE = path.join(DAEMON_DIR, 'daemon.pid');
const CONFIG_FILE = path.join(DAEMON_DIR, 'auto-learning-config.json');
const LOG_FILE = path.join(DAEMON_DIR, 'daemon.log');

/**
 * Ensure the .memorith directory exists
 */
function ensureDaemonDir(): void {
  if (!fs.existsSync(DAEMON_DIR)) {
    fs.mkdirSync(DAEMON_DIR, { recursive: true });
  }
}

/**
 * Load configuration from file or create default
 */
function loadConfig(): AutoLearningConfig {
  ensureDaemonDir();

  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Failed to load config, using defaults:', error);
  }

  // Save default config
  saveConfig(DEFAULT_CONFIG);
  return DEFAULT_CONFIG;
}

/**
 * Save configuration to file
 */
function saveConfig(config: AutoLearningConfig): void {
  ensureDaemonDir();

  try {
    const data = JSON.stringify(config, null, 2);
    fs.writeFileSync(CONFIG_FILE, data, 'utf-8');
  } catch (error) {
    console.error('Failed to save config:', error);
  }
}

/**
 * Check if daemon is running
 */
function isDaemonRunning(): boolean {
  if (!fs.existsSync(PID_FILE)) {
    return false;
  }

  try {
    const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim(), 10);

    // Check if process exists
    try {
      process.kill(pid, 0); // Signal 0 checks existence without killing
      return true;
    } catch (error) {
      // Process doesn't exist, clean up stale PID file
      fs.unlinkSync(PID_FILE);
      return false;
    }
  } catch (error) {
    return false;
  }
}

/**
 * Get daemon PID
 */
function getDaemonPid(): number | null {
  if (!fs.existsSync(PID_FILE)) {
    return null;
  }

  try {
    return parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim(), 10);
  } catch (error) {
    return null;
  }
}

/**
 * Start the daemon process
 */
export function startDaemon(): void {
  ensureDaemonDir();

  if (isDaemonRunning()) {
    console.log('Daemon is already running');
    console.log(`PID: ${getDaemonPid()}`);
    return;
  }

  console.log('Starting auto-learning daemon...');

  const config = loadConfig();

  if (!config.enabled) {
    console.log('Auto-learning is disabled in configuration');
    console.log(`Edit ${CONFIG_FILE} to enable it`);
    return;
  }

  // Fork a detached child process
  const child = spawn(
    process.execPath,
    [
      '-e',
      `
      const { AutoLearner } = require('${path.resolve(__dirname, '../../auto-learning/auto-learner.js')}');
      const fs = require('fs');
      const config = JSON.parse(fs.readFileSync('${CONFIG_FILE}', 'utf-8'));

      const learner = new AutoLearner(config);

      // Set up graceful shutdown
      process.on('SIGTERM', () => {
        console.log('Received SIGTERM, shutting down...');
        learner.stop();
        process.exit(0);
      });

      process.on('SIGINT', () => {
        console.log('Received SIGINT, shutting down...');
        learner.stop();
        process.exit(0);
      });

      // Start the auto-learner
      learner.start();
      console.log('Auto-learner daemon started');

      // Keep process alive
      setInterval(() => {}, 1000);
      `
    ],
    {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env }
    }
  );

  // Write PID to file
  fs.writeFileSync(PID_FILE, child.pid!.toString(), 'utf-8');

  // Redirect output to log file
  const logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
  child.stdout?.pipe(logStream);
  child.stderr?.pipe(logStream);

  // Detach from parent
  child.unref();

  console.log(`Daemon started successfully`);
  console.log(`PID: ${child.pid}`);
  console.log(`Log file: ${LOG_FILE}`);
  console.log(`Config file: ${CONFIG_FILE}`);
}

/**
 * Stop the daemon process
 */
export function stopDaemon(): void {
  if (!isDaemonRunning()) {
    console.log('Daemon is not running');
    return;
  }

  const pid = getDaemonPid();
  if (!pid) {
    console.log('Could not read daemon PID');
    return;
  }

  console.log(`Stopping daemon (PID: ${pid})...`);

  try {
    process.kill(pid, 'SIGTERM');

    // Wait for process to exit
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;

      try {
        process.kill(pid, 0);

        // Still running after 10 seconds, force kill
        if (attempts >= 10) {
          console.log('Daemon did not stop gracefully, forcing...');
          process.kill(pid, 'SIGKILL');
          clearInterval(interval);
        }
      } catch (error) {
        // Process has exited
        console.log('Daemon stopped successfully');
        clearInterval(interval);

        // Clean up PID file
        if (fs.existsSync(PID_FILE)) {
          fs.unlinkSync(PID_FILE);
        }
      }
    }, 1000);

  } catch (error) {
    console.error('Failed to stop daemon:', error);

    // Clean up PID file anyway
    if (fs.existsSync(PID_FILE)) {
      fs.unlinkSync(PID_FILE);
    }
  }
}

/**
 * Check daemon status
 */
export function daemonStatus(): void {
  const running = isDaemonRunning();
  const pid = getDaemonPid();

  console.log('=== Daemon Status ===');
  console.log(`Status: ${running ? 'RUNNING' : 'STOPPED'}`);

  if (pid) {
    console.log(`PID: ${pid}`);
  }

  console.log(`\nConfiguration:`);
  console.log(`  Config file: ${CONFIG_FILE}`);
  console.log(`  Log file: ${LOG_FILE}`);
  console.log(`  PID file: ${PID_FILE}`);

  const config = loadConfig();
  console.log(`\nAuto-Learning Settings:`);
  console.log(`  Enabled: ${config.enabled}`);
  console.log(`  Schedule: ${config.schedule}`);
  console.log(`  Sources: ${config.sources.join(', ')}`);
  console.log(`  Topics: ${config.topics.join(', ')}`);
  console.log(`  Max files/day: ${config.maxFilesPerDay}`);
  console.log(`  Storage: ${config.storagePath}`);

  // Show recent log entries if daemon is running
  if (running && fs.existsSync(LOG_FILE)) {
    console.log(`\nRecent log entries:`);
    try {
      const log = fs.readFileSync(LOG_FILE, 'utf-8');
      const lines = log.split('\n').slice(-10);
      lines.forEach(line => console.log(`  ${line}`));
    } catch (error) {
      console.error('Failed to read log file');
    }
  }

  // Show state if available
  const stateFile = path.join(DAEMON_DIR, 'auto-learning-state.json');
  if (fs.existsSync(stateFile)) {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
      console.log(`\nLearning Statistics:`);
      console.log(`  Last run: ${state.lastRun || 'Never'}`);
      console.log(`  Total runs: ${state.runCount}`);
      console.log(`  Total files indexed: ${state.totalFilesIndexed}`);
      console.log(`  Files indexed today: ${state.filesIndexedToday}`);

      if (state.errors && state.errors.length > 0) {
        console.log(`  Recent errors: ${state.errors.length}`);
      }
    } catch (error) {
      console.error('Failed to read state file');
    }
  }
}

/**
 * Restart the daemon
 */
export function restartDaemon(): void {
  console.log('Restarting daemon...');
  stopDaemon();

  // Wait a moment for cleanup
  setTimeout(() => {
    startDaemon();
  }, 2000);
}

/**
 * Main CLI handler
 */
export function daemonCommand(args: string[]): void {
  const command = args[0] || 'status';

  switch (command) {
    case 'start':
      startDaemon();
      break;

    case 'stop':
      stopDaemon();
      break;

    case 'status':
      daemonStatus();
      break;

    case 'restart':
      restartDaemon();
      break;

    case 'config':
      console.log(`Configuration file: ${CONFIG_FILE}`);
      console.log(JSON.stringify(loadConfig(), null, 2));
      break;

    case 'logs':
      if (fs.existsSync(LOG_FILE)) {
        const log = fs.readFileSync(LOG_FILE, 'utf-8');
        console.log(log);
      } else {
        console.log('No log file found');
      }
      break;

    default:
      console.log('Usage: daemon <command>');
      console.log('');
      console.log('Commands:');
      console.log('  start    - Start the daemon');
      console.log('  stop     - Stop the daemon');
      console.log('  status   - Show daemon status');
      console.log('  restart  - Restart the daemon');
      console.log('  config   - Show configuration');
      console.log('  logs     - Show daemon logs');
  }
}
