// ============================================
// P4: Podcast Clip Factory - Audio Clipper
// ============================================

import { spawn } from 'child_process';
import path from 'path';
import type { ClipCandidate } from '../types/index.js';
import { config } from '../config/index.js';
import { logger, ensureDir, fileExists, formatTime } from '../utils/index.js';

export interface ClipOptions {
  fadeIn?: number;      // Fade in duration in seconds
  fadeOut?: number;     // Fade out duration in seconds
  normalize?: boolean;  // Normalize audio levels
  format?: string;      // Output format (mp3, wav, etc.)
  bitrate?: string;     // Audio bitrate
}

const DEFAULT_OPTIONS: ClipOptions = {
  fadeIn: 0.3,
  fadeOut: 0.3,
  normalize: true,
  format: 'mp3',
  bitrate: '192k',
};

export class AudioClipper {
  private ffmpegPath: string;
  private outputDir: string;

  constructor(options: {
    ffmpegPath?: string;
    outputDir?: string;
  } = {}) {
    this.ffmpegPath = options.ffmpegPath || config.paths.ffmpeg;
    this.outputDir = options.outputDir || config.paths.clips;
  }

  /**
   * Extract a clip from an audio file
   */
  async extractClip(
    inputPath: string,
    startTime: number,
    endTime: number,
    outputPath?: string,
    options: ClipOptions = {}
  ): Promise<string> {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    
    if (!await fileExists(inputPath)) {
      throw new Error(`Input file not found: ${inputPath}`);
    }

    await ensureDir(this.outputDir);

    const duration = endTime - startTime;
    const outputFilename = outputPath || path.join(
      this.outputDir,
      `clip_${Date.now()}.${opts.format}`
    );

    logger.debug(`Extracting clip: ${formatTime(startTime)} - ${formatTime(endTime)} (${duration.toFixed(1)}s)`);

    // Build FFmpeg filter chain
    const filters: string[] = [];

    // Fade in/out
    if (opts.fadeIn && opts.fadeIn > 0) {
      filters.push(`afade=t=in:st=0:d=${opts.fadeIn}`);
    }
    
    if (opts.fadeOut && opts.fadeOut > 0) {
      const fadeOutStart = duration - opts.fadeOut;
      filters.push(`afade=t=out:st=${fadeOutStart}:d=${opts.fadeOut}`);
    }

    // Normalize audio
    if (opts.normalize) {
      filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
    }

    const filterArg = filters.length > 0 ? ['-af', filters.join(',')] : [];

    return new Promise((resolve, reject) => {
      const args = [
        '-y',                              // Overwrite output
        '-i', inputPath,                   // Input file
        '-ss', startTime.toString(),       // Start time
        '-t', duration.toString(),         // Duration
        ...filterArg,                      // Audio filters
        '-acodec', 'libmp3lame',           // MP3 codec
        '-ab', opts.bitrate || '192k',     // Bitrate
        '-ar', '44100',                    // Sample rate
        outputFilename,
      ];

      const proc = spawn(this.ffmpegPath, args);
      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new Error(`FFmpeg not found: ${error.message}`));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve(outputFilename);
        } else {
          reject(new Error(`FFmpeg failed: ${stderr.slice(-500)}`));
        }
      });
    });
  }

  /**
   * Extract a clip from a ClipCandidate
   */
  async extractFromCandidate(
    inputPath: string,
    candidate: ClipCandidate,
    options: ClipOptions = {}
  ): Promise<string> {
    const outputPath = path.join(
      this.outputDir,
      `${candidate.id}.${options.format || DEFAULT_OPTIONS.format}`
    );

    return this.extractClip(
      inputPath,
      candidate.startTime,
      candidate.endTime,
      outputPath,
      options
    );
  }

  /**
   * Extract multiple clips from a single audio file
   */
  async extractMultipleClips(
    inputPath: string,
    candidates: ClipCandidate[],
    options: ClipOptions = {}
  ): Promise<Map<string, string>> {
    const results = new Map<string, string>();

    logger.info(`Extracting ${candidates.length} clips...`);

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      logger.step(i + 1, candidates.length, `Extracting: ${candidate.id}`);

      try {
        const outputPath = await this.extractFromCandidate(inputPath, candidate, options);
        results.set(candidate.id, outputPath);
      } catch (error) {
        logger.error(`Failed to extract ${candidate.id}: ${(error as Error).message}`);
      }
    }

    return results;
  }

  /**
   * Get audio duration using FFprobe
   */
  async getAudioDuration(inputPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const args = [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        inputPath,
      ];

      const proc = spawn('ffprobe', args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          const duration = parseFloat(stdout.trim());
          resolve(isNaN(duration) ? 0 : duration);
        } else {
          reject(new Error(`FFprobe failed: ${stderr}`));
        }
      });
    });
  }

  /**
   * Trim silence from beginning and end of audio
   */
  async trimSilence(
    inputPath: string,
    outputPath?: string,
    threshold: string = '-30dB'
  ): Promise<string> {
    const output = outputPath || inputPath.replace(/\.[^.]+$/, '_trimmed.mp3');

    return new Promise((resolve, reject) => {
      const args = [
        '-y',
        '-i', inputPath,
        '-af', `silenceremove=start_periods=1:start_threshold=${threshold}:stop_periods=1:stop_threshold=${threshold}`,
        output,
      ];

      const proc = spawn(this.ffmpegPath, args);
      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve(output);
        } else {
          reject(new Error(`Silence trim failed: ${stderr.slice(-500)}`));
        }
      });
    });
  }

  /**
   * Adjust clip boundaries to avoid cutting mid-word
   */
  async adjustBoundaries(
    inputPath: string,
    startTime: number,
    endTime: number,
    bufferMs: number = 200
  ): Promise<{ start: number; end: number }> {
    // Add small buffer to avoid cutting mid-word
    const buffer = bufferMs / 1000;
    
    return {
      start: Math.max(0, startTime - buffer),
      end: endTime + buffer,
    };
  }

  /**
   * Check if FFmpeg is available
   */
  async isAvailable(): Promise<boolean> {
    return new Promise((resolve) => {
      const proc = spawn(this.ffmpegPath, ['-version']);
      proc.on('error', () => resolve(false));
      proc.on('close', (code) => resolve(code === 0));
    });
  }
}
