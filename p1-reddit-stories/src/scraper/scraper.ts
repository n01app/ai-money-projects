/**
 * Reddit Story Scraper
 * Fetches and filters stories from target subreddits
 */

import type { Submission } from 'snoowrap';
import { getRedditClient } from './reddit-client.js';
import { config, getEnabledSubreddits } from '../config/index.js';
import { logger } from '../utils/logger.js';
import type { RedditPost, SubredditConfig, ProcessedStory } from '../types/index.js';

/**
 * Convert Snoowrap Submission to our RedditPost type
 */
function submissionToPost(submission: Submission): RedditPost {
  return {
    id: submission.id,
    title: submission.title,
    selftext: submission.selftext,
    author: submission.author?.name || '[deleted]',
    subreddit: submission.subreddit?.display_name || '',
    score: submission.score,
    upvoteRatio: submission.upvote_ratio,
    numComments: submission.num_comments,
    permalink: `https://reddit.com${submission.permalink}`,
    url: submission.url,
    createdUtc: submission.created_utc,
    isNsfw: submission.over_18,
    flair: submission.link_flair_text || undefined,
  };
}

/**
 * Check if a post meets the minimum requirements
 */
function meetsRequirements(post: RedditPost, subredditConfig: SubredditConfig): boolean {
  // Check score
  if (post.score < subredditConfig.minScore) {
    return false;
  }

  // Check comments
  if (post.numComments < subredditConfig.minComments) {
    return false;
  }

  // Check age
  const ageHours = (Date.now() / 1000 - post.createdUtc) / 3600;
  if (ageHours > subredditConfig.maxAgeHours) {
    return false;
  }

  // Check excluded flairs
  if (post.flair && subredditConfig.excludeFlairs.includes(post.flair)) {
    return false;
  }

  // Check if post has actual content (not just a link or image)
  if (!post.selftext || post.selftext.length < 100) {
    return false;
  }

  // Check for deleted or removed content
  if (post.selftext === '[deleted]' || post.selftext === '[removed]') {
    return false;
  }

  // Skip NSFW content
  if (post.isNsfw) {
    return false;
  }

  return true;
}

/**
 * Calculate engagement score for ranking
 */
function calculateEngagementScore(post: RedditPost): number {
  const upvoteWeight = 1;
  const commentWeight = 2;
  const ratioWeight = 100;
  
  return (
    post.score * upvoteWeight +
    post.numComments * commentWeight +
    post.upvoteRatio * ratioWeight
  );
}

/**
 * Clean and normalize story text
 */
function cleanStoryText(text: string): string {
  let cleaned = text
    // Remove Reddit formatting
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    // Remove markdown links but keep text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove image/video links
    .replace(/!\[.*?\]\(.*?\)/g, '')
    // Remove bold/italic but keep text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    // Remove headers
    .replace(/^#{1,6}\s+/gm, '')
    // Remove horizontal rules
    .replace(/^[-*_]{3,}$/gm, '')
    // Remove blockquotes indicator but keep text
    .replace(/^>\s*/gm, '')
    // Remove code blocks
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    // Remove Reddit-specific formatting
    .replace(/^Edit:.*$/gim, '')
    .replace(/^Update:.*$/gim, '')
    .replace(/^TL;DR:?.*$/gim, '')
    .replace(/^TLDR:?.*$/gim, '')
    // Remove excessive whitespace
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

  return cleaned;
}

/**
 * Calculate word count
 */
function getWordCount(text: string): number {
  return text.split(/\s+/).filter(word => word.length > 0).length;
}

/**
 * Estimate reading/speaking duration in seconds (150 WPM average)
 */
function estimateDuration(wordCount: number): number {
  const wordsPerMinute = 150;
  return Math.ceil((wordCount / wordsPerMinute) * 60);
}

/**
 * Calculate simple readability score (Flesch-Kincaid simplified)
 */
function calculateReadability(text: string): number {
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const syllables = words.reduce((count, word) => {
    return count + countSyllables(word);
  }, 0);

  if (sentences.length === 0 || words.length === 0) return 0;

  const avgSentenceLength = words.length / sentences.length;
  const avgSyllablesPerWord = syllables / words.length;

  // Flesch Reading Ease (higher = easier to read)
  const score = 206.835 - (1.015 * avgSentenceLength) - (84.6 * avgSyllablesPerWord);
  return Math.max(0, Math.min(100, score));
}

function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, '');
  if (word.length <= 3) return 1;
  
  const vowels = 'aeiouy';
  let count = 0;
  let prevWasVowel = false;
  
  for (const char of word) {
    const isVowel = vowels.includes(char);
    if (isVowel && !prevWasVowel) count++;
    prevWasVowel = isVowel;
  }
  
  // Adjust for silent 'e'
  if (word.endsWith('e') && count > 1) count--;
  
  return Math.max(1, count);
}

/**
 * Process a Reddit post into a ProcessedStory
 */
function processPost(post: RedditPost): ProcessedStory {
  const cleanedText = cleanStoryText(post.selftext);
  const wordCount = getWordCount(cleanedText);
  
  return {
    id: post.id,
    originalPost: post,
    cleanedText,
    wordCount,
    estimatedDuration: estimateDuration(wordCount),
    readabilityScore: calculateReadability(cleanedText),
  };
}

/**
 * Scrape stories from a single subreddit
 */
export async function scrapeSubreddit(
  subredditConfig: SubredditConfig,
  limit: number = 25
): Promise<ProcessedStory[]> {
  const reddit = getRedditClient();
  const { name } = subredditConfig;
  
  logger.info(`Scraping r/${name}...`);
  
  try {
    const subreddit = reddit.getSubreddit(name);
    const posts = await subreddit.getHot({ limit });
    
    const stories: ProcessedStory[] = [];
    
    for (const submission of posts) {
      const post = submissionToPost(submission);
      
      if (!meetsRequirements(post, subredditConfig)) {
        continue;
      }
      
      const processed = processPost(post);
      
      // Check word count limits
      if (processed.wordCount < config.pipeline.minWordCount) {
        logger.debug(`Skipping ${post.id}: too short (${processed.wordCount} words)`);
        continue;
      }
      
      if (processed.wordCount > config.pipeline.maxWordCount) {
        logger.debug(`Skipping ${post.id}: too long (${processed.wordCount} words)`);
        continue;
      }
      
      // Check duration limits
      const { min, max } = config.pipeline.targetDuration;
      if (processed.estimatedDuration < min || processed.estimatedDuration > max) {
        logger.debug(`Skipping ${post.id}: duration out of range (${processed.estimatedDuration}s)`);
        continue;
      }
      
      stories.push(processed);
    }
    
    // Sort by engagement score
    stories.sort((a, b) => 
      calculateEngagementScore(b.originalPost) - calculateEngagementScore(a.originalPost)
    );
    
    logger.info(`Found ${stories.length} suitable stories in r/${name}`);
    return stories;
    
  } catch (error) {
    logger.error(`Error scraping r/${name}:`, error);
    throw error;
  }
}

/**
 * Scrape stories from all enabled subreddits
 */
export async function scrapeAllSubreddits(
  maxPerSubreddit: number = 10
): Promise<ProcessedStory[]> {
  const subreddits = getEnabledSubreddits();
  const allStories: ProcessedStory[] = [];
  
  logger.info(`Scraping ${subreddits.length} subreddits...`);
  
  for (const subredditConfig of subreddits) {
    try {
      const stories = await scrapeSubreddit(subredditConfig, maxPerSubreddit * 3);
      allStories.push(...stories.slice(0, maxPerSubreddit));
      
      // Rate limiting delay between subreddits
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      logger.error(`Failed to scrape r/${subredditConfig.name}, continuing...`);
    }
  }
  
  // Final sort by engagement across all subreddits
  allStories.sort((a, b) => 
    calculateEngagementScore(b.originalPost) - calculateEngagementScore(a.originalPost)
  );
  
  logger.info(`Total stories collected: ${allStories.length}`);
  return allStories;
}

/**
 * Get top N stories ready for processing
 */
export async function getTopStories(count: number = 5): Promise<ProcessedStory[]> {
  const stories = await scrapeAllSubreddits(count * 2);
  return stories.slice(0, count);
}

export { cleanStoryText, getWordCount, estimateDuration };
