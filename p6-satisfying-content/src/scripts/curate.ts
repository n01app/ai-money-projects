/**
 * Curate content from Reddit
 * Usage: npm run curate
 */

import { redditCurator } from '../curator/reddit-curator';
import { logger } from '../utils/logger';

async function main() {
  logger.info('🔍 Starting Reddit curation...');

  try {
    const content = await redditCurator.curatePosts();

    logger.info(`\n📊 Curation Results:`);
    logger.info(`Total posts found: ${content.length}`);
    logger.info('\nTop posts:');

    content.slice(0, 10).forEach((item, index) => {
      console.log(`
${index + 1}. r/${item.redditPost.subreddit}
   Title: ${item.redditPost.title.slice(0, 60)}...
   Score: ${item.redditPost.score} | Comments: ${item.redditPost.numComments}
   URL: ${item.redditPost.permalink}
   Duration: ${item.redditPost.duration || 'N/A'}s
`);
    });

    // Group by subreddit
    const bySubreddit = content.reduce((acc, item) => {
      const sub = item.redditPost.subreddit;
      acc[sub] = (acc[sub] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    logger.info('\n📈 Posts by subreddit:');
    Object.entries(bySubreddit)
      .sort((a, b) => b[1] - a[1])
      .forEach(([sub, count]) => {
        console.log(`  r/${sub}: ${count} posts`);
      });

  } catch (error) {
    logger.error('Curation failed:', error);
    process.exit(1);
  }
}

main();
