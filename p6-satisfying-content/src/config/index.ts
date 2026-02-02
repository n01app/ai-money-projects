import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';

// Load environment variables
dotenvConfig();

// Environment Schema
const envSchema = z.object({
  // Reddit
  REDDIT_CLIENT_ID: z.string().min(1),
  REDDIT_CLIENT_SECRET: z.string().min(1),
  REDDIT_USERNAME: z.string().min(1),
  REDDIT_PASSWORD: z.string().min(1),
  REDDIT_USER_AGENT: z.string().default('SatisfyingContentBot/1.0.0'),
  
  // Directories
  OUTPUT_DIR: z.string().default('./output'),
  TEMP_DIR: z.string().default('./temp'),
  
  // Video Settings
  MAX_VIDEO_DURATION: z.coerce.number().default(60),
  MIN_VIDEO_DURATION: z.coerce.number().default(10),
  TARGET_RESOLUTION: z.string().default('1080x1920'),
  
  // Content Settings
  POSTS_PER_SUBREDDIT: z.coerce.number().default(10),
  MIN_UPVOTES: z.coerce.number().default(1000),
  MAX_POSTS_PER_RUN: z.coerce.number().default(20),
  
  // Scheduling
  CRON_SCHEDULE: z.string().default('0 */6 * * *'),
  
  // Music
  MUSIC_LIBRARY_PATH: z.string().optional(),
});

// Parse and validate environment
function loadConfig() {
  const parsed = envSchema.safeParse(process.env);
  
  if (!parsed.success) {
    console.error('❌ Invalid environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    
    // Return defaults for development (will fail on Reddit API calls)
    return {
      reddit: {
        clientId: process.env.REDDIT_CLIENT_ID || '',
        clientSecret: process.env.REDDIT_CLIENT_SECRET || '',
        username: process.env.REDDIT_USERNAME || '',
        password: process.env.REDDIT_PASSWORD || '',
        userAgent: 'SatisfyingContentBot/1.0.0',
      },
      directories: {
        output: path.resolve('./output'),
        temp: path.resolve('./temp'),
        downloads: path.resolve('./output/downloads'),
        processed: path.resolve('./output/processed'),
        exports: path.resolve('./output/exports'),
      },
      video: {
        maxDuration: 60,
        minDuration: 10,
        targetWidth: 1080,
        targetHeight: 1920,
        targetFps: 30,
      },
      content: {
        postsPerSubreddit: 10,
        minUpvotes: 1000,
        maxPostsPerRun: 20,
      },
      schedule: {
        cronExpression: '0 */6 * * *',
      },
      music: {
        libraryPath: path.resolve('./assets/music'),
      },
    };
  }
  
  const env = parsed.data;
  const [width, height] = env.TARGET_RESOLUTION.split('x').map(Number);
  
  return {
    reddit: {
      clientId: env.REDDIT_CLIENT_ID,
      clientSecret: env.REDDIT_CLIENT_SECRET,
      username: env.REDDIT_USERNAME,
      password: env.REDDIT_PASSWORD,
      userAgent: env.REDDIT_USER_AGENT,
    },
    directories: {
      output: path.resolve(env.OUTPUT_DIR),
      temp: path.resolve(env.TEMP_DIR),
      downloads: path.resolve(env.OUTPUT_DIR, 'downloads'),
      processed: path.resolve(env.OUTPUT_DIR, 'processed'),
      exports: path.resolve(env.OUTPUT_DIR, 'exports'),
    },
    video: {
      maxDuration: env.MAX_VIDEO_DURATION,
      minDuration: env.MIN_VIDEO_DURATION,
      targetWidth: width || 1080,
      targetHeight: height || 1920,
      targetFps: 30,
    },
    content: {
      postsPerSubreddit: env.POSTS_PER_SUBREDDIT,
      minUpvotes: env.MIN_UPVOTES,
      maxPostsPerRun: env.MAX_POSTS_PER_RUN,
    },
    schedule: {
      cronExpression: env.CRON_SCHEDULE,
    },
    music: {
      libraryPath: env.MUSIC_LIBRARY_PATH 
        ? path.resolve(env.MUSIC_LIBRARY_PATH)
        : path.resolve('./assets/music'),
    },
  };
}

export const config = loadConfig();

export type Config = typeof config;
