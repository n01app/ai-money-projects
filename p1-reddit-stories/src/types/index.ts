/**
 * Core Types for Reddit Story Pipeline
 */

export interface RedditPost {
  id: string;
  title: string;
  selftext: string;
  author: string;
  subreddit: string;
  score: number;
  upvoteRatio: number;
  numComments: number;
  permalink: string;
  url: string;
  createdUtc: number;
  isNsfw: boolean;
  flair?: string;
}

export interface ProcessedStory {
  id: string;
  originalPost: RedditPost;
  cleanedText: string;
  wordCount: number;
  estimatedDuration: number; // in seconds
  readabilityScore: number;
}

export interface NarrationScript {
  id: string;
  storyId: string;
  hook: string;
  introduction: string;
  body: string[];
  climax: string;
  conclusion: string;
  callToAction: string;
  fullScript: string;
  estimatedDuration: number;
}

export interface AudioFile {
  id: string;
  scriptId: string;
  filePath: string;
  duration: number;
  sampleRate: number;
  format: 'mp3' | 'wav';
}

export interface VideoSegment {
  startTime: number;
  endTime: number;
  type: 'gameplay' | 'stock' | 'transition';
  sourceFile: string;
}

export interface SubtitleEntry {
  startTime: number;
  endTime: number;
  text: string;
}

export interface VideoConfig {
  width: number;
  height: number;
  fps: number;
  format: 'shorts' | 'standard' | 'square';
  backgroundType: 'gameplay' | 'stock' | 'custom';
  backgroundFile?: string;
  musicFile?: string;
  musicVolume: number;
  voiceVolume: number;
  addSubtitles: boolean;
  subtitleStyle: SubtitleStyle;
}

export interface SubtitleStyle {
  fontName: string;
  fontSize: number;
  fontColor: string;
  strokeColor: string;
  strokeWidth: number;
  position: 'bottom' | 'center' | 'top';
  backgroundColor?: string;
  backgroundOpacity?: number;
}

export interface GeneratedVideo {
  id: string;
  storyId: string;
  audioId: string;
  filePath: string;
  duration: number;
  fileSize: number;
  resolution: string;
  format: string;
  createdAt: Date;
}

export interface PipelineStatus {
  storyId: string;
  stage: 'scraped' | 'processed' | 'scripted' | 'audio' | 'video' | 'uploaded' | 'failed';
  progress: number;
  error?: string;
  timestamps: {
    scraped?: Date;
    processed?: Date;
    scripted?: Date;
    audio?: Date;
    video?: Date;
    uploaded?: Date;
  };
}

export interface UploadResult {
  platform: 'youtube' | 'tiktok' | 'instagram';
  videoId: string;
  url: string;
  uploadedAt: Date;
  status: 'pending' | 'processing' | 'published' | 'failed';
}

// Subreddit configuration
export interface SubredditConfig {
  name: string;
  enabled: boolean;
  minScore: number;
  minComments: number;
  maxAgeHours: number;
  excludeFlairs: string[];
  preferredFlairs: string[];
  contentType: 'story' | 'update' | 'both';
}

// Pipeline configuration
export interface PipelineConfig {
  maxStoriesPerRun: number;
  minWordCount: number;
  maxWordCount: number;
  targetDuration: {
    min: number;
    max: number;
  };
  outputFormats: VideoConfig['format'][];
  platforms: ('youtube' | 'tiktok' | 'instagram')[];
}
