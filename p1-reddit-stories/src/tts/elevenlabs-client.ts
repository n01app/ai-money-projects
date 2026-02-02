/**
 * ElevenLabs Text-to-Speech Client
 */

import axios, { AxiosInstance } from 'axios';
import fs from 'fs/promises';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { ensureDir, getFileSize } from '../utils/file-utils.js';
import type { NarrationScript, AudioFile } from '../types/index.js';

const ELEVENLABS_API_URL = 'https://api.elevenlabs.io/v1';

interface Voice {
  voice_id: string;
  name: string;
  category: string;
  description: string;
}

interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style?: number;
  use_speaker_boost?: boolean;
}

let apiClient: AxiosInstance | null = null;

/**
 * Get ElevenLabs API client
 */
function getApiClient(): AxiosInstance {
  if (apiClient) {
    return apiClient;
  }

  if (!config.elevenlabs.apiKey) {
    throw new Error('ElevenLabs API key not configured. Set ELEVENLABS_API_KEY in .env');
  }

  apiClient = axios.create({
    baseURL: ELEVENLABS_API_URL,
    headers: {
      'xi-api-key': config.elevenlabs.apiKey,
      'Content-Type': 'application/json',
    },
    timeout: 120000, // 2 minutes for longer audio
  });

  logger.info('ElevenLabs client initialized');
  return apiClient;
}

/**
 * List available voices
 */
export async function listVoices(): Promise<Voice[]> {
  const client = getApiClient();
  const response = await client.get('/voices');
  return response.data.voices;
}

/**
 * Get voice info
 */
export async function getVoice(voiceId: string): Promise<Voice> {
  const client = getApiClient();
  const response = await client.get(`/voices/${voiceId}`);
  return response.data;
}

/**
 * Generate speech from text
 */
export async function textToSpeech(
  text: string,
  outputPath: string,
  options: {
    voiceId?: string;
    modelId?: string;
    voiceSettings?: Partial<VoiceSettings>;
  } = {}
): Promise<string> {
  const client = getApiClient();
  
  const voiceId = options.voiceId || config.elevenlabs.voiceId;
  const modelId = options.modelId || config.elevenlabs.model;
  
  const voiceSettings: VoiceSettings = {
    stability: options.voiceSettings?.stability ?? config.elevenlabs.stability,
    similarity_boost: options.voiceSettings?.similarity_boost ?? config.elevenlabs.similarityBoost,
    style: options.voiceSettings?.style ?? config.elevenlabs.style,
    use_speaker_boost: options.voiceSettings?.use_speaker_boost ?? config.elevenlabs.useSpeakerBoost,
  };

  logger.info(`Generating speech with voice: ${voiceId}`);

  try {
    const response = await client.post(
      `/text-to-speech/${voiceId}`,
      {
        text,
        model_id: modelId,
        voice_settings: voiceSettings,
      },
      {
        responseType: 'stream',
        headers: {
          'Accept': 'audio/mpeg',
        },
      }
    );

    // Ensure output directory exists
    await ensureDir(path.dirname(outputPath));

    // Write stream to file
    const writer = createWriteStream(outputPath);
    await pipeline(response.data, writer);

    logger.info(`Audio saved to: ${outputPath}`);
    return outputPath;

  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const message = error.response?.data?.detail || error.message;
      
      if (status === 401) {
        throw new Error('Invalid ElevenLabs API key');
      } else if (status === 429) {
        throw new Error('ElevenLabs rate limit exceeded');
      } else {
        throw new Error(`ElevenLabs API error (${status}): ${message}`);
      }
    }
    throw error;
  }
}

/**
 * Generate speech with streaming (for longer content)
 */
export async function textToSpeechStream(
  text: string,
  outputPath: string,
  options: {
    voiceId?: string;
    modelId?: string;
  } = {}
): Promise<string> {
  const client = getApiClient();
  
  const voiceId = options.voiceId || config.elevenlabs.voiceId;
  const modelId = options.modelId || config.elevenlabs.model;

  logger.info(`Generating streamed speech with voice: ${voiceId}`);

  try {
    const response = await client.post(
      `/text-to-speech/${voiceId}/stream`,
      {
        text,
        model_id: modelId,
        voice_settings: {
          stability: config.elevenlabs.stability,
          similarity_boost: config.elevenlabs.similarityBoost,
        },
      },
      {
        responseType: 'stream',
        headers: {
          'Accept': 'audio/mpeg',
        },
      }
    );

    await ensureDir(path.dirname(outputPath));
    const writer = createWriteStream(outputPath);
    await pipeline(response.data, writer);

    logger.info(`Streamed audio saved to: ${outputPath}`);
    return outputPath;

  } catch (error) {
    logger.error('Stream TTS failed:', error);
    throw error;
  }
}

/**
 * Generate audio file from narration script
 */
export async function generateAudioFromScript(script: NarrationScript): Promise<AudioFile> {
  const { id, storyId, fullScript, estimatedDuration } = script;
  
  logger.info(`Generating audio for script: ${id}`);

  const outputDir = path.join(config.paths.output, 'audio');
  const outputPath = path.join(outputDir, `${storyId}_narration.mp3`);

  // Use streaming for longer scripts
  if (estimatedDuration > 90) {
    await textToSpeechStream(fullScript, outputPath);
  } else {
    await textToSpeech(fullScript, outputPath);
  }

  const fileSize = await getFileSize(outputPath);
  
  // Estimate actual duration from file size (rough estimate for MP3)
  // ~128 kbps = 16000 bytes per second
  const actualDuration = Math.ceil(fileSize / 16000);

  const audioFile: AudioFile = {
    id: uuidv4(),
    scriptId: id,
    filePath: outputPath,
    duration: actualDuration,
    sampleRate: 44100,
    format: 'mp3',
  };

  logger.info(`Audio generated: ${audioFile.id} (${actualDuration}s)`);
  return audioFile;
}

/**
 * Get user subscription info (to check remaining characters)
 */
export async function getSubscriptionInfo(): Promise<{
  characterCount: number;
  characterLimit: number;
  remainingCharacters: number;
}> {
  const client = getApiClient();
  const response = await client.get('/user/subscription');
  
  return {
    characterCount: response.data.character_count,
    characterLimit: response.data.character_limit,
    remainingCharacters: response.data.character_limit - response.data.character_count,
  };
}

/**
 * Check if we have enough characters for a script
 */
export async function hasEnoughCharacters(text: string): Promise<boolean> {
  try {
    const info = await getSubscriptionInfo();
    const requiredCharacters = text.length;
    return info.remainingCharacters >= requiredCharacters;
  } catch (error) {
    logger.warn('Could not check character quota:', error);
    return true; // Assume we have enough
  }
}

// Recommended voices for storytelling
export const RECOMMENDED_VOICES = {
  'Sarah': 'EXAVITQu4vr4xnSDxMaL', // Soft, warm - good for emotional stories
  'Charlie': '7p1Ofn3A0lTJ2a7vXPSn', // Casual, conversational
  'Adam': 'pNInz6obpgDQGcFmaJgB', // Deep, authoritative
  'Rachel': '21m00Tcm4TlvDq8ikWAM', // Crisp, professional
  'Josh': 'TxGEqnHWrfWFTfGW9XjX', // Young, energetic
  'Arnold': 'VR6AewLTigWG4xSOukaG', // British, dramatic
  'Domi': 'AZnzlk1XvdvUeBnXmlld', // Intense, storytelling
  'Elli': 'MF3mGyEYCl7XYWbV9V6O', // Friendly, relatable
};
