import axios, { AxiosInstance } from 'axios';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config, VOICE_OPTIONS, VoiceId } from '../config/index.js';
import { Audio, Script, AudioGenerationOptions } from '../types/index.js';
import { logger, ensureDir, retry } from '../utils/index.js';

const ELEVENLABS_API_URL = 'https://api.elevenlabs.io/v1';

/**
 * Voice settings for ElevenLabs
 */
interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style?: number;
  use_speaker_boost?: boolean;
}

/**
 * ElevenLabs API response for voice info
 */
interface VoiceInfo {
  voice_id: string;
  name: string;
  category: string;
  description: string;
  labels: Record<string, string>;
}

/**
 * ElevenLabsTTS - Text-to-Speech wrapper for ElevenLabs API
 */
export class ElevenLabsTTS {
  private client: AxiosInstance;
  private outputDir: string;

  constructor() {
    this.client = axios.create({
      baseURL: ELEVENLABS_API_URL,
      headers: {
        'xi-api-key': config.ELEVENLABS_API_KEY,
        'Content-Type': 'application/json',
      },
    });

    this.outputDir = path.join(config.PATHS.output, 'audio');
  }

  /**
   * Initializes the TTS service
   */
  async initialize(): Promise<void> {
    await ensureDir(this.outputDir);
    logger.info('ElevenLabs TTS initialized');
  }

  /**
   * Gets available voices from ElevenLabs
   */
  async getVoices(): Promise<VoiceInfo[]> {
    try {
      const response = await this.client.get('/voices');
      return response.data.voices;
    } catch (error) {
      logger.error('Failed to fetch voices', error as Error);
      throw error;
    }
  }

  /**
   * Gets voice ID from name or returns the ID if already valid
   */
  getVoiceId(voiceNameOrId: string | VoiceId): string {
    // Check if it's a preset voice name
    if (voiceNameOrId in VOICE_OPTIONS) {
      return VOICE_OPTIONS[voiceNameOrId as VoiceId];
    }
    // Assume it's already a voice ID
    return voiceNameOrId;
  }

  /**
   * Generates speech from text
   */
  async generateSpeech(
    text: string,
    options: AudioGenerationOptions = {}
  ): Promise<Buffer> {
    const {
      voiceId = config.ELEVENLABS_VOICE_ID,
      stability = 0.5,
      similarityBoost = 0.75,
      style = 0,
    } = options;

    const actualVoiceId = this.getVoiceId(voiceId);

    const voiceSettings: VoiceSettings = {
      stability,
      similarity_boost: similarityBoost,
      style,
      use_speaker_boost: true,
    };

    logger.info(`Generating speech with voice: ${actualVoiceId}`);

    const response = await retry(
      async () => {
        return this.client.post(
          `/text-to-speech/${actualVoiceId}`,
          {
            text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: voiceSettings,
          },
          {
            responseType: 'arraybuffer',
            headers: {
              Accept: 'audio/mpeg',
            },
          }
        );
      },
      {
        maxAttempts: 3,
        onRetry: (error, attempt) => {
          logger.warn(`TTS retry attempt ${attempt}: ${error.message}`);
        },
      }
    );

    return Buffer.from(response.data);
  }

  /**
   * Generates and saves speech to a file
   */
  async generateAndSave(
    text: string,
    filename?: string,
    options: AudioGenerationOptions = {}
  ): Promise<string> {
    await this.initialize();

    const audioBuffer = await this.generateSpeech(text, options);
    
    const outputFilename = filename || `audio_${uuidv4()}.${config.AUDIO_FORMAT}`;
    const outputPath = path.join(this.outputDir, outputFilename);

    await fs.writeFile(outputPath, audioBuffer);
    logger.info(`Audio saved: ${outputPath}`);

    return outputPath;
  }

  /**
   * Generates audio for a script
   */
  async generateForScript(
    script: Script,
    options: AudioGenerationOptions = {}
  ): Promise<Audio> {
    await this.initialize();

    const audioBuffer = await this.generateSpeech(script.fullScript, options);

    const filename = `script_${script.id}.${config.AUDIO_FORMAT}`;
    const outputPath = path.join(this.outputDir, filename);

    await fs.writeFile(outputPath, audioBuffer);

    // Estimate duration based on file size (rough approximation)
    // MP3 at 128kbps = 16KB per second
    const estimatedDuration = audioBuffer.length / (16 * 1024);

    const audio: Audio = {
      id: uuidv4(),
      scriptId: script.id,
      voiceId: options.voiceId || config.ELEVENLABS_VOICE_ID,
      filePath: outputPath,
      duration: estimatedDuration,
      format: config.AUDIO_FORMAT,
      sampleRate: config.AUDIO_SAMPLE_RATE,
      createdAt: new Date().toISOString(),
    };

    logger.info(`Generated audio for script ${script.id}: ~${Math.round(estimatedDuration)}s`);

    return audio;
  }

  /**
   * Generates audio with different voice styles
   */
  async generateWithStyles(
    text: string,
    voiceId: string = config.ELEVENLABS_VOICE_ID
  ): Promise<Map<string, string>> {
    const styles = [
      { name: 'neutral', stability: 0.5, similarity: 0.75, style: 0 },
      { name: 'expressive', stability: 0.3, similarity: 0.85, style: 0.5 },
      { name: 'calm', stability: 0.8, similarity: 0.65, style: 0 },
    ];

    const results = new Map<string, string>();

    for (const styleConfig of styles) {
      try {
        const filename = `${styleConfig.name}_${uuidv4()}.${config.AUDIO_FORMAT}`;
        const outputPath = await this.generateAndSave(text, filename, {
          voiceId,
          stability: styleConfig.stability,
          similarityBoost: styleConfig.similarity,
          style: styleConfig.style,
        });
        results.set(styleConfig.name, outputPath);

        // Small delay between requests
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        logger.error(`Failed to generate ${styleConfig.name} style`, error as Error);
      }
    }

    return results;
  }

  /**
   * Gets user subscription info and remaining characters
   */
  async getSubscriptionInfo(): Promise<{
    characterCount: number;
    characterLimit: number;
    remainingCharacters: number;
  }> {
    try {
      const response = await this.client.get('/user/subscription');
      const { character_count, character_limit } = response.data;

      return {
        characterCount: character_count,
        characterLimit: character_limit,
        remainingCharacters: character_limit - character_count,
      };
    } catch (error) {
      logger.error('Failed to fetch subscription info', error as Error);
      throw error;
    }
  }

  /**
   * Estimates the cost of generating audio for text
   */
  estimateCost(text: string, pricePerThousandChars: number = 0.30): number {
    const charCount = text.length;
    return (charCount / 1000) * pricePerThousandChars;
  }

  /**
   * Checks if there are enough characters available
   */
  async hasEnoughCharacters(text: string): Promise<boolean> {
    try {
      const info = await this.getSubscriptionInfo();
      return info.remainingCharacters >= text.length;
    } catch {
      // If we can't check, assume we have enough
      return true;
    }
  }

  /**
   * Generates speech in chunks for long text
   */
  async generateLongSpeech(
    text: string,
    maxChunkLength: number = 5000,
    options: AudioGenerationOptions = {}
  ): Promise<Buffer[]> {
    const chunks: string[] = [];
    let currentChunk = '';

    // Split by sentences to avoid cutting words
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];

    for (const sentence of sentences) {
      if ((currentChunk + sentence).length > maxChunkLength) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
        }
        currentChunk = sentence;
      } else {
        currentChunk += sentence;
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk.trim());
    }

    logger.info(`Generating speech in ${chunks.length} chunks`);

    const audioBuffers: Buffer[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const buffer = await this.generateSpeech(chunks[i], options);
      audioBuffers.push(buffer);

      // Delay between chunks
      if (i < chunks.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    return audioBuffers;
  }
}

// Singleton instance
let ttsInstance: ElevenLabsTTS | null = null;

/**
 * Gets the singleton TTS instance
 */
export function getElevenLabsTTS(): ElevenLabsTTS {
  if (!ttsInstance) {
    ttsInstance = new ElevenLabsTTS();
  }
  return ttsInstance;
}

export default ElevenLabsTTS;
