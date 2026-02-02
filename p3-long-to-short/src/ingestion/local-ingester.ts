import { spawn } from 'child_process';
import path from 'path';
import { nanoid } from 'nanoid';
import { config, getTempPath } from '../config/index.js';
import { logger, logStep, logSuccess } from '../utils/logger.js';
import { ensureDir, fileExists, copyFile } from '../utils/fs.js';
import type { IngestedVideo, VideoSource } from '../types/index.js';

interface VideoInfo {
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  bitrate: number;
}

export class LocalIngester {
  /**
   * Get video information using ffprobe
   */
  async getVideoInfo(videoPath: string): Promise<VideoInfo> {
    return new Promise((resolve, reject) => {
      const args = [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        videoPath,
      ];

      const process = spawn(config.paths.ffprobe, args);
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
            const info = JSON.parse(stdout);
            const videoStream = info.streams.find((s: any) => s.codec_type === 'video');

            if (!videoStream) {
              reject(new Error('No video stream found'));
              return;
            }

            // Parse frame rate (e.g., "30/1" or "29.97")
            let fps = 30;
            if (videoStream.r_frame_rate) {
              const [num, den] = videoStream.r_frame_rate.split('/');
              fps = den ? parseInt(num) / parseInt(den) : parseFloat(num);
            }

            resolve({
              duration: parseFloat(info.format.duration),
              width: videoStream.width,
              height: videoStream.height,
              fps: Math.round(fps),
              codec: videoStream.codec_name,
              bitrate: parseInt(info.format.bit_rate) || 0,
            });
          } catch (error) {
            reject(new Error(`Failed to parse video info: ${error}`));
          }
        } else {
          reject(new Error(`ffprobe failed: ${stderr}`));
        }
      });

      process.on('error', (error) => {
        reject(new Error(`Failed to spawn ffprobe: ${error.message}`));
      });
    });
  }

  /**
   * Ingest a local video file
   */
  async ingest(videoPath: string): Promise<IngestedVideo> {
    // Verify file exists
    if (!(await fileExists(videoPath))) {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    const jobId = nanoid(10);
    const outputDir = getTempPath(jobId);
    await ensureDir(outputDir);

    logStep('Local Ingestion', `Processing local video: ${path.basename(videoPath)}`);

    // Get video info
    const info = await this.getVideoInfo(videoPath);
    logger.info(`Video info: ${info.width}x${info.height}, ${info.duration}s, ${info.codec}`);

    // Copy video to temp directory
    const localVideoPath = path.join(outputDir, `source${path.extname(videoPath)}`);
    await copyFile(videoPath, localVideoPath);

    // Extract audio for transcription
    const audioPath = path.join(outputDir, 'audio.mp3');
    await this.extractAudio(localVideoPath, audioPath);

    const source: VideoSource = {
      type: 'local',
      path: videoPath,
    };

    const title = path.basename(videoPath, path.extname(videoPath));

    logSuccess(`Ingested local video: ${title}`);

    return {
      id: jobId,
      source,
      title,
      duration: info.duration,
      localPath: localVideoPath,
      audioPath,
      metadata: {
        width: info.width,
        height: info.height,
        fps: info.fps,
        codec: info.codec,
        bitrate: info.bitrate,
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
}

export const localIngester = new LocalIngester();
