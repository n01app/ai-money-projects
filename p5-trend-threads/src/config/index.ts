import { config as dotenvConfig } from 'dotenv';
import { AppConfig } from '../types/index.js';

// Load environment variables
dotenvConfig();

function getEnvVarOptional(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

export const config: AppConfig = {
  openai: {
    apiKey: getEnvVarOptional('OPENAI_API_KEY', ''),
    model: getEnvVarOptional('OPENAI_MODEL', 'gpt-4-turbo-preview'),
    maxTokens: parseInt(getEnvVarOptional('OPENAI_MAX_TOKENS', '4000')),
  },
  twitter: {
    apiKey: getEnvVarOptional('TWITTER_API_KEY', ''),
    apiSecret: getEnvVarOptional('TWITTER_API_SECRET', ''),
    accessToken: getEnvVarOptional('TWITTER_ACCESS_TOKEN', ''),
    accessSecret: getEnvVarOptional('TWITTER_ACCESS_SECRET', ''),
    bearerToken: getEnvVarOptional('TWITTER_BEARER_TOKEN', ''),
  },
  monitoring: {
    checkIntervalMs: parseInt(getEnvVarOptional('TREND_CHECK_INTERVAL_MS', '300000')),
    minTrendScore: parseInt(getEnvVarOptional('MIN_TREND_SCORE', '50')),
    maxThreadsPerDay: parseInt(getEnvVarOptional('MAX_THREADS_PER_DAY', '5')),
    regions: getEnvVarOptional('TREND_REGIONS', 'US,GB').split(','),
  },
  thread: {
    defaultLength: parseInt(getEnvVarOptional('THREAD_LENGTH', '7')),
    maxLength: parseInt(getEnvVarOptional('MAX_THREAD_LENGTH', '15')),
    includeEmojis: getEnvVarOptional('INCLUDE_EMOJIS', 'true') === 'true',
    includeHashtags: getEnvVarOptional('INCLUDE_HASHTAGS', 'true') === 'true',
  },
};

export function validateConfig(): void {
  if (!config.openai.apiKey || config.openai.apiKey.startsWith('sk-your')) {
    console.warn('⚠️  OpenAI API key not configured. Research and writing will fail.');
  }

  const hasTwitterCreds = 
    config.twitter.apiKey && 
    config.twitter.apiSecret && 
    config.twitter.accessToken && 
    config.twitter.accessSecret;

  if (!hasTwitterCreds) {
    console.warn('⚠️  Twitter credentials not fully configured. Publishing will be disabled.');
  }
}

export default config;
