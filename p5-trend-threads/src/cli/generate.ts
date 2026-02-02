#!/usr/bin/env node
/**
 * Generate a thread from a custom topic or trending topic
 * Run: npm run generate -- --topic "Your topic here"
 * Run: npm run generate -- --trending (uses top trend)
 */

import chalk from 'chalk';
import ora from 'ora';
import { trendPipeline } from '../pipeline/trend-pipeline.js';
import { trendMonitor } from '../monitor/trend-monitor.js';
import { threadWriter } from '../writer/thread-writer.js';
import { twitterPublisher } from '../publisher/twitter-publisher.js';
import { validateConfig } from '../config/index.js';
import { ThreadTemplate } from '../types/index.js';

// Parse command line arguments
function parseArgs(): {
  topic?: string;
  trending: boolean;
  template?: ThreadTemplate;
  length?: number;
  publish: boolean;
  manual: boolean;
} {
  const args = process.argv.slice(2);
  const result = {
    topic: undefined as string | undefined,
    trending: false,
    template: undefined as ThreadTemplate | undefined,
    length: undefined as number | undefined,
    publish: false,
    manual: false,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--topic' && args[i + 1]) {
      result.topic = args[i + 1];
      i++;
    } else if (args[i] === '--trending') {
      result.trending = true;
    } else if (args[i] === '--template' && args[i + 1]) {
      result.template = args[i + 1] as ThreadTemplate;
      i++;
    } else if (args[i] === '--length' && args[i + 1]) {
      result.length = parseInt(args[i + 1]);
      i++;
    } else if (args[i] === '--publish') {
      result.publish = true;
    } else if (args[i] === '--manual') {
      result.manual = true;
    }
  }

  return result;
}

function printUsage(): void {
  console.log(chalk.bold('\n📝 Thread Generator\n'));
  console.log('Usage:');
  console.log('  npm run generate -- --topic "Your topic here"');
  console.log('  npm run generate -- --trending');
  console.log('\nOptions:');
  console.log('  --topic <text>      Generate thread about specific topic');
  console.log('  --trending          Use the top trending topic');
  console.log('  --template <name>   Use specific template');
  console.log('                      (breaking_news, explainer, contrarian, listicle,');
  console.log('                       story, prediction, analysis, hot_take)');
  console.log('  --length <n>        Number of tweets (default: 7)');
  console.log('  --publish           Auto-publish to Twitter');
  console.log('  --manual            Output for manual posting');
  console.log('\nExamples:');
  console.log('  npm run generate -- --topic "AI in healthcare" --template explainer');
  console.log('  npm run generate -- --trending --manual');
  console.log('  npm run generate -- --topic "Bitcoin ETF" --length 10 --publish\n');
}

async function main(): Promise<void> {
  const args = parseArgs();

  // Show usage if no args
  if (!args.topic && !args.trending) {
    printUsage();
    process.exit(0);
  }

  console.log(chalk.bold.blue('\n🧵 Thread Generator\n'));
  console.log(chalk.gray('='.repeat(50)));

  // Validate config
  try {
    validateConfig();
  } catch (error) {
    console.error(chalk.red('❌ Configuration error:'), error);
    process.exit(1);
  }

  let result;

  if (args.trending) {
    // Generate from trending topic
    const spinner = ora('Fetching top trend...').start();
    
    try {
      const trends = await trendMonitor.getNewTrends();
      
      if (trends.length === 0) {
        spinner.fail('No trends found above threshold');
        process.exit(1);
      }

      const topTrend = trends[0];
      spinner.succeed(`Found trend: "${topTrend.title}" (Score: ${topTrend.score})`);

      result = await trendPipeline.processTrend(topTrend, {
        autoPublish: args.publish,
        template: args.template,
        threadLength: args.length,
      });
    } catch (error) {
      spinner.fail('Failed to process trend');
      console.error(chalk.red(`Error: ${error}`));
      process.exit(1);
    }
  } else if (args.topic) {
    // Generate from custom topic
    const spinner = ora(`Generating thread for: "${args.topic}"`).start();

    try {
      result = await trendPipeline.generateFromTopic(args.topic, {
        template: args.template,
        length: args.length,
      });
      spinner.succeed('Thread generated!');
    } catch (error) {
      spinner.fail('Failed to generate thread');
      console.error(chalk.red(`Error: ${error}`));
      process.exit(1);
    }
  }

  if (!result) {
    console.error(chalk.red('No result generated'));
    process.exit(1);
  }

  // Output the thread
  console.log(chalk.gray('\n' + '='.repeat(50)));

  if (args.manual) {
    // Output for manual posting
    console.log(twitterPublisher.formatForManualPosting(result.thread));
  } else {
    // Output formatted display
    console.log(threadWriter.formatForDisplay(result.thread));
  }

  // Show stats
  console.log(chalk.gray('\n' + '='.repeat(50)));
  console.log(chalk.cyan('\n📊 Stats:'));
  console.log(`   Trend: ${result.trend.title}`);
  console.log(`   Category: ${result.trend.category}`);
  console.log(`   Viral Score: ${result.trend.score}/100`);
  console.log(`   Tweets: ${result.thread.totalTweets}`);
  console.log(`   Est. Engagement: ${result.thread.estimatedEngagement}`);
  console.log(`   Generation Time: ${(result.executionTimeMs / 1000).toFixed(2)}s`);

  if (result.publishResult?.success) {
    console.log(chalk.green(`\n✅ Published to Twitter!`));
    console.log(`   Thread ID: ${result.publishResult.threadId}`);
  }

  console.log(chalk.green('\n✨ Done!\n'));
}

main().catch(console.error);
