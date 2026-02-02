import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs/promises';
import { config } from '../config';
import {
  CuratedContent,
  ProcessingOptions,
  ExportPlatform,
  PLATFORM_PRESETS,
  ExportConfig,
} from '../types';
import { logger, logProcessing, logError } from '../utils/logger';

export interface ProcessingResult {
  success: boolean;
  outputPath?: string;
  error?: string;
  metadata?: {
    duration: number;
    resolution: string;
    fileSize: number;
  };
}

// Default processing options for vertical (9:16) format
const DEFAULT_OPTIONS: ProcessingOptions = {
  targetWidth: 1080,
  targetHeight: 1920,
  targetFps: 30,
  maxDuration: 60,
  minDuration: 5,
  addMusic: false,
  musicVolume: 0.3,
  videoVolume: 0.7,
  fadeIn: 0.5,
  fadeOut: 0.5,
};

export class VideoProcessor {
  private outputDir: string;
  private tempDir: string;
  private musicDir: string;
  private options: ProcessingOptions;

  constructor(options?: Partial<ProcessingOptions>) {
    this.outputDir = config.directories.processed;
    this.tempDir = config.directories.temp;
    this.musicDir = config.music.libraryPath;
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /**
   * Initialize directories
   */
  async init(): Promise<void> {
    await fs.mkdir(this.outputDir, { recursive: true });
    await fs.mkdir(this.tempDir, { recursive: true });
    await fs.mkdir(this.musicDir, { recursive: true });
    logProcessing('Initialized directories', { outputDir: this.outputDir });
  }

  /**
   * Process a video for social media (9:16 vertical format)
   */
  async process(
    inputPath: string,
    contentId: string,
    options?: Partial<ProcessingOptions>
  ): Promise<ProcessingResult> {
    const opts = { ...this.options, ...options };
    const outputPath = path.join(this.outputDir, `${contentId}_processed.mp4`);

    logProcessing('Starting processing', {
      contentId,
      inputPath,
      options: opts,
    });

    try {
      await this.init();

      // Get input video info
      const inputInfo = await this.getVideoInfo(inputPath);
      logProcessing('Input video info', inputInfo);

      // Calculate crop/scale for 9:16 aspect ratio
      const { width, height, x, y } = this.calculateCropForVertical(
        inputInfo.width,
        inputInfo.height,
        opts.targetWidth,
        opts.targetHeight
      );

      // Build and execute FFmpeg command
      await this.executeProcessing(inputPath, outputPath, {
        ...opts,
        cropWidth: width,
        cropHeight: height,
        cropX: x,
        cropY: y,
        inputDuration: inputInfo.duration,
      });

      // Get output info
      const outputInfo = await this.getVideoInfo(outputPath);
      const stats = await fs.stat(outputPath);

      logProcessing('Processing complete', {
        contentId,
        duration: outputInfo.duration,
        resolution: `${outputInfo.width}x${outputInfo.height}`,
        fileSize: stats.size,
      });

      return {
        success: true,
        outputPath,
        metadata: {
          duration: outputInfo.duration,
          resolution: `${outputInfo.width}x${outputInfo.height}`,
          fileSize: stats.size,
        },
      };
    } catch (error) {
      logError('Processor', error as Error, { contentId });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Calculate crop dimensions for vertical (9:16) format
   * Prioritizes center crop to maintain subject visibility
   */
  private calculateCropForVertical(
    inputWidth: number,
    inputHeight: number,
    targetWidth: number,
    targetHeight: number
  ): { width: number; height: number; x: number; y: number } {
    const targetAspect = targetWidth / targetHeight; // 0.5625 for 9:16
    const inputAspect = inputWidth / inputHeight;

    let cropWidth: number;
    let cropHeight: number;

    if (inputAspect > targetAspect) {
      // Input is wider than target - crop sides
      cropHeight = inputHeight;
      cropWidth = Math.floor(inputHeight * targetAspect);
    } else {
      // Input is taller than target - crop top/bottom
      cropWidth = inputWidth;
      cropHeight = Math.floor(inputWidth / targetAspect);
    }

    // Center the crop
    const x = Math.floor((inputWidth - cropWidth) / 2);
    const y = Math.floor((inputHeight - cropHeight) / 2);

    return { width: cropWidth, height: cropHeight, x, y };
  }

  /**
   * Execute FFmpeg processing
   */
  private executeProcessing(
    inputPath: string,
    outputPath: string,
    opts: ProcessingOptions & {
      cropWidth: number;
      cropHeight: number;
      cropX: number;
      cropY: number;
      inputDuration: number;
    }
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      // Calculate actual duration to use
      let duration = Math.min(opts.inputDuration, opts.maxDuration);
      if (duration < opts.minDuration) {
        duration = opts.inputDuration; // Use full video if too short
      }

      // Build video filter chain
      const videoFilters: string[] = [
        // Crop to center
        `crop=${opts.cropWidth}:${opts.cropHeight}:${opts.cropX}:${opts.cropY}`,
        // Scale to target resolution
        `scale=${opts.targetWidth}:${opts.targetHeight}`,
        // Set frame rate
        `fps=${opts.targetFps}`,
      ];

      // Add fade effects
      if (opts.fadeIn > 0) {
        videoFilters.push(`fade=t=in:st=0:d=${opts.fadeIn}`);
      }
      if (opts.fadeOut > 0) {
        videoFilters.push(`fade=t=out:st=${duration - opts.fadeOut}:d=${opts.fadeOut}`);
      }

      // Build audio filter for volume adjustment
      const audioFilters: string[] = [
        `volume=${opts.videoVolume}`,
      ];

      // Add audio fade
      if (opts.fadeIn > 0) {
        audioFilters.push(`afade=t=in:st=0:d=${opts.fadeIn}`);
      }
      if (opts.fadeOut > 0) {
        audioFilters.push(`afade=t=out:st=${duration - opts.fadeOut}:d=${opts.fadeOut}`);
      }

      let command = ffmpeg(inputPath)
        .duration(duration)
        .videoFilters(videoFilters)
        .audioFilters(audioFilters.join(','))
        .outputOptions([
          '-c:v libx264',
          '-preset fast',
          '-crf 23',
          '-c:a aac',
          '-b:a 128k',
          '-movflags +faststart',
          '-pix_fmt yuv420p',
        ])
        .output(outputPath);

      command
        .on('start', (cmd) => {
          logProcessing('FFmpeg command', { command: cmd });
        })
        .on('progress', (progress) => {
          if (progress.percent) {
            logProcessing('Processing progress', { percent: Math.round(progress.percent) });
          }
        })
        .on('end', () => {
          resolve();
        })
        .on('error', (err) => {
          reject(new Error(`FFmpeg error: ${err.message}`));
        })
        .run();
    });
  }

  /**
   * Get video information using FFprobe
   */
  private getVideoInfo(filePath: string): Promise<{
    width: number;
    height: number;
    duration: number;
    fps: number;
    hasAudio: boolean;
  }> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const videoStream = metadata.streams.find(s => s.codec_type === 'video');
        const audioStream = metadata.streams.find(s => s.codec_type === 'audio');

        if (!videoStream) {
          reject(new Error('No video stream found'));
          return;
        }

        // Parse frame rate
        let fps = 30;
        if (videoStream.r_frame_rate) {
          const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
          fps = den ? num / den : num;
        }

        resolve({
          width: videoStream.width || 1920,
          height: videoStream.height || 1080,
          duration: metadata.format.duration || 0,
          fps,
          hasAudio: !!audioStream,
        });
      });
    });
  }

  /**
   * Process and export for a specific platform
   */
  async processForPlatform(
    inputPath: string,
    contentId: string,
    platform: ExportPlatform
  ): Promise<ProcessingResult> {
    const preset = PLATFORM_PRESETS[platform];
    
    return this.process(inputPath, contentId, {
      targetWidth: preset.width,
      targetHeight: preset.height,
      targetFps: preset.fps,
      maxDuration: preset.maxDuration,
    });
  }

  /**
   * Export processed video for all platforms
   */
  async exportForAllPlatforms(
    inputPath: string,
    contentId: string
  ): Promise<Map<ExportPlatform, ProcessingResult>> {
    const results = new Map<ExportPlatform, ProcessingResult>();
    const platforms: ExportPlatform[] = ['tiktok', 'instagram', 'youtube-shorts'];

    const exportsDir = config.directories.exports;
    await fs.mkdir(exportsDir, { recursive: true });

    for (const platform of platforms) {
      const preset = PLATFORM_PRESETS[platform];
      const outputPath = path.join(exportsDir, platform, `${contentId}.mp4`);
      
      // Create platform directory
      await fs.mkdir(path.join(exportsDir, platform), { recursive: true });

      logProcessing(`Exporting for ${platform}`, { contentId, preset });

      try {
        const result = await this.exportWithPreset(inputPath, outputPath, preset);
        results.set(platform, result);
      } catch (error) {
        results.set(platform, {
          success: false,
          error: (error as Error).message,
        });
      }
    }

    return results;
  }

  /**
   * Export with specific platform preset
   */
  private exportWithPreset(
    inputPath: string,
    outputPath: string,
    preset: ExportConfig
  ): Promise<ProcessingResult> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .size(`${preset.width}x${preset.height}`)
        .fps(preset.fps)
        .duration(preset.maxDuration)
        .outputOptions([
          '-c:v libx264',
          '-preset medium',
          `-b:v ${preset.videoBitrate}`,
          '-c:a aac',
          `-b:a ${preset.audioBitrate}`,
          '-movflags +faststart',
          '-pix_fmt yuv420p',
        ])
        .output(outputPath)
        .on('end', async () => {
          try {
            const stats = await fs.stat(outputPath);
            const info = await this.getVideoInfo(outputPath);
            resolve({
              success: true,
              outputPath,
              metadata: {
                duration: info.duration,
                resolution: `${info.width}x${info.height}`,
                fileSize: stats.size,
              },
            });
          } catch (err) {
            resolve({ success: true, outputPath });
          }
        })
        .on('error', (err) => {
          reject(new Error(`Export error: ${err.message}`));
        })
        .run();
    });
  }

  /**
   * Add background music to video
   */
  async addMusic(
    videoPath: string,
    musicPath: string,
    outputPath: string,
    options: { musicVolume?: number; videoVolume?: number } = {}
  ): Promise<ProcessingResult> {
    const { musicVolume = 0.3, videoVolume = 0.7 } = options;

    logProcessing('Adding music', { videoPath, musicPath, musicVolume, videoVolume });

    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(videoPath)
        .input(musicPath)
        .complexFilter([
          `[0:a]volume=${videoVolume}[va]`,
          `[1:a]volume=${musicVolume}[ma]`,
          `[va][ma]amix=inputs=2:duration=first[a]`,
        ])
        .outputOptions([
          '-map 0:v',
          '-map [a]',
          '-c:v copy',
          '-c:a aac',
          '-b:a 192k',
          '-shortest',
        ])
        .output(outputPath)
        .on('end', async () => {
          const stats = await fs.stat(outputPath);
          resolve({
            success: true,
            outputPath,
            metadata: {
              duration: 0,
              resolution: '',
              fileSize: stats.size,
            },
          });
        })
        .on('error', (err) => {
          reject(new Error(`Music mixing error: ${err.message}`));
        })
        .run();
    });
  }

  /**
   * Get random music track from library
   */
  async getRandomMusicTrack(): Promise<string | null> {
    try {
      const files = await fs.readdir(this.musicDir);
      const musicFiles = files.filter(f => 
        ['.mp3', '.wav', '.m4a', '.aac'].includes(path.extname(f).toLowerCase())
      );

      if (musicFiles.length === 0) return null;

      const randomIndex = Math.floor(Math.random() * musicFiles.length);
      return path.join(this.musicDir, musicFiles[randomIndex]);
    } catch {
      return null;
    }
  }

  /**
   * Create thumbnail from video
   */
  async createThumbnail(
    videoPath: string,
    outputPath: string,
    timestamp: number = 1
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .screenshots({
          timestamps: [timestamp],
          filename: path.basename(outputPath),
          folder: path.dirname(outputPath),
          size: '1080x1920',
        })
        .on('end', () => resolve(outputPath))
        .on('error', (err) => reject(err));
    });
  }

  /**
   * Trim video to specific duration
   */
  async trimVideo(
    inputPath: string,
    outputPath: string,
    startTime: number,
    duration: number
  ): Promise<ProcessingResult> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .setStartTime(startTime)
        .setDuration(duration)
        .outputOptions(['-c copy'])
        .output(outputPath)
        .on('end', async () => {
          const stats = await fs.stat(outputPath);
          resolve({
            success: true,
            outputPath,
            metadata: {
              duration,
              resolution: '',
              fileSize: stats.size,
            },
          });
        })
        .on('error', (err) => reject(err))
        .run();
    });
  }

  /**
   * Batch process multiple videos
   */
  async processBatch(
    items: Array<{ inputPath: string; contentId: string }>,
    concurrency: number = 2
  ): Promise<Map<string, ProcessingResult>> {
    const results = new Map<string, ProcessingResult>();
    const pLimit = (await import('p-limit')).default;
    const limit = pLimit(concurrency);

    logProcessing('Starting batch processing', {
      count: items.length,
      concurrency,
    });

    const tasks = items.map(({ inputPath, contentId }) =>
      limit(async () => {
        const result = await this.process(inputPath, contentId);
        results.set(contentId, result);
        return result;
      })
    );

    await Promise.all(tasks);

    const successful = Array.from(results.values()).filter(r => r.success).length;
    logProcessing('Batch processing complete', {
      total: items.length,
      successful,
      failed: items.length - successful,
    });

    return results;
  }
}

// Export singleton instance
export const videoProcessor = new VideoProcessor();
