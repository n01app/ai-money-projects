/**
 * Shared Configuration for AI Money Projects
 * 
 * Loads credentials from master .env (../../.env or ../.env or ./.env)
 */

import dotenv from 'dotenv';
import { resolve } from 'path';

// Load .env from multiple possible locations
dotenv.config({ path: resolve(process.cwd(), '../../.env') });   // vibe-ai/.env
dotenv.config({ path: resolve(process.cwd(), '../.env') });      // parent
dotenv.config();                                                    // local

export const config = {
  // OpenAI
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    model: 'gpt-4-turbo-preview',
    whisperModel: 'whisper-1',
  },

  // ElevenLabs TTS
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY || '',
    voiceId: process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM',
    model: 'eleven_multilingual_v2',
  },

  // Pexels (Stock Photos & Videos)
  pexels: {
    apiKey: process.env.PEXELS_API_KEY || '',
  },

  // Reddit
  reddit: {
    clientId: process.env.REDDIT_CLIENT_ID || '',
    clientSecret: process.env.REDDIT_CLIENT_SECRET || '',
    username: process.env.REDDIT_USERNAME || '',
    password: process.env.REDDIT_PASSWORD || '',
    userAgent: 'AI-Money-Bot/1.0',
  },

  // Twitter/X
  twitter: {
    apiKey: process.env.TWITTER_API_KEY || '',
    apiSecret: process.env.TWITTER_API_SECRET || '',
    accessToken: process.env.TWITTER_ACCESS_TOKEN || '',
    accessSecret: process.env.TWITTER_ACCESS_SECRET || '',
    bearerToken: process.env.TWITTER_BEARER_TOKEN || '',
  },

  // YouTube (OAuth 2.0 + API)
  youtube: {
    clientId: process.env.YOUTUBE_CLIENT_ID || '',
    clientSecret: process.env.YOUTUBE_CLIENT_SECRET || '',
    refreshToken: process.env.YOUTUBE_REFRESH_TOKEN || '',
    apiKey: process.env.YOUTUBE_API_KEY || '',
    // Backup account
    clientId2: process.env.YOUTUBE_CLIENT_ID_2 || '',
    clientSecret2: process.env.YOUTUBE_CLIENT_SECRET_2 || '',
  },

  // TikTok (Content Posting API)
  tiktok: {
    clientKey: process.env.TIKTOK_CLIENT_KEY || '',
    clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
    accessToken: process.env.TIKTOK_ACCESS_TOKEN || '',
    openId: process.env.TIKTOK_OPEN_ID || '',
    refreshToken: process.env.TIKTOK_REFRESH_TOKEN || '',
  },

  // Instagram (Graph API -- requires Meta Business setup)
  instagram: {
    accessToken: process.env.INSTAGRAM_ACCESS_TOKEN || '',
    businessAccountId: process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || '',
  },

  // Storage
  storage: {
    bucket: process.env.S3_BUCKET || '',
    accessKey: process.env.S3_ACCESS_KEY || '',
    secretKey: process.env.S3_SECRET_KEY || '',
    endpoint: process.env.S3_ENDPOINT || '',
  },

  // Database
  database: {
    url: process.env.DATABASE_URL || '',
  },

  // Paths
  paths: {
    output: './output',
    temp: './temp',
    assets: './assets',
  },
};

/** Check which platforms have credentials configured */
export function getAvailablePlatforms(): string[] {
  const platforms: string[] = [];
  if (config.youtube.clientId && config.youtube.refreshToken) platforms.push('youtube');
  if (config.tiktok.clientKey && config.tiktok.accessToken) platforms.push('tiktok');
  if (config.instagram.accessToken && config.instagram.businessAccountId) platforms.push('instagram');
  if (config.twitter.apiKey && config.twitter.accessToken) platforms.push('twitter');
  return platforms;
}

export default config;
