import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import { nanoid } from 'nanoid';
import { config, getTempPath, getOutputPath } from '../config/index.js';
import { logger, logStep, logSuccess, logProgress } from '../utils/logger.js';
import { ensureDir, sanitizeFilename, formatDuration } from '../utils/fs.js';
import type {
  ClipSuggestion,
  ClippedVideo,
  IngestedVideo,
  AnalysisResult,
} from '../types/index.js';

// Set ffmpeg paths
ffmpeg.setFfmpegPath(config.paths.ffmpeg);
ffmpeg.setFfprobePath(config.paths.ffprobe);

export interface ClipOptions {
  /** Add fade in/out effects */
  fade?: boolean;
  /** Fade duration in seconds */
  fadeDuration?: number;
  /** Normalize audio levels */
  normalizeAudio?: boolean;
  /** Output video codec */
  videoCodec?: string;
  /** Output audio codec */
  audioCodec?: string;
  /** Video quality (CRF for x264, 0-51, lower is better) */
  quality?: number;
}

const DEFAULT_CLIP_OPTIONS: ClipOptions = {
  fade: true,
  fadeDuration: 0.5,
  normalizeAudio: true,
  videoCodec: 'libx264',
  audioCodec: 'aac',
  quality: 23,
};

export class VideoClipper {
  /**
   * Create clips from a video based on analysis results
   */
  async createClips(
    video: IngestedVideo,
    analysis: AnalysisResult,
    options: ClipOptions = {}
  ): Promise<ClippedVideo[]> {
    const mergedOptions = { ...DEFAULT_CLIP_OPTIONS, ...options };
    const clipsDir = getOutputPath(video.id, 'clips');
    await ensureDir(clipsDir);

    logStep('Video Clipping', `Creating ${analysis.clips.length} clips from source video...`);

    const clippedVideos: ClippedVideo[] = [];

    for (let i = 0; i < analysis.clips.length; i++) {
      const clip = analysis.clips[i];
      logProgress('Clipping', i + 1, analysis.clips.length);

      try {
        const clippedVideo = await this.createSingleClip(
          video,
          clip,
          clipsDir,
          mergedOptions
        );
        clippedVideos.push(clippedVideo);
      } catch (error) {
        logger.error(`Failed to create clip "${clip.title}":`, { error });
      }
    }

    logSuccess(`Created ${clippedVideos.length} clips`);
    return clippedVideos;
  }

  /**
   * Create a single clip from the source video
   */
  async createSingleClip(
    video: IngestedVideo,
    clip: ClipSuggestion,
    outputDir: string,
    options: ClipOptions
  ): Promise<ClippedVideo> {
    const clipId = nanoid(8);
    const safeTitle = sanitizeFilename(clip.title);
    const outputPath = path.join(outputDir, `${clipId}_${safeTitle}.mp4`);

    await new Promise<void>((resolve, reject) => {
      let command = ffmpeg(video.localPath)
        .setStartTime(clip.startTime)
        .setDuration(clip.duration)
        .videoCodec(options.videoCodec || 'libx264')
        .audioCodec(options.audioCodec || 'aac')
        .outputOptions([
          `-crf ${options.quality || 23}`,
          '-preset medium',
          '-movflags +faststart',
        ]);

      // Add audio normalization
      if (options.normalizeAudio) {
        command = command.audioFilters('loudnorm=I=-16:LRA=11:TP=-1.5');
      }

      // Add video filters (fade effects)
      const videoFilters: string[] = [];

      if (options.fade) {
        const fadeDuration = options.fadeDuration || 0.5;
        videoFilters.push(`fade=t=in:st=0:d=${fadeDuration}`);
        videoFilters.push(`fade=t=out:st=${clip.duration - fadeDuration}:d=${fadeDuration}`);
      }

      if (videoFilters.length > 0) {
        command = command.videoFilters(videoFilters);
      }

      command
        .output(outputPath)
        .on('start', (cmdline) => {
          logger.debug(`FFmpeg command: ${cmdline}`);
        })
        .on('progress', (progress) => {
          if (progress.percent) {
            logger.debug(`Clip progress: ${Math.round(progress.percent)}%`);
          }
        })
        .on('error', (err) => {
          reject(new Error(`FFmpeg error: ${err.message}`));
        })
        .on('end', () => {
          resolve();
        })
        .run();
    });

    return {
      id: clipId,
      sourceVideoId: video.id,
      clipSuggestionId: clip.id,
      startTime: clip.startTime,
      endTime: clip.endTime,
      duration: clip.duration,
      outputPath,
      title: clip.title,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Create a clip with custom start/end times
   */
  async createCustomClip(
    video: IngestedVideo,
    startTime: number,
    endTime: number,
    title: string,
    options: ClipOptions = {}
  ): Promise<ClippedVideo> {
    const mergedOptions = { ...DEFAULT_CLIP_OPTIONS, ...options };
    const clipsDir = getOutputPath(video.id, 'clips');
    await ensureDir(clipsDir);

    const clip: ClipSuggestion = {
      id: nanoid(8),
      startTime,
      endTime,
      duration: endTime - startTime,
      title,
      hook: '',
      transcript: '',
      viralScore: 0,
      engagementFactors: [],
      suggestedPlatforms: ['youtube_shorts'],
      hashtags: [],
      category: 'custom',
    };

    return this.createSingleClip(video, clip, clipsDir, mergedOptions);
  }

  /**
   * Extract a frame as thumbnail
   */
  async extractThumbnail(
    videoPath: string,
    timestamp: number,
    outputPath: string
  ): Promise<string> {
    await ensureDir(path.dirname(outputPath));

    await new Promise<void>((resolve, reject) => {
      ffmpeg(videoPath)
        .setStartTime(timestamp)
        .frames(1)
        .size('1280x720')
        .output(outputPath)
        .on('error', (err) => reject(new Error(`Thumbnail error: ${err.message}`)))
        .on('end', () => resolve())
        .run();
    });

    return outputPath;
  }

  /**
   * Get video duration using ffprobe
   */
  async getVideoDuration(videoPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(videoPath, (err, metadata) => {
        if (err) {
          reject(new Error(`FFprobe error: ${err.message}`));
        } else {
          resolve(metadata.format.duration || 0);
        }
      });
    });
  }

  /**
   * Concatenate multiple clips into one video
   */
  async concatenateClips(
    clips: ClippedVideo[],
    outputPath: string,
    transition?: 'fade' | 'none'
  ): Promise<string> {
    await ensureDir(path.dirname(outputPath));

    const inputFiles = clips.map((c) => c.outputPath);
    const listFile = getTempPath('concat', 'filelist.txt');
    
    // Create file list for concat
    const { writeFile } = await import('fs/promises');
    const fileContent = inputFiles.map((f) => `file '${f}'`).join('\n');
    await writeFile(listFile, fileContent);

    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(listFile)
        .inputOptions(['-f concat', '-safe 0'])
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-crf 23', '-preset medium'])
        .output(outputPath)
        .on('error', (err) => reject(new Error(`Concat error: ${err.message}`)))
        .on('end', () => resolve())
        .run();
    });

    return outputPath;
  }
}

export const videoClipper = new VideoClipper();
