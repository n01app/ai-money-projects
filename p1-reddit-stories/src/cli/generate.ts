#!/usr/bin/env tsx
/**
 * CLI: Generate Script from Story
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { scrapeSubreddit, getTopStories } from '../scraper/index.js';
import { generateScript, enhanceScript, generateShortVersion } from '../processor/index.js';
import { config } from '../config/index.js';
import { saveJson, loadJson, initializeDirectories } from '../utils/index.js';
import path from 'path';
import type { ProcessedStory } from '../types/index.js';

const program = new Command();

program
  .name('generate')
  .description('Generate narration scripts from Reddit stories')
  .option('-i, --input <path>', 'Input story JSON file')
  .option('-s, --subreddit <name>', 'Fetch fresh story from subreddit', 'AmItheAsshole')
  .option('-e, --enhance', 'Enhance script for better engagement')
  .option('--short', 'Generate short version (<60s)')
  .option('-o, --output <path>', 'Output directory')
  .action(async (options) => {
    console.log(chalk.blue('\n🎬 Script Generator\n'));
    
    await initializeDirectories();
    
    try {
      let story: ProcessedStory;
      
      if (options.input) {
        // Load story from file
        console.log(chalk.cyan(`Loading story from: ${options.input}`));
        const data = await loadJson<{ stories: ProcessedStory[] }>(options.input);
        story = data.stories[0];
        
        if (!story) {
          console.log(chalk.red('No story found in input file'));
          process.exit(1);
        }
      } else {
        // Fetch fresh story
        console.log(chalk.cyan(`Fetching story from r/${options.subreddit}...`));
        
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
      
      console.log(chalk.white(`\nStory: ${story.originalPost.title.slice(0, 60)}...`));
      console.log(chalk.gray(`Words: ${story.wordCount} | ~${story.estimatedDuration}s\n`));
      
      // Generate script
      console.log(chalk.cyan('Generating narration script with GPT-4...'));
      let script = await generateScript(story);
      
      // Enhance if requested
      if (options.enhance) {
        console.log(chalk.cyan('Enhancing script...'));
        script = await enhanceScript(script);
      }
      
      // Generate short version if requested
      if (options.short) {
        console.log(chalk.cyan('Generating short version...'));
        script = await generateShortVersion(script);
      }
      
      // Display script
      console.log(chalk.green('\n✓ Script Generated:\n'));
      console.log(chalk.yellow('HOOK:'));
      console.log(script.hook);
      console.log(chalk.yellow('\nINTRODUCTION:'));
      console.log(script.introduction);
      console.log(chalk.yellow('\nBODY:'));
      script.body.forEach(p => console.log(`${p}\n`));
      console.log(chalk.yellow('CLIMAX:'));
      console.log(script.climax);
      console.log(chalk.yellow('\nCONCLUSION:'));
      console.log(script.conclusion);
      console.log(chalk.yellow('\nCALL TO ACTION:'));
      console.log(script.callToAction);
      
      console.log(chalk.gray(`\nEstimated duration: ${script.estimatedDuration}s`));
      
      // Save script
      const outputDir = options.output || path.join(config.paths.output, 'scripts');
      const outputPath = path.join(outputDir, `${story.id}_script.json`);
      await saveJson(outputPath, script);
      
      console.log(chalk.green(`\nScript saved to: ${outputPath}`));
      
    } catch (error) {
      console.error(chalk.red('Error:'), error);
      process.exit(1);
    }
  });

program.parse();
