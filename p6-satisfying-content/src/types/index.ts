import { z } from 'zod';

// Reddit Post Schema
export const RedditPostSchema = z.object({
  id: z.string(),
  title: z.string(),
  subreddit: z.string(),
  url: z.string().url(),
  permalink: z.string(),
  score: z.number(),
  upvoteRatio: z.number(),
  numComments: z.number(),
  isVideo: z.boolean(),
  videoUrl: z.string().url().optional(),
  audioUrl: z.string().url().optional(),
  thumbnailUrl: z.string().optional(),
  duration: z.number().optional(),
  createdUtc: z.number(),
  author: z.string(),
  nsfw: z.boolean(),
});

export type RedditPost = z.infer<typeof RedditPostSchema>;

// Curated Content
export interface CuratedContent {
  id: string;
  redditPost: RedditPost;
  localVideoPath?: string;
  processedVideoPath?: string;
  status: ContentStatus;
  curatedAt: Date;
  processedAt?: Date;
  error?: string;
  metadata: ContentMetadata;
}

export type ContentStatus = 
  | 'curated'
  | 'downloading'
  | 'downloaded'
  | 'processing'
  | 'processed'
  | 'failed'
  | 'exported';

export interface ContentMetadata {
  originalDuration?: number;
  processedDuration?: number;
  originalResolution?: string;
  processedResolution?: string;
  fileSize?: number;
  musicTrack?: string;
  hashtags: string[];
  caption?: string;
}

// Processing Options
export interface ProcessingOptions {
  targetWidth: number;
  targetHeight: number;
  targetFps: number;
  maxDuration: number;
  minDuration: number;
  addMusic: boolean;
  musicVolume: number;
  videoVolume: number;
  fadeIn: number;
  fadeOut: number;
  watermark?: WatermarkOptions;
}

export interface WatermarkOptions {
  text?: string;
  imagePath?: string;
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  opacity: number;
  scale: number;
}

// Export Platform
export type ExportPlatform = 'tiktok' | 'instagram' | 'youtube-shorts';

export interface ExportConfig {
  platform: ExportPlatform;
  width: number;
  height: number;
  maxDuration: number;
  fps: number;
  videoBitrate: string;
  audioBitrate: string;
}

// Platform Presets
export const PLATFORM_PRESETS: Record<ExportPlatform, ExportConfig> = {
  tiktok: {
    platform: 'tiktok',
    width: 1080,
    height: 1920,
    maxDuration: 60,
    fps: 30,
    videoBitrate: '8M',
    audioBitrate: '128k',
  },
  instagram: {
    platform: 'instagram',
    width: 1080,
    height: 1920,
    maxDuration: 90,
    fps: 30,
    videoBitrate: '6M',
    audioBitrate: '128k',
  },
  'youtube-shorts': {
    platform: 'youtube-shorts',
    width: 1080,
    height: 1920,
    maxDuration: 60,
    fps: 30,
    videoBitrate: '10M',
    audioBitrate: '192k',
  },
};

// Subreddit Config
export interface SubredditConfig {
  name: string;
  minUpvotes: number;
  sortBy: 'hot' | 'new' | 'top' | 'rising';
  timeFilter?: 'hour' | 'day' | 'week' | 'month' | 'year' | 'all';
  enabled: boolean;
  hashtags: string[];
}

// Default Satisfying Subreddits
export const DEFAULT_SUBREDDITS: SubredditConfig[] = [
  {
    name: 'oddlysatisfying',
    minUpvotes: 1000,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['oddlysatisfying', 'satisfying', 'asmr'],
  },
  {
    name: 'powerwashingporn',
    minUpvotes: 500,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['powerwashing', 'satisfying', 'cleaning'],
  },
  {
    name: 'organizationporn',
    minUpvotes: 500,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['organization', 'satisfying', 'organized'],
  },
  {
    name: 'PenmanshipPorn',
    minUpvotes: 500,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['penmanship', 'calligraphy', 'satisfying'],
  },
  {
    name: 'mechanical_gifs',
    minUpvotes: 500,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['mechanical', 'engineering', 'satisfying'],
  },
  {
    name: 'LaserCleaningPorn',
    minUpvotes: 200,
    sortBy: 'hot',
    enabled: true,
    hashtags: ['laser', 'cleaning', 'satisfying'],
  },
];

// Pipeline Result
export interface PipelineResult {
  success: boolean;
  content: CuratedContent;
  exportedFiles: Map<ExportPlatform, string>;
  errors: string[];
  duration: number;
}

// Logger Levels
export type LogLevel = 'error' | 'warn' | 'info' | 'debug';
