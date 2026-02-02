/**
 * Project Configuration for P1: Reddit Stories
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import type { SubredditConfig, PipelineConfig, VideoConfig, SubtitleStyle } from '../types/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

export const config = {
  // Reddit API Configuration
  reddit: {
    clientId: process.env.REDDIT_CLIENT_ID || '',
    clientSecret: process.env.REDDIT_CLIENT_SECRET || '',
    username: process.env.REDDIT_USERNAME || '',
    password: process.env.REDDIT_PASSWORD || '',
    userAgent: 'RedditStoryBot/1.0.0 (by /u/AI_Content_Creator)',
  },

  // OpenAI Configuration
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    model: 'gpt-4-turbo-preview',
    maxTokens: 4096,
    temperature: 0.7,
  },

  // ElevenLabs Configuration
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY || '',
    voiceId: process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL', // Sarah - warm, storytelling voice
    model: 'eleven_multilingual_v2',
    stability: 0.5,
    similarityBoost: 0.75,
    style: 0.5,
    useSpeakerBoost: true,
  },

  // Paths
  paths: {
    root: PROJECT_ROOT,
    src: path.join(PROJECT_ROOT, 'src'),
    output: process.env.OUTPUT_DIR || path.join(PROJECT_ROOT, 'output'),
    temp: process.env.TEMP_DIR || path.join(PROJECT_ROOT, 'temp'),
    assets: process.env.ASSETS_DIR || path.join(PROJECT_ROOT, 'assets'),
    backgrounds: path.join(PROJECT_ROOT, 'assets', 'backgrounds'),
    music: path.join(PROJECT_ROOT, 'assets', 'music'),
    fonts: path.join(PROJECT_ROOT, 'assets', 'fonts'),
    python: path.join(PROJECT_ROOT, 'src', 'video', 'python'),
  },

  // Target Subreddits
  subreddits: [
    {
      name: 'AmItheAsshole',
      enabled: true,
      minScore: 1000,
      minComments: 100,
      maxAgeHours: 48,
      excludeFlairs: ['META', 'AITA? No Other Coverage'],
      preferredFlairs: ['AITA', 'WIBTA'],
      contentType: 'story',
    },
    {
      name: 'tifu',
      enabled: true,
      minScore: 2000,
      minComments: 50,
      maxAgeHours: 72,
      excludeFlairs: ['Meta'],
      preferredFlairs: ['S', 'M', 'L', 'XL'],
      contentType: 'story',
    },
    {
      name: 'relationship_advice',
      enabled: true,
      minScore: 500,
      minComments: 50,
      maxAgeHours: 48,
      excludeFlairs: ['Meta'],
      preferredFlairs: [],
      contentType: 'story',
    },
    {
      name: 'confessions',
      enabled: true,
      minScore: 300,
      minComments: 30,
      maxAgeHours: 72,
      excludeFlairs: [],
      preferredFlairs: [],
      contentType: 'story',
    },
    {
      name: 'MaliciousCompliance',
      enabled: true,
      minScore: 1000,
      minComments: 50,
      maxAgeHours: 72,
      excludeFlairs: ['Meta'],
      preferredFlairs: ['S', 'M', 'L', 'XL'],
      contentType: 'story',
    },
    {
      name: 'pettyrevenge',
      enabled: false,
      minScore: 500,
      minComments: 30,
      maxAgeHours: 72,
      excludeFlairs: [],
      preferredFlairs: [],
      contentType: 'story',
    },
    {
      name: 'NuclearRevenge',
      enabled: false,
      minScore: 800,
      minComments: 40,
      maxAgeHours: 168,
      excludeFlairs: [],
      preferredFlairs: [],
      contentType: 'story',
    },
  ] as SubredditConfig[],

  // Pipeline Configuration
  pipeline: {
    maxStoriesPerRun: 5,
    minWordCount: 300,
    maxWordCount: 2500,
    targetDuration: {
      min: 60, // 1 minute
      max: 180, // 3 minutes
    },
    outputFormats: ['shorts', 'standard'],
    platforms: ['youtube', 'tiktok'],
  } as PipelineConfig,

  // Default Video Configuration for Shorts (9:16)
  videoShorts: {
    width: 1080,
    height: 1920,
    fps: 30,
    format: 'shorts',
    backgroundType: 'gameplay',
    musicVolume: 0.15,
    voiceVolume: 1.0,
    addSubtitles: true,
    subtitleStyle: {
      fontName: 'Montserrat-Bold',
      fontSize: 48,
      fontColor: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 3,
      position: 'center',
      backgroundColor: '#000000',
      backgroundOpacity: 0.5,
    } as SubtitleStyle,
  } as VideoConfig,

  // Default Video Configuration for Standard (16:9)
  videoStandard: {
    width: 1920,
    height: 1080,
    fps: 30,
    format: 'standard',
    backgroundType: 'gameplay',
    musicVolume: 0.1,
    voiceVolume: 1.0,
    addSubtitles: true,
    subtitleStyle: {
      fontName: 'Montserrat-Bold',
      fontSize: 36,
      fontColor: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 2,
      position: 'bottom',
    } as SubtitleStyle,
  } as VideoConfig,

  // Rate Limiting
  rateLimits: {
    reddit: {
      requestsPerMinute: 60,
      delayBetweenRequests: 1000, // ms
    },
    openai: {
      requestsPerMinute: 60,
      tokensPerMinute: 90000,
    },
    elevenlabs: {
      requestsPerMinute: 10,
      charactersPerMonth: 100000,
    },
  },
};

export function getEnabledSubreddits(): SubredditConfig[] {
  return config.subreddits.filter(s => s.enabled);
}

export function getVideoConfig(format: 'shorts' | 'standard'): VideoConfig {
  return format === 'shorts' ? config.videoShorts : config.videoStandard;
}

export default config;
