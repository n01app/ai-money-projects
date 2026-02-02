import cron from 'node-cron';
import { config } from '../config';
import { CuratedContent, PipelineResult, ExportPlatform } from '../types';
import { redditCurator, RedditCurator } from '../curator/reddit-curator';
import { videoDownloader, VideoDownloader } from '../downloader/video-downloader';
import { videoProcessor, VideoProcessor } from '../processor/video-processor';
import { musicLibrary, MusicLibrary } from '../processor/music-library';
import { logger, logScheduler, logError } from '../utils/logger';
import fs from 'fs/promises';
import path from 'path';

export interface SchedulerOptions {
  cronExpression?: string;
  postsPerRun?: number;
  platforms?: ExportPlatform[];
  addMusic?: boolean;
  autoStart?: boolean;
}

export interface ContentPipelineOptions {
  skipDownload?: boolean;
  skipProcessing?: boolean;
  addMusic?: boolean;
  platforms?: ExportPlatform[];
}

/**
 * Content Scheduler - Orchestrates the full pipeline
 */
export class ContentScheduler {
  private cronJob: cron.ScheduledTask | null = null;
  private curator: RedditCurator;
  private downloader: VideoDownloader;
  private processor: VideoProcessor;
  private music: MusicLibrary;
  private options: SchedulerOptions;
  private isRunning: boolean = false;
  private processedIds: Set<string> = new Set();

  constructor(options?: SchedulerOptions) {
    this.curator = redditCurator;
    this.downloader = videoDownloader;
    this.processor = videoProcessor;
    this.music = musicLibrary;
    
    this.options = {
      cronExpression: config.schedule.cronExpression,
      postsPerRun: config.content.maxPostsPerRun,
      platforms: ['tiktok', 'instagram', 'youtube-shorts'],
      addMusic: false,
      autoStart: false,
      ...options,
    };
  }

  /**
   * Initialize scheduler and load state
   */
  async init(): Promise<void> {
    await this.loadProcessedIds();
    await this.music.init();
    logScheduler('Initialized', { 
      cronExpression: this.options.cronExpression,
      postsPerRun: this.options.postsPerRun,
    });
  }

  /**
   * Start the scheduler
   */
  start(): void {
    if (this.cronJob) {
      logScheduler('Scheduler already running', {});
      return;
    }

    this.cronJob = cron.schedule(this.options.cronExpression!, async () => {
      await this.runPipeline();
    });

    logScheduler('Scheduler started', { 
      schedule: this.options.cronExpression 
    });
  }

  /**
   * Stop the scheduler
   */
  stop(): void {
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
      logScheduler('Scheduler stopped', {});
    }
  }

  /**
   * Run the full pipeline once
   */
  async runPipeline(options?: ContentPipelineOptions): Promise<PipelineResult[]> {
    if (this.isRunning) {
      logScheduler('Pipeline already running, skipping', {});
      return [];
    }

    this.isRunning = true;
    const startTime = Date.now();
    const results: PipelineResult[] = [];

    logScheduler('Pipeline started', { 
      postsPerRun: this.options.postsPerRun 
    });

    try {
      // Step 1: Curate content from Reddit
      const curatedContent = await this.curator.curatePosts(this.options.postsPerRun);
      
      // Filter out already processed content
      const newContent = curatedContent.filter(
        c => !this.processedIds.has(c.redditPost.id)
      );

      logScheduler('Curated new content', { 
        total: curatedContent.length,
        new: newContent.length,
        skipped: curatedContent.length - newContent.length,
      });

      // Process each content item
      for (const content of newContent) {
        const result = await this.processContent(content, options);
        results.push(result);
        
        if (result.success) {
          this.processedIds.add(content.redditPost.id);
        }
      }

      await this.saveProcessedIds();

      const duration = (Date.now() - startTime) / 1000;
      const successful = results.filter(r => r.success).length;

      logScheduler('Pipeline completed', {
        duration: `${duration.toFixed(2)}s`,
        processed: results.length,
        successful,
        failed: results.length - successful,
      });

    } catch (error) {
      logError('Scheduler', error as Error, { action: 'runPipeline' });
    } finally {
      this.isRunning = false;
    }

    return results;
  }

  /**
   * Process a single content item through the full pipeline
   */
  async processContent(
    content: CuratedContent,
    options?: ContentPipelineOptions
  ): Promise<PipelineResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    const exportedFiles = new Map<ExportPlatform, string>();
    const opts = { ...this.options, ...options };

    logScheduler('Processing content', {
      id: content.id,
      postId: content.redditPost.id,
      title: content.redditPost.title.slice(0, 50),
    });

    try {
      // Step 1: Download video
      if (!opts.skipDownload) {
        content.status = 'downloading';
        const downloadResult = await this.downloader.download(content);

        if (!downloadResult.success) {
          throw new Error(`Download failed: ${downloadResult.error}`);
        }

        content.localVideoPath = downloadResult.outputPath;
        content.status = 'downloaded';
      }

      // Step 2: Process video (convert to 9:16)
      if (!opts.skipProcessing && content.localVideoPath) {
        content.status = 'processing';
        const processResult = await this.processor.process(
          content.localVideoPath,
          content.id
        );

        if (!processResult.success) {
          throw new Error(`Processing failed: ${processResult.error}`);
        }

        content.processedVideoPath = processResult.outputPath;
        
        if (processResult.metadata) {
          content.metadata.processedDuration = processResult.metadata.duration;
          content.metadata.processedResolution = processResult.metadata.resolution;
        }

        content.status = 'processed';
      }

      // Step 3: Add music (optional)
      if (opts.addMusic && content.processedVideoPath) {
        const musicTrack = this.music.getTrackForDuration(
          content.metadata.processedDuration || 60
        );

        if (musicTrack) {
          const musicOutputPath = content.processedVideoPath.replace(
            '_processed.mp4',
            '_with_music.mp4'
          );

          const musicResult = await this.processor.addMusic(
            content.processedVideoPath,
            musicTrack.path,
            musicOutputPath
          );

          if (musicResult.success) {
            content.processedVideoPath = musicOutputPath;
            content.metadata.musicTrack = musicTrack.name;
          }
        }
      }

      // Step 4: Export for platforms
      if (content.processedVideoPath && opts.platforms) {
        for (const platform of opts.platforms) {
          const exportResult = await this.exportForPlatform(
            content,
            platform
          );

          if (exportResult.success && exportResult.outputPath) {
            exportedFiles.set(platform, exportResult.outputPath);
          } else {
            errors.push(`Export to ${platform} failed: ${exportResult.error}`);
          }
        }
      }

      content.status = 'exported';
      content.processedAt = new Date();

      return {
        success: true,
        content,
        exportedFiles,
        errors,
        duration: (Date.now() - startTime) / 1000,
      };

    } catch (error) {
      content.status = 'failed';
      content.error = (error as Error).message;
      errors.push((error as Error).message);

      logError('Scheduler', error as Error, { contentId: content.id });

      return {
        success: false,
        content,
        exportedFiles,
        errors,
        duration: (Date.now() - startTime) / 1000,
      };
    }
  }

  /**
   * Export content for a specific platform
   */
  private async exportForPlatform(
    content: CuratedContent,
    platform: ExportPlatform
  ): Promise<{ success: boolean; outputPath?: string; error?: string }> {
    if (!content.processedVideoPath) {
      return { success: false, error: 'No processed video available' };
    }

    const exportsDir = path.join(config.directories.exports, platform);
    await fs.mkdir(exportsDir, { recursive: true });

    const outputPath = path.join(exportsDir, `${content.id}.mp4`);

    try {
      const result = await this.processor.processForPlatform(
        content.processedVideoPath,
        content.id,
        platform
      );

      if (result.success && result.outputPath) {
        // Move to exports directory
        await fs.rename(result.outputPath, outputPath);
        
        // Save metadata
        await this.saveExportMetadata(content, platform, outputPath);

        return { success: true, outputPath };
      }

      return { success: false, error: result.error };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Save export metadata for uploading
   */
  private async saveExportMetadata(
    content: CuratedContent,
    platform: ExportPlatform,
    videoPath: string
  ): Promise<void> {
    const metadataPath = videoPath.replace('.mp4', '.json');
    
    const metadata = {
      id: content.id,
      platform,
      redditPostId: content.redditPost.id,
      redditUrl: content.redditPost.permalink,
      title: content.redditPost.title,
      caption: content.metadata.caption,
      hashtags: content.metadata.hashtags,
      curatedAt: content.curatedAt.toISOString(),
      processedAt: content.processedAt?.toISOString(),
      duration: content.metadata.processedDuration,
      musicTrack: content.metadata.musicTrack,
      originalAuthor: content.redditPost.author,
      subreddit: content.redditPost.subreddit,
    };

    await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2));
  }

  /**
   * Load previously processed post IDs
   */
  private async loadProcessedIds(): Promise<void> {
    const stateFile = path.join(config.directories.output, 'processed_ids.json');
    
    try {
      const data = await fs.readFile(stateFile, 'utf-8');
      const ids = JSON.parse(data);
      this.processedIds = new Set(ids);
      logScheduler('Loaded processed IDs', { count: this.processedIds.size });
    } catch {
      this.processedIds = new Set();
    }
  }

  /**
   * Save processed post IDs
   */
  private async saveProcessedIds(): Promise<void> {
    const stateFile = path.join(config.directories.output, 'processed_ids.json');
    await fs.mkdir(config.directories.output, { recursive: true });
    
    const ids = Array.from(this.processedIds);
    await fs.writeFile(stateFile, JSON.stringify(ids, null, 2));
  }

  /**
   * Clear processed IDs (for reprocessing)
   */
  async clearProcessedIds(): Promise<void> {
    this.processedIds.clear();
    await this.saveProcessedIds();
    logScheduler('Cleared processed IDs', {});
  }

  /**
   * Get scheduler status
   */
  getStatus(): {
    isRunning: boolean;
    isScheduled: boolean;
    processedCount: number;
    nextRun?: string;
  } {
    return {
      isRunning: this.isRunning,
      isScheduled: this.cronJob !== null,
      processedCount: this.processedIds.size,
    };
  }

  /**
   * Cleanup old files
   */
  async cleanup(maxAgeHours: number = 24): Promise<void> {
    await this.downloader.cleanup(maxAgeHours);
    logScheduler('Cleanup complete', { maxAgeHours });
  }
}

// Export singleton
export const contentScheduler = new ContentScheduler();
