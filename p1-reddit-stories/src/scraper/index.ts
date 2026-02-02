/**
 * Reddit Scraper Module Exports
 */

export { getRedditClient, closeRedditClient } from './reddit-client.js';
export { 
  scrapeSubreddit, 
  scrapeAllSubreddits, 
  getTopStories,
  cleanStoryText,
  getWordCount,
  estimateDuration,
} from './scraper.js';
