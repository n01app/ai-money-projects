#!/usr/bin/env tsx
/**
 * CLI: Scrape Reddit Stories
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { scrapeSubreddit, scrapeAllSubreddits, getTopStories } from '../scraper/index.js';
import { config, getEnabledSubreddits } from '../config/index.js';
import { saveJson, initializeDirectories } from '../utils/index.js';
import path from 'path';

const program = new Command();

program
  .name('scrape')
  .description('Scrape Reddit stories from configured subreddits')
  .option('-s, --subreddit <name>', 'Scrape specific subreddit')
  .option('-n, --count <number>', 'Number of stories to fetch', '10')
  .option('-a, --all', 'Scrape all enabled subreddits')
  .option('-o, --output <path>', 'Output file path')
  .option('-v, --verbose', 'Verbose output')
  .action(async (options) => {
    console.log(chalk.blue('\n📖 Reddit Story Scraper\n'));
    
    await initializeDirectories();
    
    try {
      const count = parseInt(options.count, 10);
      let stories;
      
      if (options.subreddit) {
        // Scrape specific subreddit
        const subredditConfig = config.subreddits.find(
          s => s.name.toLowerCase() === options.subreddit.toLowerCase()
        );
        
        if (!subredditConfig) {
          console.log(chalk.red(`Subreddit r/${options.subreddit} not configured`));
          console.log(chalk.gray('Available subreddits:'));
          config.subreddits.forEach(s => {
            console.log(chalk.gray(`  - r/${s.name} ${s.enabled ? '✓' : '✗'}`));
          });
          process.exit(1);
        }
        
        console.log(chalk.cyan(`Scraping r/${options.subreddit}...`));
        stories = await scrapeSubreddit(subredditConfig, count * 2);
        stories = stories.slice(0, count);
        
      } else if (options.all) {
        // Scrape all enabled subreddits
        const enabled = getEnabledSubreddits();
        console.log(chalk.cyan(`Scraping ${enabled.length} subreddits...`));
        enabled.forEach(s => console.log(chalk.gray(`  - r/${s.name}`)));
        console.log();
        
        stories = await scrapeAllSubreddits(count);
        
      } else {
        // Get top stories
        console.log(chalk.cyan(`Getting top ${count} stories...`));
        stories = await getTopStories(count);
      }
      
      // Display results
      console.log(chalk.green(`\n✓ Found ${stories.length} stories:\n`));
      
      stories.forEach((story, i) => {
        const post = story.originalPost;
        console.log(chalk.white(`${i + 1}. [r/${post.subreddit}] ${post.title.slice(0, 60)}...`));
        console.log(chalk.gray(`   Score: ${post.score} | Comments: ${post.numComments} | Words: ${story.wordCount} | ~${story.estimatedDuration}s`));
        if (options.verbose) {
          console.log(chalk.gray(`   URL: ${post.permalink}`));
        }
        console.log();
      });
      
      // Save to file
      const outputPath = options.output || path.join(config.paths.output, 'scraped_stories.json');
      await saveJson(outputPath, {
        timestamp: new Date().toISOString(),
        count: stories.length,
        stories: stories.map(s => ({
          id: s.id,
          subreddit: s.originalPost.subreddit,
          title: s.originalPost.title,
          score: s.originalPost.score,
          comments: s.originalPost.numComments,
          wordCount: s.wordCount,
          estimatedDuration: s.estimatedDuration,
          url: s.originalPost.permalink,
        })),
      });
      
      console.log(chalk.green(`Saved to: ${outputPath}`));
      
    } catch (error) {
      console.error(chalk.red('Error:'), error);
      process.exit(1);
    }
  });

program.parse();
