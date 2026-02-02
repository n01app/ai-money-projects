import { spawn } from 'child_process';
import path from 'path';
import { nanoid } from 'nanoid';
import { config, getTempPath } from '../config/index.js';
import { logger, logStep, logSuccess, logError } from '../utils/logger.js';
import { ensureDir, fileExists } from '../utils/fs.js';
import type { IngestedVideo, VideoSource } from '../types/index.js';

interface YtdlpMetadata {
  id: string;
  title: string;
  description: string;
  duration: number;
  thumbnail: string;
  channel: string;
  upload_date: string;
}

export class YouTubeDownloader {
  private ytdlpPath: string;

  constructor() {
    this.ytdlpPath = config.paths.ytdlp;
  }

  /**
   * Extract video ID from YouTube URL
   */
  extractVideoId(url: string): string | null {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
      /youtube\.com\/shorts\/([^&\n?#]+)/,
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return null;
  }

  /**
   * Get video metadata without downloading
   */
  async getMetadata(url: string): Promise<YtdlpMetadata> {
    return new Promise((resolve, reject) => {
      const args = [
        '--dump-json',
        '--no-download',
        '--no-playlist',
        url,
      ];

      const process = spawn(this.ytdlpPath, args);
      let stdout = '';
      let stderr = '';

      process.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      process.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      process.on('close', (code) => {
        if (code === 0) {
          try {
            const metadata = JSON.parse(stdout);
            resolve({
              id: metadata.id,
              title: metadata.title,
              description: metadata.description || '',
              duration: metadata.duration,
              thumbnail: metadata.thumbnail,
              channel: metadata.channel,
              upload_date: metadata.upload_date,
            });
          } catch (error) {
            reject(new Error(`Failed to parse metadata: ${error}`));
          }
        } else {
          reject(new Error(`yt-dlp failed: ${stderr}`));
        }
      });

      process.on('error', (error) => {
        reject(new Error(`Failed to spawn yt-dlp: ${error.message}`));
      });
    });
  }

  /**
   * Download video from YouTube
   */
  async download(url: string): Promise<IngestedVideo> {
    const videoId = this.extractVideoId(url);
    if (!videoId) {
      throw new Error(`Invalid YouTube URL: ${url}`);
    }

    const jobId = nanoid(10);
    const outputDir = getTempPath(jobId);
    await ensureDir(outputDir);

    logStep('YouTube Download', `Starting download for video: ${videoId}`);

    // Get metadata first
    const metadata = await this.getMetadata(url);
    logger.info(`Video: ${metadata.title} (${metadata.duration}s)`);

    const outputTemplate = path.join(outputDir, '%(id)s.%(ext)s');
    const videoPath = path.join(outputDir, `${videoId}.mp4`);
    const audioPath = path.join(outputDir, `${videoId}.mp3`);

    // Download video with best quality
    await this.runYtdlp([
      '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
      '--merge-output-format', 'mp4',
      '-o', outputTemplate,
      '--no-playlist',
      url,
    ]);

    // Verify download
    if (!(await fileExists(videoPath))) {
      // Try alternate filename patterns
      const files = await import('fs/promises').then(fs => 
        fs.readdir(outputDir)
      );
      const videoFile = files.find(f => f.endsWith('.mp4'));
      if (videoFile) {
        const actualPath = path.join(outputDir, videoFile);
        await import('fs/promises').then(fs => 
          fs.rename(actualPath, videoPath)
        );
      } else {
        throw new Error('Video download failed - no MP4 file found');
      }
    }

    logSuccess(`Downloaded video: ${videoPath}`);

    // Extract audio for transcription
    await this.extractAudio(videoPath, audioPath);

    const source: VideoSource = {
      type: 'youtube',
      url,
      videoId,
    };

    return {
      id: jobId,
      source,
      title: metadata.title,
      description: metadata.description,
      duration: metadata.duration,
      localPath: videoPath,
      audioPath,
      metadata: {
        channel: metadata.channel,
        uploadDate: metadata.upload_date,
        thumbnail: metadata.thumbnail,
      },
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Extract audio from video for transcription
   */
  private async extractAudio(videoPath: string, audioPath: string): Promise<void> {
    logStep('Audio Extraction', 'Extracting audio for transcription...');

    return new Promise((resolve, reject) => {
      const args = [
        '-i', videoPath,
        '-vn',
        '-acodec', 'libmp3lame',
        '-q:a', '2',
        '-y',
        audioPath,
      ];

      const process = spawn(config.paths.ffmpeg, args);
      let stderr = '';

      process.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      process.on('close', (code) => {
        if (code === 0) {
          logSuccess('Audio extracted successfully');
          resolve();
        } else {
          reject(new Error(`FFmpeg audio extraction failed: ${stderr}`));
        }
      });

      process.on('error', (error) => {
        reject(new Error(`Failed to spawn FFmpeg: ${error.message}`));
      });
    });
  }

  /**
   * Run yt-dlp with arguments
   */
  private runYtdlp(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const process = spawn(this.ytdlpPath, args);
      let stderr = '';

      process.stdout.on('data', (data) => {
        const line = data.toString().trim();
        if (line.includes('%')) {
          // Progress update
          logger.debug(line);
        }
      });

      process.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      process.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`yt-dlp failed with code ${code}: ${stderr}`));
        }
      });

      process.on('error', (error) => {
        reject(new Error(`Failed to spawn yt-dlp: ${error.message}`));
      });
    });
  }
}

export const youtubeDownloader = new YouTubeDownloader();
