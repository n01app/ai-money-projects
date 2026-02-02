/**
 * P6: Satisfying Content Generator
 * 
 * Curate satisfying content from Reddit and process for social media platforms.
 * Supports TikTok, Instagram Reels, and YouTube Shorts (9:16 vertical format).
 */

export { RedditCurator, redditCurator } from './curator';
export { VideoDownloader, videoDownloader } from './downloader';
export { VideoProcessor, videoProcessor, MusicLibrary, musicLibrary } from './processor';
export { ContentScheduler, contentScheduler } from './scheduler';
export { config } from './config';
export * from './types';

import { contentScheduler } from './scheduler/content-scheduler';
import { logger } from './utils/logger';

/**
 * Main entry point - Run the scheduler
 */
async function main() {
  logger.info('🎬 Satisfying Content Generator starting...');

  try {
    // Initialize scheduler
    await contentScheduler.init();

    // Check for command line arguments
    const args = process.argv.slice(2);

    if (args.includes('--run-once')) {
      // Run pipeline once
      logger.info('Running pipeline once...');
      const results = await contentScheduler.runPipeline();
      
      logger.info(`Pipeline complete. Processed ${results.length} items.`);
      
      const successful = results.filter(r => r.success).length;
      const failed = results.length - successful;
      
      logger.info(`Results: ${successful} successful, ${failed} failed`);
      
      process.exit(0);
    } else if (args.includes('--schedule')) {
      // Start scheduler
      contentScheduler.start();
      logger.info('Scheduler started. Press Ctrl+C to stop.');

      // Handle graceful shutdown
      process.on('SIGINT', () => {
        logger.info('Shutting down...');
        contentScheduler.stop();
        process.exit(0);
      });
    } else {
      // Print help
      console.log(`
🎬 Satisfying Content Generator

Usage:
  npm run dev -- --run-once    Run the pipeline once
  npm run dev -- --schedule    Start the scheduler

Or use individual commands:
  npm run curate              Curate content only
  npm run process             Process downloaded content
  npm run pipeline            Run full pipeline once

Environment:
  Copy .env.example to .env and configure your Reddit API credentials.

For more information, see README.md
      `);
    }
  } catch (error) {
    logger.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}
