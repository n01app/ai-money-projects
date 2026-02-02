#!/usr/bin/env node
/**
 * Continuous monitoring mode - watches for new trends and generates threads
 * Run: npm run monitor
 */

import chalk from 'chalk';
import { trendPipeline } from '../pipeline/trend-pipeline.js';
import { threadWriter } from '../writer/thread-writer.js';
import { twitterPublisher } from '../publisher/twitter-publisher.js';
import { validateConfig, config } from '../config/index.js';
import { PipelineResult } from '../types/index.js';
import * as fs from 'fs';
import * as path from 'path';

// Parse command line arguments
function parseArgs(): {
  autoPublish: boolean;
  saveOutput: boolean;
  outputDir: string;
} {
  const args = process.argv.slice(2);
  const result = {
    autoPublish: args.includes('--publish'),
    saveOutput: args.includes('--save'),
    outputDir: './output',
  };

  const outputIdx = args.indexOf('--output');
  if (outputIdx !== -1 && args[outputIdx + 1]) {
    result.outputDir = args[outputIdx + 1];
  }

  return result;
}

function printBanner(): void {
  console.log(chalk.bold.blue(`
╔══════════════════════════════════════════════════╗
║           🔍 TREND MONITOR ACTIVE 🔍              ║
║                                                  ║
║   Watching for viral trends to turn into        ║
║   engaging Twitter threads                       ║
║                                                  ║
║   Press Ctrl+C to stop                          ║
╚══════════════════════════════════════════════════╝
`));
}

function printConfig(): void {
  console.log(chalk.cyan('📋 Configuration:'));
  console.log(`   Check Interval: ${config.monitoring.checkIntervalMs / 1000}s`);
  console.log(`   Min Score: ${config.monitoring.minTrendScore}/100`);
  console.log(`   Max Threads/Day: ${config.monitoring.maxThreadsPerDay}`);
  console.log(`   Regions: ${config.monitoring.regions.join(', ')}`);
  console.log(`   Thread Length: ${config.thread.defaultLength} tweets`);
  console.log(`   Twitter Ready: ${twitterPublisher.isReady() ? '✅' : '❌'}`);
  console.log('');
}

function saveThread(result: PipelineResult, outputDir: string): void {
  try {
    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = result.trend.title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    
    // Save formatted thread
    const formattedPath = path.join(outputDir, `${timestamp}_${safeName}.txt`);
    fs.writeFileSync(formattedPath, threadWriter.formatForDisplay(result.thread));
    
    // Save JSON
    const jsonPath = path.join(outputDir, `${timestamp}_${safeName}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));

    // Save manual posting format
    const manualPath = path.join(outputDir, `${timestamp}_${safeName}_manual.txt`);
    fs.writeFileSync(manualPath, twitterPublisher.formatForManualPosting(result.thread));

    console.log(chalk.gray(`   📁 Saved to: ${outputDir}/`));
  } catch (error) {
    console.error(chalk.red(`   Failed to save: ${error}`));
  }
}

async function main(): Promise<void> {
  const args = parseArgs();

  printBanner();

  // Validate config
  try {
    validateConfig();
  } catch (error) {
    console.error(chalk.red('❌ Configuration error:'), error);
    console.log(chalk.yellow('\nMake sure you have a .env file with required variables.'));
    console.log(chalk.yellow('Copy .env.example to .env and fill in your API keys.\n'));
    process.exit(1);
  }

  printConfig();

  if (args.autoPublish && !twitterPublisher.isReady()) {
    console.log(chalk.yellow('⚠️  Auto-publish enabled but Twitter not configured'));
    console.log(chalk.yellow('   Threads will be saved for manual posting\n'));
  }

  console.log(chalk.gray('='.repeat(50)));

  // Track generated threads
  const generatedThreads: PipelineResult[] = [];

  // Handle new thread callback
  const onNewThread = (result: PipelineResult): void => {
    generatedThreads.push(result);

    console.log(chalk.green('\n✨ NEW THREAD GENERATED!'));
    console.log(chalk.cyan(`   Topic: ${result.trend.title}`));
    console.log(chalk.cyan(`   Score: ${result.trend.score}/100`));
    console.log(chalk.cyan(`   Tweets: ${result.thread.totalTweets}`));

    // Save if enabled
    if (args.saveOutput) {
      saveThread(result, args.outputDir);
    }

    // Show preview
    console.log(chalk.gray('\n--- PREVIEW ---\n'));
    console.log(result.thread.tweets.slice(0, 3).map((t, i) => 
      chalk.white(`[${i + 1}] ${t.content.substring(0, 100)}...`)
    ).join('\n'));
    console.log(chalk.gray('\n--- END PREVIEW ---\n'));

    // Stats
    const stats = trendPipeline.getStats();
    console.log(chalk.gray(`📊 Today: ${stats.threadsToday}/${stats.maxThreadsPerDay} threads`));
  };

  // Handle shutdown
  process.on('SIGINT', () => {
    console.log(chalk.yellow('\n\n🛑 Shutting down monitor...\n'));
    console.log(chalk.cyan('📊 Session Summary:'));
    console.log(`   Threads generated: ${generatedThreads.length}`);
    
    if (generatedThreads.length > 0) {
      console.log(`   Topics covered:`);
      generatedThreads.forEach((r, i) => {
        console.log(`     ${i + 1}. ${r.trend.title} (${r.thread.status})`);
      });
    }

    console.log(chalk.green('\n👋 Goodbye!\n'));
    process.exit(0);
  });

  // Start monitoring
  try {
    await trendPipeline.startMonitoring(
      { autoPublish: args.autoPublish },
      onNewThread
    );
  } catch (error) {
    console.error(chalk.red('❌ Monitor failed:'), error);
    process.exit(1);
  }
}

main().catch(console.error);
