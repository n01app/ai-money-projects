import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

dotenvConfig();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const envSchema = z.object({
  // API Keys
  OPENAI_API_KEY: z.string().min(1, 'OpenAI API key is required'),
  ELEVENLABS_API_KEY: z.string().min(1, 'ElevenLabs API key is required'),
  ELEVENLABS_VOICE_ID: z.string().default('21m00Tcm4TlvDq8ikWAM'),
  PEXELS_API_KEY: z.string().min(1, 'Pexels API key is required'),

  // Directories
  OUTPUT_DIR: z.string().default('./output'),
  TEMP_DIR: z.string().default('./temp'),

  // Video Settings
  VIDEO_WIDTH: z.coerce.number().default(1080),
  VIDEO_HEIGHT: z.coerce.number().default(1920),
  VIDEO_FPS: z.coerce.number().default(30),
  VIDEO_FORMAT: z.string().default('mp4'),

  // Audio Settings
  AUDIO_SAMPLE_RATE: z.coerce.number().default(44100),
  AUDIO_FORMAT: z.string().default('mp3'),

  // Content Settings
  DEFAULT_CATEGORY: z.string().default('Science'),
  MAX_FACTS_PER_SESSION: z.coerce.number().default(10),
});

function loadConfig() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error('❌ Invalid environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    throw new Error('Invalid environment configuration');
  }

  return {
    ...parsed.data,
    ROOT_DIR,
    PATHS: {
      database: path.join(ROOT_DIR, 'src/database/facts.json'),
      output: path.resolve(ROOT_DIR, parsed.data.OUTPUT_DIR),
      temp: path.resolve(ROOT_DIR, parsed.data.TEMP_DIR),
      assets: path.join(ROOT_DIR, 'assets'),
    },
  };
}

export const config = loadConfig();
export type Config = typeof config;

// Categories available for fact generation
export const CATEGORIES = [
  'Science',
  'History',
  'Animals',
  'Space',
  'Technology',
  'Human Body',
] as const;

export type Category = (typeof CATEGORIES)[number];

// Voice options for ElevenLabs
export const VOICE_OPTIONS = {
  rachel: '21m00Tcm4TlvDq8ikWAM', // Rachel - warm, engaging
  drew: '29vD33N1CtxCmqQRPOHJ',   // Drew - confident, authoritative
  clyde: '2EiwWnXFnvU5JabPnv8n',  // Clyde - deep, resonant
  domi: 'AZnzlk1XvdvUeBnXmlld',   // Domi - friendly, expressive
  bella: 'EXAVITQu4vr4xnSDxMaL',  // Bella - soft, storytelling
} as const;

export type VoiceId = keyof typeof VOICE_OPTIONS;
