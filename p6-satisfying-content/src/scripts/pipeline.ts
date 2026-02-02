/**
 * Run the full content pipeline
 * Usage: npm run pipeline
 */

import { contentScheduler } from '../scheduler/content-scheduler';
import { logger } from '../utils/logger';

async function main() {
  logger.info('🚀 Starting full content pipeline...');
  logger.info('This will: Curate → Download → Process → Export\n');

  try {
    await contentScheduler.init();

    const results = await contentScheduler.runPipeline({
      addMusic: false, // Set to true if you have music files
      platforms: ['tiktok', 'instagram', 'youtube-shorts'],
    });

    // Print results summary
    logger.info('\n' + '='.repeat(50));
    logger.info('📊 Pipeline Results');
    logger.info('='.repeat(50));

    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);

    logger.info(`\nTotal processed: ${results.length}`);
    logger.info(`✅ Successful: ${successful.length}`);
    logger.info(`❌ Failed: ${failed.length}`);

    if (successful.length > 0) {
      logger.info('\n✅ Successfully processed:');
      successful.forEach(result => {
        const { content, exportedFiles, duration } = result;
        console.log(`
  📹 ${content.redditPost.title.slice(0, 50)}...
     Source: r/${content.redditPost.subreddit}
     Duration: ${content.metadata.processedDuration?.toFixed(1)}s
     Processing time: ${duration.toFixed(2)}s
     Exports: ${Array.from(exportedFiles.keys()).join(', ')}
`);
      });
    }

    if (failed.length > 0) {
      logger.info('\n❌ Failed items:');
      failed.forEach(result => {
        console.log(`
  📹 ${result.content.redditPost.title.slice(0, 50)}...
     Error: ${result.errors.join(', ')}
`);
      });
    }

    // Print export locations
    logger.info('\n📁 Export locations:');
    console.log(`
  TikTok:         ./output/exports/tiktok/
  Instagram:      ./output/exports/instagram/
  YouTube Shorts: ./output/exports/youtube-shorts/
`);

  } catch (error) {
    logger.error('Pipeline failed:', error);
    process.exit(1);
  }
}

main();
