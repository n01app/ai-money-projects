#!/usr/bin/env tsx
/**
 * CLI: Run Full Automated Pipeline
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { runFullPipeline, testPipeline } from '../pipeline/index.js';
import { config } from '../config/index.js';

const program = new Command();

program
  .name('full-pipeline')
  .description('Run the full automated Reddit story to video pipeline')
  .option('-n, --count <number>', 'Number of stories to process', String(config.pipeline.maxStoriesPerRun))
  .option('-f, --format <type>', 'Video format: shorts or standard', 'shorts')
  .option('-t, --test', 'Run test pipeline with single story')
  .option('-s, --subreddit <name>', 'Subreddit for test mode', 'AmItheAsshole')
  .action(async (options) => {
    console.log(chalk.blue.bold('\n' + '='.repeat(50)));
    console.log(chalk.blue.bold('   Reddit Story Video Pipeline'));
    console.log(chalk.blue.bold('='.repeat(50) + '\n'));
    
    try {
      if (options.test) {
        // Test mode - single story
        console.log(chalk.yellow('🧪 Running test pipeline...\n'));
        
        const result = await testPipeline(options.subreddit);
        
        if (result?.success) {
          console.log(chalk.green('\n✓ Test completed successfully!'));
          console.log(chalk.gray(`  Video: ${result.video?.filePath}`));
        } else {
          console.log(chalk.red('\n✗ Test failed'));
          console.log(chalk.red(`  Error: ${result?.error}`));
        }
        
      } else {
        // Full pipeline
        const count = parseInt(options.count, 10);
        console.log(chalk.cyan(`Processing ${count} stories in ${options.format} format...\n`));
        
        const results = await runFullPipeline({
          maxStories: count,
          format: options.format as 'shorts' | 'standard',
        });
        
        // Summary
        const successful = results.filter(r => r.success);
        const failed = results.filter(r => !r.success);
        
        console.log(chalk.blue.bold('\n' + '='.repeat(50)));
        console.log(chalk.blue.bold('   Summary'));
        console.log(chalk.blue.bold('='.repeat(50)));
        
        console.log(chalk.green(`\n✓ Successful: ${successful.length}`));
        successful.forEach(r => {
          console.log(chalk.gray(`  - ${r.storyId}: ${r.video?.filePath || 'no video'}`));
        });
        
        if (failed.length > 0) {
          console.log(chalk.red(`\n✗ Failed: ${failed.length}`));
          failed.forEach(r => {
            console.log(chalk.gray(`  - ${r.storyId}: ${r.error}`));
          });
        }
        
        const totalDuration = results.reduce((sum, r) => sum + r.duration, 0);
        console.log(chalk.gray(`\nTotal time: ${(totalDuration / 60).toFixed(1)} minutes`));
      }
      
    } catch (error) {
      console.error(chalk.red('\nFatal error:'), error);
      process.exit(1);
    }
  });

program.parse();
