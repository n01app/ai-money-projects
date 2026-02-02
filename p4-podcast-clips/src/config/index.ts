// ============================================
// P4: Podcast Clip Factory - Configuration
// ============================================

import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';
import type { PipelineConfig, VideoConfig, CaptionStyle } from '../types/index.js';

dotenvConfig();

const envSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, 'OpenAI API key is required'),
  OUTPUT_DIR: z.string().default('./output'),
  CLIPS_DIR: z.string().default('./output/clips'),
  TRANSCRIPTS_DIR: z.string().default('./output/transcripts'),
  FFMPEG_PATH: z.string().optional(),
  MIN_CLIP_DURATION: z.string().transform(Number).default('30'),
  MAX_CLIP_DURATION: z.string().transform(Number).default('90'),
  VIRAL_SCORE_THRESHOLD: z.string().transform(Number).default('7.0'),
  VIDEO_WIDTH: z.string().transform(Number).default('1080'),
  VIDEO_HEIGHT: z.string().transform(Number).default('1920'),
  VIDEO_FPS: z.string().transform(Number).default('30'),
  FONT_SIZE: z.string().transform(Number).default('48'),
  FONT_COLOR: z.string().default('white'),
  CAPTION_BACKGROUND: z.string().default('black@0.7'),
  YT_DLP_PATH: z.string().default('yt-dlp'),
  AUDIO_FORMAT: z.string().default('mp3'),
  AUDIO_QUALITY: z.string().default('192k'),
});

function loadEnv() {
  const result = envSchema.safeParse(process.env);
  
  if (!result.success) {
    console.error('❌ Invalid environment variables:');
    console.error(result.error.format());
    throw new Error('Invalid environment configuration');
  }
  
  return result.data;
}

const env = loadEnv();

export const config = {
  openai: {
    apiKey: env.OPENAI_API_KEY,
    whisperModel: 'whisper-1',
    gptModel: 'gpt-4-turbo-preview',
  },
  
  paths: {
    output: path.resolve(env.OUTPUT_DIR),
    clips: path.resolve(env.CLIPS_DIR),
    transcripts: path.resolve(env.TRANSCRIPTS_DIR),
    ffmpeg: env.FFMPEG_PATH || 'ffmpeg',
    ytDlp: env.YT_DLP_PATH,
  },
  
  audio: {
    format: env.AUDIO_FORMAT,
    quality: env.AUDIO_QUALITY,
  },
  
  clip: {
    minDuration: env.MIN_CLIP_DURATION,
    maxDuration: env.MAX_CLIP_DURATION,
    viralThreshold: env.VIRAL_SCORE_THRESHOLD,
    maxPerEpisode: 10,
  },
  
  video: {
    width: env.VIDEO_WIDTH,
    height: env.VIDEO_HEIGHT,
    fps: env.VIDEO_FPS,
  },
  
  caption: {
    fontSize: env.FONT_SIZE,
    fontColor: env.FONT_COLOR,
    background: env.CAPTION_BACKGROUND,
  },
} as const;

export const defaultCaptionStyle: CaptionStyle = {
  fontFamily: 'Arial',
  fontSize: config.caption.fontSize,
  fontColor: config.caption.fontColor,
  backgroundColor: config.caption.background,
  position: 'bottom',
  animation: 'highlight',
};

export const defaultVideoConfig: VideoConfig = {
  width: config.video.width,
  height: config.video.height,
  fps: config.video.fps,
  backgroundType: 'solid',
  backgroundColor: '#000000',
  captionStyle: defaultCaptionStyle,
};

export const defaultPipelineConfig: PipelineConfig = {
  minClipDuration: config.clip.minDuration,
  maxClipDuration: config.clip.maxDuration,
  viralScoreThreshold: config.clip.viralThreshold,
  maxClipsPerEpisode: config.clip.maxPerEpisode,
  outputDir: config.paths.output,
  videoConfig: defaultVideoConfig,
};

export type Config = typeof config;
