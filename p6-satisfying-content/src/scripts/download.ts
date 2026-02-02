/**
 * Download curated videos
 * Usage: npm run download (add to package.json if needed)
 */

import { redditCurator } from '../curator/reddit-curator';
import { videoDownloader } from '../downloader/video-downloader';
import { logger } from '../utils/logger';

async function main() {
  const limit = parseInt(process.argv[2] || '5');
  
  logger.info(`📥 Starting video download (limit: ${limit})...`);

  try {
    // Curate content first
    logger.info('Curating content from Reddit...');
    const content = await redditCurator.curatePosts(limit);

    if (content.length === 0) {
      logger.info('No content found to download.');
      return;
    }

    logger.info(`Found ${content.length} posts, starting download...`);

    // Download videos
    const results = await videoDownloader.downloadBatch(content, 3);

    // Summary
    let successful = 0;
    let failed = 0;
    let totalSize = 0;

    results.forEach((result, contentId) => {
      if (result.success) {
        successful++;
        totalSize += result.fileSize || 0;
        logger.info(`✅ Downloaded: ${contentId} (${formatBytes(result.fileSize || 0)})`);
      } else {
        failed++;
        logger.error(`❌ Failed: ${contentId} - ${result.error}`);
      }
    });

    logger.info(`
📊 Download Summary:
   Successful: ${successful}
   Failed: ${failed}
   Total size: ${formatBytes(totalSize)}
`);

  } catch (error) {
    logger.error('Download failed:', error);
    process.exit(1);
  }
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

main();
