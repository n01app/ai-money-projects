#!/usr/bin/env tsx
/**
 * CLI: Process Single Story Through Pipeline
 */

import { Command } from 'commander';
import chalk from 'chalk';
import cliProgress from 'cli-progress';
import { scrapeSubreddit } from '../scraper/index.js';
import { processStory } from '../pipeline/index.js';
import { config } from '../config/index.js';
import { initializeDirectories, loadJson } from '../utils/index.js';
import type { ProcessedStory } from '../types/index.js';

const program = new Command();

program
  .name('process-story')
  .description('Process a single story through the full pipeline')
  .option('-i, --input <path>', 'Input story JSON file')
  .option('-s, --subreddit <name>', 'Fetch story from subreddit', 'AmItheAsshole')
  .option('-f, --format <type>', 'Video format: shorts or standard', 'shorts')
  .option('-b, --background <path>', 'Background video path')
  .option('-m, --music <path>', 'Background music path')
  .option('--skip-video', 'Skip video rendering (script + audio only)')
  .action(async (options) => {
    console.log(chalk.blue('\n🎥 Reddit Story Pipeline\n'));
    
    await initializeDirectories();
    
    // Progress bar
    const progressBar = new cliProgress.SingleBar({
      format: chalk.cyan('{bar}') + ' | {percentage}% | {step}',
      barCompleteChar: '█',
      barIncompleteChar: '░',
      hideCursor: true,
    });
    
    try {
      let story: ProcessedStory;
      
      // Get story
      if (options.input) {
        console.log(chalk.cyan(`Loading from: ${options.input}\n`));
        const data = await loadJson<{ stories: ProcessedStory[] }>(options.input);
        story = data.stories[0];
      } else {
        console.log(chalk.cyan(`Fetching from r/${options.subreddit}...\n`));
        
        const subredditConfig = config.subreddits.find(
          s => s.name.toLowerCase() === options.subreddit.toLowerCase()
        );
        
        if (!subredditConfig) {
          console.log(chalk.red(`Subreddit not configured: ${options.subreddit}`));
          process.exit(1);
        }
        
        const stories = await scrapeSubreddit(subredditConfig, 5);
        if (stories.length === 0) {
          console.log(chalk.red('No stories found'));
          process.exit(1);
        }
        
        story = stories[0];
      }
      
      // Display story info
      console.log(chalk.white(`Story: ${story.originalPost.title.slice(0, 50)}...`));
      console.log(chalk.gray(`r/${story.originalPost.subreddit} | ${story.wordCount} words | ~${story.estimatedDuration}s`));
      console.log();
      
      // Process story
      console.log(chalk.cyan('Processing...\n'));
      
      const result = await processStory(story, {
        format: options.format as 'shorts' | 'standard',
        backgroundPath: options.background,
        musicPath: options.music,
        skipVideo: options.skipVideo,
      });
      
      // Display results
      console.log();
      
      if (result.success) {
        console.log(chalk.green('✓ Pipeline completed successfully!\n'));
        
        if (result.script) {
          console.log(chalk.white('Script:'));
          console.log(chalk.gray(`  ID: ${result.script.id}`));
          console.log(chalk.gray(`  Duration: ${result.script.estimatedDuration}s`));
        }
        
        if (result.audio) {
          console.log(chalk.white('Audio:'));
          console.log(chalk.gray(`  Path: ${result.audio.filePath}`));
          console.log(chalk.gray(`  Duration: ${result.audio.duration}s`));
        }
        
        if (result.video) {
          console.log(chalk.white('Video:'));
          console.log(chalk.gray(`  Path: ${result.video.filePath}`));
          console.log(chalk.gray(`  Size: ${(result.video.fileSize / 1024 / 1024).toFixed(2)} MB`));
        }
        
        console.log(chalk.gray(`\nTotal time: ${result.duration.toFixed(1)}s`));
        
      } else {
        console.log(chalk.red('✗ Pipeline failed'));
        console.log(chalk.red(`Error: ${result.error}`));
      }
      
    } catch (error) {
      console.error(chalk.red('\nError:'), error);
      process.exit(1);
    }
  });

program.parse();
