import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import { nanoid } from 'nanoid';
import { config, getOutputPath } from '../config/index.js';
import { logger, logStep, logSuccess, logProgress } from '../utils/logger.js';
import { ensureDir, getFileSize, sanitizeFilename, formatBytes, writeJson } from '../utils/fs.js';
import type {
  Platform,
  PlatformConfig,
  PLATFORM_CONFIGS,
  ClippedVideo,
  Caption,
  ExportedVideo,
  ClipSuggestion,
} from '../types/index.js';

// Re-import platform configs
const PLATFORM_CONFIGS_MAP: Record<Platform, PlatformConfig> = {
  youtube_shorts: {
    name: 'YouTube Shorts',
    aspectRatio: '9:16',
    maxDuration: 60,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  tiktok: {
    name: 'TikTok',
    aspectRatio: '9:16',
    maxDuration: 180,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  instagram_reels: {
    name: 'Instagram Reels',
    aspectRatio: '9:16',
    maxDuration: 90,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  linkedin: {
    name: 'LinkedIn',
    aspectRatio: '1:1',
    maxDuration: 60,
    width: 1080,
    height: 1080,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '6M',
  },
};

// Set ffmpeg paths
ffmpeg.setFfmpegPath(config.paths.ffmpeg);
ffmpeg.setFfprobePath(config.paths.ffprobe);

export interface ExportOptions {
  /** Platforms to export to */
  platforms: Platform[];
  /** Include burned-in captions */
  burnCaptions?: boolean;
  /** Add watermark */
  watermark?: {
    text?: string;
    imagePath?: string;
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    opacity?: number;
  };
  /** Video quality (CRF) */
  quality?: number;
}

const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  platforms: ['youtube_shorts', 'tiktok'],
  burnCaptions: true,
  quality: 20,
};

export class MultiFormatExporter {
  /**
   * Export a clip to multiple platform formats
   */
  async exportClip(
    clip: ClippedVideo,
    suggestion: ClipSuggestion,
    caption?: Caption,
    options: Partial<ExportOptions> = {}
  ): Promise<ExportedVideo[]> {
    const mergedOptions = { ...DEFAULT_EXPORT_OPTIONS, ...options };
    const exports: ExportedVideo[] = [];

    for (const platform of mergedOptions.platforms) {
      const platformConfig = PLATFORM_CONFIGS_MAP[platform];

      // Check if clip duration exceeds platform max
      if (clip.duration > platformConfig.maxDuration) {
        logger.warn(
          `Clip "${clip.title}" (${clip.duration}s) exceeds ${platformConfig.name} max (${platformConfig.maxDuration}s). Truncating...`
        );
      }

      try {
        const exported = await this.exportToPlatform(
          clip,
          suggestion,
          platform,
          platformConfig,
          caption,
          mergedOptions
        );
        exports.push(exported);
      } catch (error) {
        logger.error(`Failed to export to ${platformConfig.name}:`, { error });
      }
    }

    return exports;
  }

  /**
   * Export multiple clips to all platforms
   */
  async exportAllClips(
    clips: ClippedVideo[],
    suggestions: ClipSuggestion[],
    captions: Caption[],
    options: Partial<ExportOptions> = {}
  ): Promise<ExportedVideo[]> {
    const allExports: ExportedVideo[] = [];

    for (let i = 0; i < clips.length; i++) {
      logProgress('Exporting clips', i + 1, clips.length);

      const clip = clips[i];
      const suggestion = suggestions.find((s) => s.id === clip.clipSuggestionId);
      const caption = captions.find((c) => c.clipId === clip.id);

      if (!suggestion) {
        logger.warn(`No suggestion found for clip ${clip.id}`);
        continue;
      }

      const exports = await this.exportClip(clip, suggestion, caption, options);
      allExports.push(...exports);
    }

    logSuccess(`Exported ${allExports.length} videos across all platforms`);
    return allExports;
  }

  /**
   * Export to a specific platform format
   */
  private async exportToPlatform(
    clip: ClippedVideo,
    suggestion: ClipSuggestion,
    platform: Platform,
    platformConfig: PlatformConfig,
    caption?: Caption,
    options?: ExportOptions
  ): Promise<ExportedVideo> {
    const exportId = nanoid(8);
    const safeTitle = sanitizeFilename(clip.title);
    const outputDir = getOutputPath(clip.sourceVideoId, 'exports', platform);
    await ensureDir(outputDir);

    const outputPath = path.join(outputDir, `${exportId}_${safeTitle}.mp4`);

    logStep(`Export ${platformConfig.name}`, `Processing: ${clip.title}`);

    await new Promise<void>((resolve, reject) => {
      let command = ffmpeg(clip.outputPath);

      // Build video filters
      const videoFilters: string[] = [];

      // Scale and crop to target aspect ratio
      const scaleFilter = this.buildScaleFilter(platformConfig);
      videoFilters.push(scaleFilter);

      // Burn in captions if requested and available
      if (options?.burnCaptions && caption && caption.format === 'ass') {
        // Use ASS subtitles for burning
        videoFilters.push(`ass='${caption.outputPath.replace(/'/g, "'\\''")}'`);
      }

      // Add watermark if specified
      if (options?.watermark?.text) {
        const watermarkFilter = this.buildTextWatermarkFilter(
          options.watermark.text,
          options.watermark.position || 'bottom-right',
          options.watermark.opacity || 0.7
        );
        videoFilters.push(watermarkFilter);
      }

      // Apply video filters
      if (videoFilters.length > 0) {
        command = command.videoFilters(videoFilters);
      }

      // Set output options
      const maxDuration = Math.min(clip.duration, platformConfig.maxDuration);

      command = command
        .duration(maxDuration)
        .videoCodec(platformConfig.codec)
        .audioCodec('aac')
        .audioBitrate(platformConfig.audioBitrate)
        .outputOptions([
          `-crf ${options?.quality || 20}`,
          '-preset medium',
          '-movflags +faststart',
          '-pix_fmt yuv420p', // Compatibility
          `-maxrate ${platformConfig.videoBitrate}`,
          `-bufsize ${platformConfig.videoBitrate}`,
        ]);

      command
        .output(outputPath)
        .on('start', (cmdline) => {
          logger.debug(`FFmpeg: ${cmdline}`);
        })
        .on('progress', (progress) => {
          if (progress.percent) {
            logger.debug(`Progress: ${Math.round(progress.percent)}%`);
          }
        })
        .on('error', (err) => {
          reject(new Error(`Export error: ${err.message}`));
        })
        .on('end', () => {
          resolve();
        })
        .run();
    });

    // Get file size
    const fileSize = await getFileSize(outputPath);

    const exported: ExportedVideo = {
      id: exportId,
      clipId: clip.id,
      platform,
      outputPath,
      width: platformConfig.width,
      height: platformConfig.height,
      duration: Math.min(clip.duration, platformConfig.maxDuration),
      fileSize,
      hasCaptions: options?.burnCaptions && !!caption,
      metadata: {
        title: suggestion.title,
        description: `${suggestion.hook}\n\n${suggestion.hashtags.join(' ')}`,
        hashtags: suggestion.hashtags,
      },
      createdAt: new Date().toISOString(),
    };

    logger.info(
      `  → Exported to ${platformConfig.name}: ${formatBytes(fileSize)}`
    );

    return exported;
  }

  /**
   * Build FFmpeg scale filter for target aspect ratio
   */
  private buildScaleFilter(config: PlatformConfig): string {
    // Scale to fit within target dimensions, then pad to exact size
    if (config.aspectRatio === '9:16') {
      // Portrait (TikTok, Shorts, Reels)
      return `scale=${config.width}:${config.height}:force_original_aspect_ratio=decrease,pad=${config.width}:${config.height}:(ow-iw)/2:(oh-ih)/2:black`;
    } else if (config.aspectRatio === '1:1') {
      // Square (LinkedIn)
      return `scale=${config.width}:${config.height}:force_original_aspect_ratio=decrease,pad=${config.width}:${config.height}:(ow-iw)/2:(oh-ih)/2:black`;
    } else {
      // Landscape (16:9)
      return `scale=${config.width}:${config.height}:force_original_aspect_ratio=decrease,pad=${config.width}:${config.height}:(ow-iw)/2:(oh-ih)/2:black`;
    }
  }

  /**
   * Build text watermark filter
   */
  private buildTextWatermarkFilter(
    text: string,
    position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right',
    opacity: number
  ): string {
    let x: string, y: string;

    switch (position) {
      case 'top-left':
        x = '20';
        y = '20';
        break;
      case 'top-right':
        x = 'w-tw-20';
        y = '20';
        break;
      case 'bottom-left':
        x = '20';
        y = 'h-th-20';
        break;
      case 'bottom-right':
      default:
        x = 'w-tw-20';
        y = 'h-th-20';
        break;
    }

    const alpha = Math.round(opacity * 255)
      .toString(16)
      .padStart(2, '0');

    return `drawtext=text='${text}':fontsize=24:fontcolor=white@${opacity}:x=${x}:y=${y}:shadowcolor=black@0.5:shadowx=2:shadowy=2`;
  }

  /**
   * Create a compilation video from multiple clips
   */
  async createCompilation(
    clips: ClippedVideo[],
    platform: Platform,
    title: string
  ): Promise<ExportedVideo> {
    const config = PLATFORM_CONFIGS_MAP[platform];
    const exportId = nanoid(8);
    const outputDir = getOutputPath(clips[0].sourceVideoId, 'compilations');
    await ensureDir(outputDir);

    const outputPath = path.join(outputDir, `${exportId}_${sanitizeFilename(title)}.mp4`);

    logStep('Compilation', `Creating ${config.name} compilation from ${clips.length} clips...`);

    // Create a file list for concat
    const listFilePath = path.join(outputDir, `${exportId}_filelist.txt`);
    const { writeFile } = await import('fs/promises');
    const fileContent = clips.map((c) => `file '${c.outputPath}'`).join('\n');
    await writeFile(listFilePath, fileContent);

    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(listFilePath)
        .inputOptions(['-f concat', '-safe 0'])
        .videoFilters(this.buildScaleFilter(config))
        .videoCodec(config.codec)
        .audioCodec('aac')
        .audioBitrate(config.audioBitrate)
        .outputOptions([
          '-crf 20',
          '-preset medium',
          '-movflags +faststart',
        ])
        .output(outputPath)
        .on('error', (err) => reject(new Error(`Compilation error: ${err.message}`)))
        .on('end', () => resolve())
        .run();
    });

    const fileSize = await getFileSize(outputPath);
    const totalDuration = clips.reduce((sum, c) => sum + c.duration, 0);

    logSuccess(`Created compilation: ${formatBytes(fileSize)}`);

    return {
      id: exportId,
      clipId: 'compilation',
      platform,
      outputPath,
      width: config.width,
      height: config.height,
      duration: totalDuration,
      fileSize,
      hasCaptions: false,
      metadata: {
        title,
        hashtags: [],
      },
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Get platform configuration
   */
  getPlatformConfig(platform: Platform): PlatformConfig {
    return PLATFORM_CONFIGS_MAP[platform];
  }

  /**
   * Get all platform configurations
   */
  getAllPlatformConfigs(): Record<Platform, PlatformConfig> {
    return PLATFORM_CONFIGS_MAP;
  }
}

export const multiFormatExporter = new MultiFormatExporter();
