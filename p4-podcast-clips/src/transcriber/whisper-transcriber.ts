// ============================================
// P4: Podcast Clip Factory - Whisper Transcriber
// ============================================

import OpenAI from 'openai';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import type { 
  Transcript, 
  TranscriptSegment, 
  TranscriptWord,
  PodcastEpisode 
} from '../types/index.js';
import { config } from '../config/index.js';
import { 
  logger, 
  ensureDir, 
  writeJson, 
  readJson,
  fileExists,
  generateId,
  formatDuration 
} from '../utils/index.js';

interface WhisperResponse {
  text: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    id: number;
    start: number;
    end: number;
    text: string;
    tokens?: number[];
    temperature?: number;
    avg_logprob?: number;
    compression_ratio?: number;
    no_speech_prob?: number;
  }>;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
}

export interface TranscriptionOptions {
  language?: string;
  prompt?: string;
  temperature?: number;
  timestampGranularities?: ('segment' | 'word')[];
}

export class WhisperTranscriber {
  private openai: OpenAI;
  private transcriptsDir: string;
  private maxFileSize = 25 * 1024 * 1024; // 25MB Whisper limit

  constructor(options: {
    apiKey?: string;
    transcriptsDir?: string;
  } = {}) {
    this.openai = new OpenAI({
      apiKey: options.apiKey || config.openai.apiKey,
    });
    this.transcriptsDir = options.transcriptsDir || config.paths.transcripts;
  }

  /**
   * Transcribe an audio file with Whisper
   */
  async transcribe(
    audioPath: string,
    episodeId: string,
    options: TranscriptionOptions = {}
  ): Promise<Transcript> {
    // Check if transcript already exists
    const cachedTranscript = await this.loadCachedTranscript(episodeId);
    if (cachedTranscript) {
      logger.info(`Using cached transcript for: ${episodeId}`);
      return cachedTranscript;
    }

    logger.info(`Transcribing: ${path.basename(audioPath)}`);

    // Check file size
    const stats = await stat(audioPath);
    if (stats.size > this.maxFileSize) {
      logger.warn(`File is larger than 25MB, will transcribe in chunks`);
      return this.transcribeLargeFile(audioPath, episodeId, options);
    }

    // Use verbose_json for detailed timestamps
    const response = await this.openai.audio.transcriptions.create({
      file: createReadStream(audioPath),
      model: config.openai.whisperModel,
      response_format: 'verbose_json',
      timestamp_granularities: options.timestampGranularities || ['segment', 'word'],
      language: options.language,
      prompt: options.prompt,
      temperature: options.temperature,
    }) as unknown as WhisperResponse;

    const transcript = this.processWhisperResponse(response, episodeId);

    // Cache the transcript
    await this.saveTranscript(transcript);

    logger.success(`Transcription complete: ${transcript.segments.length} segments, ${formatDuration(transcript.duration)}`);

    return transcript;
  }

  /**
   * Transcribe a podcast episode
   */
  async transcribeEpisode(
    episode: PodcastEpisode,
    options: TranscriptionOptions = {}
  ): Promise<Transcript> {
    if (!episode.localPath) {
      throw new Error(`Episode has no local audio file: ${episode.title}`);
    }

    if (!await fileExists(episode.localPath)) {
      throw new Error(`Audio file not found: ${episode.localPath}`);
    }

    // Use episode context as prompt for better accuracy
    const prompt = options.prompt || this.createContextPrompt(episode);

    return this.transcribe(episode.localPath, episode.id, {
      ...options,
      prompt,
    });
  }

  /**
   * Transcribe multiple episodes
   */
  async transcribeEpisodes(
    episodes: PodcastEpisode[],
    options: TranscriptionOptions = {}
  ): Promise<Map<string, Transcript>> {
    const transcripts = new Map<string, Transcript>();

    for (let i = 0; i < episodes.length; i++) {
      const episode = episodes[i];
      logger.step(i + 1, episodes.length, `Transcribing: ${episode.title}`);

      try {
        const transcript = await this.transcribeEpisode(episode, options);
        transcripts.set(episode.id, transcript);
      } catch (error) {
        logger.error(`Failed to transcribe ${episode.title}: ${(error as Error).message}`);
      }
    }

    return transcripts;
  }

  /**
   * Process Whisper API response into our Transcript format
   */
  private processWhisperResponse(
    response: WhisperResponse,
    episodeId: string
  ): Transcript {
    const segments: TranscriptSegment[] = [];

    if (response.segments) {
      for (const seg of response.segments) {
        // Find words that belong to this segment
        const segmentWords: TranscriptWord[] = [];
        
        if (response.words) {
          for (const word of response.words) {
            if (word.start >= seg.start && word.end <= seg.end) {
              segmentWords.push({
                word: word.word.trim(),
                start: word.start,
                end: word.end,
              });
            }
          }
        }

        segments.push({
          id: seg.id,
          text: seg.text.trim(),
          start: seg.start,
          end: seg.end,
          words: segmentWords.length > 0 ? segmentWords : undefined,
        });
      }
    } else {
      // Fallback: create a single segment from full text
      segments.push({
        id: 0,
        text: response.text.trim(),
        start: 0,
        end: response.duration || 0,
      });
    }

    return {
      episodeId,
      language: response.language || 'en',
      duration: response.duration || segments[segments.length - 1]?.end || 0,
      segments,
      fullText: response.text.trim(),
    };
  }

  /**
   * Handle large files by splitting into chunks
   * Note: This is a simplified approach - in production, you'd use ffmpeg to split audio
   */
  private async transcribeLargeFile(
    audioPath: string,
    episodeId: string,
    options: TranscriptionOptions
  ): Promise<Transcript> {
    logger.warn('Large file transcription - using chunked approach');
    
    // For now, we'll just try the full file
    // OpenAI might handle it or reject it
    // A proper implementation would split the audio with ffmpeg
    
    try {
      const response = await this.openai.audio.transcriptions.create({
        file: createReadStream(audioPath),
        model: config.openai.whisperModel,
        response_format: 'verbose_json',
        timestamp_granularities: ['segment'],
        language: options.language,
        prompt: options.prompt,
      }) as unknown as WhisperResponse;

      const transcript = this.processWhisperResponse(response, episodeId);
      await this.saveTranscript(transcript);
      
      return transcript;
    } catch (error) {
      if ((error as Error).message.includes('size')) {
        throw new Error(
          'Audio file too large. Please split the file into smaller chunks (< 25MB) ' +
          'using: ffmpeg -i input.mp3 -f segment -segment_time 600 -c copy chunk%03d.mp3'
        );
      }
      throw error;
    }
  }

  /**
   * Create a context prompt from episode metadata
   */
  private createContextPrompt(episode: PodcastEpisode): string {
    const parts: string[] = [];

    if (episode.title) {
      parts.push(`Title: ${episode.title}`);
    }

    if (episode.description) {
      // Truncate description to avoid prompt length issues
      const desc = episode.description.slice(0, 500);
      parts.push(`Description: ${desc}`);
    }

    if (parts.length === 0) {
      return 'This is a podcast episode.';
    }

    return parts.join('. ');
  }

  /**
   * Save transcript to disk
   */
  private async saveTranscript(transcript: Transcript): Promise<void> {
    await ensureDir(this.transcriptsDir);
    const filePath = path.join(this.transcriptsDir, `${transcript.episodeId}.json`);
    await writeJson(filePath, transcript);
    logger.debug(`Saved transcript: ${filePath}`);
  }

  /**
   * Load cached transcript if available
   */
  private async loadCachedTranscript(episodeId: string): Promise<Transcript | null> {
    const filePath = path.join(this.transcriptsDir, `${episodeId}.json`);
    
    if (await fileExists(filePath)) {
      try {
        return await readJson<Transcript>(filePath);
      } catch {
        return null;
      }
    }
    
    return null;
  }

  /**
   * Export transcript to SRT format
   */
  exportToSRT(transcript: Transcript): string {
    const lines: string[] = [];

    for (let i = 0; i < transcript.segments.length; i++) {
      const seg = transcript.segments[i];
      lines.push(`${i + 1}`);
      lines.push(`${this.formatSRTTime(seg.start)} --> ${this.formatSRTTime(seg.end)}`);
      lines.push(seg.text);
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Export transcript to VTT format
   */
  exportToVTT(transcript: Transcript): string {
    const lines: string[] = ['WEBVTT', ''];

    for (const seg of transcript.segments) {
      lines.push(`${this.formatVTTTime(seg.start)} --> ${this.formatVTTTime(seg.end)}`);
      lines.push(seg.text);
      lines.push('');
    }

    return lines.join('\n');
  }

  private formatSRTTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
  }

  private formatVTTTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
  }
}
