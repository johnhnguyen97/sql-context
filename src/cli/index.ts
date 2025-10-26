#!/usr/bin/env node
/**
 * SQL-Context CLI
 *
 * Command-line interface for managing the auto-learning daemon
 */

import { daemonCommand } from './commands/daemon.js';

function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    showHelp();
    return;
  }

  switch (command) {
    case 'daemon':
      daemonCommand(args.slice(1));
      break;

    default:
      console.error(`Unknown command: ${command}`);
      console.error('Run with --help for usage information');
      process.exit(1);
  }
}

function showHelp() {
  console.log('SQL-Context CLI - Auto-Learning Management');
  console.log('');
  console.log('Usage:');
  console.log('  sql-context daemon <command>');
  console.log('');
  console.log('Daemon Commands:');
  console.log('  start    - Start the auto-learning daemon');
  console.log('  stop     - Stop the daemon');
  console.log('  status   - Show daemon status and statistics');
  console.log('  restart  - Restart the daemon');
  console.log('  config   - Show current configuration');
  console.log('  logs     - View daemon logs');
  console.log('');
  console.log('Examples:');
  console.log('  sql-context daemon start');
  console.log('  sql-context daemon status');
  console.log('  sql-context daemon stop');
  console.log('');
  console.log('Configuration:');
  console.log('  Config file: ~/.memorith/auto-learning-config.json');
  console.log('  State file:  ~/.memorith/auto-learning-state.json');
  console.log('  Log file:    ~/.memorith/daemon.log');
}

main();
