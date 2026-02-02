import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load environment variables
dotenvConfig({ path: path.resolve(__dirname, '../../.env') });

const ConfigSchema = z.object({
  // OpenAI
  openai: z.object({
    apiKey: z.string().min(1),
    whisperModel: z.string().default('whisper-1'),
    gptModel: z.string().default('gpt-4-turbo-preview'),
  }),

  // Paths
  paths: z.object({
    ytdlp: z.string().default('yt-dlp'),
    ffmpeg: z.string().default('ffmpeg'),
    ffprobe: z.string().default('ffprobe'),
    outputDir: z.string(),
    tempDir: z.string(),
  }),

  // Processing defaults
  processing: z.object({
    maxClips: z.number().default(10),
    minClipDuration: z.number().default(15),
    maxClipDuration: z.number().default(60),
    defaultLanguage: z.string().default('en'),
  }),
});

type Config = z.infer<typeof ConfigSchema>;

function loadConfig(): Config {
  const projectRoot = path.resolve(__dirname, '../..');

  const rawConfig = {
    openai: {
      apiKey: process.env.OPENAI_API_KEY || '',
      whisperModel: process.env.WHISPER_MODEL || 'whisper-1',
      gptModel: process.env.GPT_MODEL || 'gpt-4-turbo-preview',
    },
    paths: {
      ytdlp: process.env.YTDLP_PATH || 'yt-dlp',
      ffmpeg: process.env.FFMPEG_PATH || 'ffmpeg',
      ffprobe: process.env.FFPROBE_PATH || 'ffprobe',
      outputDir: process.env.OUTPUT_DIR || path.join(projectRoot, 'output'),
      tempDir: process.env.TEMP_DIR || path.join(projectRoot, 'temp'),
    },
    processing: {
      maxClips: parseInt(process.env.DEFAULT_MAX_CLIPS || '10', 10),
      minClipDuration: parseInt(process.env.MIN_CLIP_DURATION || '15', 10),
      maxClipDuration: parseInt(process.env.MAX_CLIP_DURATION || '60', 10),
      defaultLanguage: process.env.WHISPER_LANGUAGE || 'en',
    },
  };

  return ConfigSchema.parse(rawConfig);
}

export const config = loadConfig();

export function getOutputPath(videoId: string, ...subPaths: string[]): string {
  return path.join(config.paths.outputDir, videoId, ...subPaths);
}

export function getTempPath(videoId: string, ...subPaths: string[]): string {
  return path.join(config.paths.tempDir, videoId, ...subPaths);
}
