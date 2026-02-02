// ============================================
// P4: Podcast Clip Factory - Audio File Ingester
// ============================================

import { stat, copyFile, readdir } from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import type { PodcastEpisode } from '../types/index.js';
import { config } from '../config/index.js';
import { logger, ensureDir, generateId, fileExists } from '../utils/index.js';

const SUPPORTED_FORMATS = ['.mp3', '.m4a', '.wav', '.ogg', '.aac', '.flac', '.wma'];

interface AudioMetadata {
  duration: number;
  format: string;
  bitrate?: number;
  sampleRate?: number;
  channels?: number;
}

export class AudioFileIngester {
  private downloadDir: string;
  private ffprobePath: string;

  constructor(options: {
    downloadDir?: string;
    ffprobePath?: string;
  } = {}) {
    this.downloadDir = options.downloadDir || path.join(config.paths.output, 'downloads');
    this.ffprobePath = options.ffprobePath || 'ffprobe';
  }

  /**
   * Check if a file is a supported audio format
   */
  isSupportedFormat(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return SUPPORTED_FORMATS.includes(ext);
  }

  /**
   * Get audio file metadata using ffprobe
   */
  async getMetadata(filePath: string): Promise<AudioMetadata> {
    if (!await fileExists(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    return new Promise((resolve, reject) => {
      const args = [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath,
      ];

      const proc = spawn(this.ffprobePath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', () => {
        // ffprobe not available, return basic metadata
        resolve({
          duration: 0,
          format: path.extname(filePath).slice(1),
        });
      });

      proc.on('close', (code) => {
        if (code === 0) {
          try {
            const data = JSON.parse(stdout);
            const audioStream = data.streams?.find((s: any) => s.codec_type === 'audio');
            
            resolve({
              duration: parseFloat(data.format?.duration || '0'),
              format: data.format?.format_name || path.extname(filePath).slice(1),
              bitrate: parseInt(data.format?.bit_rate || '0'),
              sampleRate: audioStream ? parseInt(audioStream.sample_rate) : undefined,
              channels: audioStream?.channels,
            });
          } catch (error) {
            resolve({
              duration: 0,
              format: path.extname(filePath).slice(1),
            });
          }
        } else {
          resolve({
            duration: 0,
            format: path.extname(filePath).slice(1),
          });
        }
      });
    });
  }

  /**
   * Ingest a single audio file
   */
  async ingest(filePath: string, options: {
    title?: string;
    copyToOutput?: boolean;
  } = {}): Promise<PodcastEpisode> {
    const absolutePath = path.resolve(filePath);
    
    if (!await fileExists(absolutePath)) {
      throw new Error(`File not found: ${absolutePath}`);
    }

    if (!this.isSupportedFormat(absolutePath)) {
      throw new Error(`Unsupported audio format: ${path.extname(absolutePath)}`);
    }

    logger.info(`Ingesting audio file: ${path.basename(absolutePath)}`);

    // Get file stats and metadata
    const [stats, metadata] = await Promise.all([
      stat(absolutePath),
      this.getMetadata(absolutePath),
    ]);

    const episodeId = generateId('file');
    const title = options.title || path.basename(absolutePath, path.extname(absolutePath));
    
    let localPath = absolutePath;

    // Optionally copy to output directory
    if (options.copyToOutput) {
      await ensureDir(this.downloadDir);
      const ext = path.extname(absolutePath);
      const outputPath = path.join(this.downloadDir, `${episodeId}${ext}`);
      await copyFile(absolutePath, outputPath);
      localPath = outputPath;
      logger.success(`Copied to: ${outputPath}`);
    }

    return {
      id: episodeId,
      title,
      description: `Local audio file: ${path.basename(absolutePath)}`,
      publishDate: stats.mtime,
      duration: metadata.duration || undefined,
      audioUrl: `file://${absolutePath}`,
      localPath,
      source: {
        type: 'file',
        filePath: absolutePath,
        title,
      },
    };
  }

  /**
   * Ingest multiple audio files from a directory
   */
  async ingestDirectory(dirPath: string, options: {
    recursive?: boolean;
    copyToOutput?: boolean;
  } = {}): Promise<PodcastEpisode[]> {
    const absoluteDir = path.resolve(dirPath);
    
    if (!await fileExists(absoluteDir)) {
      throw new Error(`Directory not found: ${absoluteDir}`);
    }

    logger.info(`Scanning directory: ${absoluteDir}`);

    const files = await this.findAudioFiles(absoluteDir, options.recursive);
    
    if (files.length === 0) {
      logger.warn('No audio files found in directory');
      return [];
    }

    logger.info(`Found ${files.length} audio file(s)`);

    const episodes: PodcastEpisode[] = [];

    for (let i = 0; i < files.length; i++) {
      logger.step(i + 1, files.length, `Processing: ${path.basename(files[i])}`);
      
      try {
        const episode = await this.ingest(files[i], {
          copyToOutput: options.copyToOutput,
        });
        episodes.push(episode);
      } catch (error) {
        logger.warn(`Failed to ingest: ${(error as Error).message}`);
      }
    }

    return episodes;
  }

  /**
   * Find all audio files in a directory
   */
  private async findAudioFiles(dirPath: string, recursive: boolean = false): Promise<string[]> {
    const audioFiles: string[] = [];
    
    const entries = await readdir(dirPath, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      
      if (entry.isDirectory() && recursive) {
        const subFiles = await this.findAudioFiles(fullPath, true);
        audioFiles.push(...subFiles);
      } else if (entry.isFile() && this.isSupportedFormat(entry.name)) {
        audioFiles.push(fullPath);
      }
    }

    return audioFiles.sort();
  }

  /**
   * Convert audio file to a standard format (MP3)
   */
  async convertToMp3(inputPath: string, outputPath?: string): Promise<string> {
    const input = path.resolve(inputPath);
    const output = outputPath || input.replace(/\.[^.]+$/, '.mp3');

    logger.info(`Converting to MP3: ${path.basename(input)}`);

    return new Promise((resolve, reject) => {
      const args = [
        '-i', input,
        '-vn',                    // No video
        '-acodec', 'libmp3lame',  // MP3 codec
        '-ab', '192k',            // Bitrate
        '-ar', '44100',           // Sample rate
        '-y',                     // Overwrite output
        output,
      ];

      const proc = spawn(config.paths.ffmpeg, args);
      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new Error(`FFmpeg not found: ${error.message}`));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          logger.success(`Converted: ${path.basename(output)}`);
          resolve(output);
        } else {
          reject(new Error(`Conversion failed: ${stderr}`));
        }
      });
    });
  }
}
