import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';
import { config, getTempPath } from '../config/index.js';
import { logger, logStep, logSuccess, logProgress } from '../utils/logger.js';
import { ensureDir, writeJson, getFileSize, formatBytes, formatDuration } from '../utils/fs.js';
import type { Transcription, TranscriptSegment, IngestedVideo } from '../types/index.js';
import { spawn } from 'child_process';

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB limit for Whisper API
const CHUNK_DURATION = 600; // 10 minutes per chunk

export class WhisperTranscriber {
  private openai: OpenAI;
  private model: string;

  constructor() {
    this.openai = new OpenAI({
      apiKey: config.openai.apiKey,
    });
    this.model = config.openai.whisperModel;
  }

  /**
   * Transcribe a video using OpenAI Whisper API
   */
  async transcribe(video: IngestedVideo, language?: string): Promise<Transcription> {
    logStep('Transcription', `Starting transcription for: ${video.title}`);

    const audioPath = video.audioPath;
    if (!audioPath) {
      throw new Error('No audio path available for transcription');
    }

    const fileSize = await getFileSize(audioPath);
    logger.info(`Audio file size: ${formatBytes(fileSize)}`);

    let segments: TranscriptSegment[];

    // If file is larger than 25MB, split into chunks
    if (fileSize > MAX_FILE_SIZE) {
      logger.info('Audio file too large, splitting into chunks...');
      segments = await this.transcribeInChunks(video, language);
    } else {
      segments = await this.transcribeSingleFile(audioPath, language);
    }

    // Build full text
    const fullText = segments.map((s) => s.text).join(' ');

    const transcription: Transcription = {
      videoId: video.id,
      language: language || config.processing.defaultLanguage,
      segments,
      fullText,
      duration: video.duration,
      createdAt: new Date().toISOString(),
    };

    // Save transcription to file
    const outputPath = getTempPath(video.id, 'transcription.json');
    await writeJson(outputPath, transcription);

    logSuccess(`Transcription complete: ${segments.length} segments, ${fullText.length} characters`);

    return transcription;
  }

  /**
   * Transcribe a single audio file
   */
  private async transcribeSingleFile(
    audioPath: string,
    language?: string
  ): Promise<TranscriptSegment[]> {
    logStep('Whisper API', 'Sending audio to OpenAI Whisper...');

    const response = await this.openai.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model: this.model,
      language: language || config.processing.defaultLanguage,
      response_format: 'verbose_json',
      timestamp_granularities: ['segment', 'word'],
    });

    // Parse segments from response
    const segments: TranscriptSegment[] = [];
    
    if ('segments' in response && Array.isArray(response.segments)) {
      for (let i = 0; i < response.segments.length; i++) {
        const seg = response.segments[i] as any;
        segments.push({
          id: i,
          start: seg.start,
          end: seg.end,
          text: seg.text.trim(),
          confidence: seg.avg_logprob ? Math.exp(seg.avg_logprob) : undefined,
          words: seg.words?.map((w: any) => ({
            word: w.word,
            start: w.start,
            end: w.end,
            confidence: w.probability,
          })),
        });
      }
    }

    return segments;
  }

  /**
   * Split audio and transcribe in chunks for large files
   */
  private async transcribeInChunks(
    video: IngestedVideo,
    language?: string
  ): Promise<TranscriptSegment[]> {
    const audioPath = video.audioPath!;
    const chunkDir = getTempPath(video.id, 'audio_chunks');
    await ensureDir(chunkDir);

    // Calculate number of chunks
    const numChunks = Math.ceil(video.duration / CHUNK_DURATION);
    logger.info(`Splitting audio into ${numChunks} chunks of ${CHUNK_DURATION}s each`);

    // Split audio into chunks
    const chunkPaths = await this.splitAudio(audioPath, chunkDir, numChunks);

    // Transcribe each chunk
    const allSegments: TranscriptSegment[] = [];
    let segmentIdOffset = 0;
    let timeOffset = 0;

    for (let i = 0; i < chunkPaths.length; i++) {
      logProgress('Transcribing chunks', i + 1, chunkPaths.length);

      const chunkSegments = await this.transcribeSingleFile(chunkPaths[i], language);

      // Adjust timestamps and IDs
      for (const segment of chunkSegments) {
        allSegments.push({
          ...segment,
          id: segmentIdOffset + segment.id,
          start: segment.start + timeOffset,
          end: segment.end + timeOffset,
          words: segment.words?.map((w) => ({
            ...w,
            start: w.start + timeOffset,
            end: w.end + timeOffset,
          })),
        });
      }

      segmentIdOffset += chunkSegments.length;
      timeOffset += CHUNK_DURATION;
    }

    return allSegments;
  }

  /**
   * Split audio file into chunks using FFmpeg
   */
  private async splitAudio(
    audioPath: string,
    outputDir: string,
    numChunks: number
  ): Promise<string[]> {
    const chunkPaths: string[] = [];

    for (let i = 0; i < numChunks; i++) {
      const startTime = i * CHUNK_DURATION;
      const chunkPath = path.join(outputDir, `chunk_${i.toString().padStart(3, '0')}.mp3`);

      await new Promise<void>((resolve, reject) => {
        const args = [
          '-i', audioPath,
          '-ss', startTime.toString(),
          '-t', CHUNK_DURATION.toString(),
          '-acodec', 'libmp3lame',
          '-q:a', '2',
          '-y',
          chunkPath,
        ];

        const process = spawn(config.paths.ffmpeg, args);
        let stderr = '';

        process.stderr.on('data', (data) => {
          stderr += data.toString();
        });

        process.on('close', (code) => {
          if (code === 0) {
            chunkPaths.push(chunkPath);
            resolve();
          } else {
            reject(new Error(`Failed to split audio: ${stderr}`));
          }
        });

        process.on('error', (error) => {
          reject(new Error(`Failed to spawn FFmpeg: ${error.message}`));
        });
      });
    }

    return chunkPaths;
  }

  /**
   * Format transcription as plain text with timestamps
   */
  formatAsText(transcription: Transcription): string {
    return transcription.segments
      .map((s) => `[${formatDuration(s.start)} - ${formatDuration(s.end)}] ${s.text}`)
      .join('\n');
  }

  /**
   * Get transcript text for a specific time range
   */
  getTextForTimeRange(
    transcription: Transcription,
    startTime: number,
    endTime: number
  ): string {
    return transcription.segments
      .filter((s) => s.start >= startTime && s.end <= endTime)
      .map((s) => s.text)
      .join(' ');
  }
}

export const whisperTranscriber = new WhisperTranscriber();
