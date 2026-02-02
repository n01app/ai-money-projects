/**
 * Process downloaded videos
 * Usage: npm run process
 */

import fs from 'fs/promises';
import path from 'path';
import { videoProcessor } from '../processor/video-processor';
import { config } from '../config';
import { logger } from '../utils/logger';

async function main() {
  logger.info('🎬 Starting video processing...');

  try {
    await videoProcessor.init();

    // Get all downloaded videos
    const downloadsDir = config.directories.downloads;
    const files = await fs.readdir(downloadsDir);
    const videoFiles = files.filter(f => f.endsWith('.mp4'));

    if (videoFiles.length === 0) {
      logger.info('No videos found to process in downloads folder.');
      logger.info(`Download folder: ${downloadsDir}`);
      return;
    }

    logger.info(`Found ${videoFiles.length} videos to process`);

    const items = videoFiles.map(file => ({
      inputPath: path.join(downloadsDir, file),
      contentId: path.basename(file, '.mp4'),
    }));

    // Process in batches
    const results = await videoProcessor.processBatch(items, 2);

    // Summary
    let successful = 0;
    let failed = 0;

    results.forEach((result, contentId) => {
      if (result.success) {
        successful++;
        logger.info(`✅ ${contentId}: ${result.metadata?.resolution} | ${result.metadata?.duration?.toFixed(1)}s`);
      } else {
        failed++;
        logger.error(`❌ ${contentId}: ${result.error}`);
      }
    });

    logger.info(`\n📊 Processing complete: ${successful} successful, ${failed} failed`);

  } catch (error) {
    logger.error('Processing failed:', error);
    process.exit(1);
  }
}

main();
