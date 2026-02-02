/**
 * Reddit API Client using Snoowrap
 * Handles authentication and rate limiting
 */

import Snoowrap from 'snoowrap';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

let redditClient: Snoowrap | null = null;

export function getRedditClient(): Snoowrap {
  if (redditClient) {
    return redditClient;
  }

  const { clientId, clientSecret, username, password, userAgent } = config.reddit;

  if (!clientId || !clientSecret) {
    throw new Error('Reddit API credentials not configured. Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET in .env');
  }

  logger.info('Initializing Reddit client...');

  redditClient = new Snoowrap({
    userAgent,
    clientId,
    clientSecret,
    username: username || undefined,
    password: password || undefined,
  });

  // Configure rate limiting
  redditClient.config({
    requestDelay: config.rateLimits.reddit.delayBetweenRequests,
    continueAfterRatelimitError: true,
    retryErrorCodes: [502, 503, 504, 522],
    maxRetryAttempts: 3,
  });

  logger.info('Reddit client initialized successfully');
  return redditClient;
}

export function closeRedditClient(): void {
  redditClient = null;
  logger.info('Reddit client closed');
}
