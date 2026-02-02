import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { VideoProject, Fact, Script } from '../types/index.js';
import { logger, ensureDir, writeJSON, readJSON, fileExists } from '../utils/index.js';

/**
 * Published video metadata
 */
interface PublishedVideo {
  id: string;
  projectId: string;
  factId: string;
  title: string;
  description: string;
  hashtags: string[];
  videoPath: string;
  platform: 'tiktok' | 'youtube' | 'instagram' | 'all';
  status: 'draft' | 'scheduled' | 'published';
  scheduledAt?: string;
  publishedAt?: string;
  publishedUrl?: string;
  createdAt: string;
}

/**
 * Publisher queue
 */
interface PublisherQueue {
  videos: PublishedVideo[];
  lastUpdated: string;
}

/**
 * Publisher - Manages video publishing workflow
 */
export class Publisher {
  private queuePath: string;
  private exportDir: string;

  constructor() {
    this.queuePath = path.join(config.PATHS.output, 'publish-queue.json');
    this.exportDir = path.join(config.PATHS.output, 'ready-to-publish');
  }

  /**
   * Initializes the publisher
   */
  async initialize(): Promise<void> {
    await ensureDir(this.exportDir);
    
    if (!(await fileExists(this.queuePath))) {
      await this.saveQueue({ videos: [], lastUpdated: new Date().toISOString() });
    }
    
    logger.info('Publisher initialized');
  }

  /**
   * Loads the queue from disk
   */
  private async loadQueue(): Promise<PublisherQueue> {
    return readJSON<PublisherQueue>(this.queuePath);
  }

  /**
   * Saves the queue to disk
   */
  private async saveQueue(queue: PublisherQueue): Promise<void> {
    queue.lastUpdated = new Date().toISOString();
    await writeJSON(this.queuePath, queue);
  }

  /**
   * Prepares a video for publishing
   */
  async prepareForPublishing(
    project: VideoProject,
    fact: Fact,
    script: Script,
    options: {
      title?: string;
      description?: string;
      hashtags?: string[];
      platform?: 'tiktok' | 'youtube' | 'instagram' | 'all';
    } = {}
  ): Promise<PublishedVideo> {
    await this.initialize();

    const {
      title = this.generateTitle(fact),
      description = this.generateDescription(fact, script),
      hashtags = this.generateHashtags(fact),
      platform = 'all',
    } = options;

    // Copy video to export directory with a clean filename
    const cleanFilename = this.sanitizeFilename(title);
    const exportFilename = `${cleanFilename}_${uuidv4().slice(0, 8)}.${config.VIDEO_FORMAT}`;
    const exportPath = path.join(this.exportDir, exportFilename);

    if (project.outputPath) {
      await fs.copyFile(project.outputPath, exportPath);
    }

    const published: PublishedVideo = {
      id: uuidv4(),
      projectId: project.id,
      factId: fact.id,
      title,
      description,
      hashtags,
      videoPath: exportPath,
      platform,
      status: 'draft',
      createdAt: new Date().toISOString(),
    };

    // Add to queue
    const queue = await this.loadQueue();
    queue.videos.push(published);
    await this.saveQueue(queue);

    logger.info(`Video prepared for publishing: ${published.id}`);
    return published;
  }

  /**
   * Generates a title from fact
   */
  private generateTitle(fact: Fact): string {
    const prefixes = [
      'Did You Know?',
      'Mind-Blowing Fact',
      'This Will Surprise You',
      'Crazy Fact Alert',
      'You Won\'t Believe This',
    ];
    
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    return `${prefix} #${fact.category}`;
  }

  /**
   * Generates a description from fact and script
   */
  private generateDescription(fact: Fact, script: Script): string {
    return `${script.hook}\n\n${fact.fact}\n\nFollow for more amazing facts! 🧠✨`;
  }

  /**
   * Generates hashtags from fact
   */
  private generateHashtags(fact: Fact): string[] {
    const baseHashtags = [
      '#didyouknow',
      '#facts',
      '#funfacts',
      '#mindblown',
      '#learnontiktok',
      '#education',
      '#interesting',
    ];

    const categoryHashtags = {
      Science: ['#science', '#sciencefacts', '#stem'],
      History: ['#history', '#historyfacts', '#historylovers'],
      Animals: ['#animals', '#animalfacts', '#wildlife'],
      Space: ['#space', '#spacefacts', '#astronomy'],
      Technology: ['#technology', '#techfacts', '#tech'],
      'Human Body': ['#humanbody', '#anatomy', '#health'],
    };

    const specific = categoryHashtags[fact.category as keyof typeof categoryHashtags] || [];
    const tagHashtags = fact.tags.map((tag) => `#${tag.replace(/\s+/g, '')}`);

    return [...baseHashtags, ...specific, ...tagHashtags].slice(0, 15);
  }

  /**
   * Sanitizes a string for use as a filename
   */
  private sanitizeFilename(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 50);
  }

  /**
   * Gets all videos in the queue
   */
  async getQueue(): Promise<PublishedVideo[]> {
    await this.initialize();
    const queue = await this.loadQueue();
    return queue.videos;
  }

  /**
   * Gets videos by status
   */
  async getVideosByStatus(
    status: PublishedVideo['status']
  ): Promise<PublishedVideo[]> {
    const queue = await this.loadQueue();
    return queue.videos.filter((v) => v.status === status);
  }

  /**
   * Updates video status
   */
  async updateStatus(
    videoId: string,
    status: PublishedVideo['status'],
    publishedUrl?: string
  ): Promise<void> {
    const queue = await this.loadQueue();
    const video = queue.videos.find((v) => v.id === videoId);

    if (!video) {
      throw new Error(`Video not found: ${videoId}`);
    }

    video.status = status;
    
    if (status === 'published') {
      video.publishedAt = new Date().toISOString();
      if (publishedUrl) {
        video.publishedUrl = publishedUrl;
      }
    }

    await this.saveQueue(queue);
    logger.info(`Updated video status: ${videoId} -> ${status}`);
  }

  /**
   * Schedules a video for publishing
   */
  async scheduleVideo(videoId: string, scheduledAt: Date): Promise<void> {
    const queue = await this.loadQueue();
    const video = queue.videos.find((v) => v.id === videoId);

    if (!video) {
      throw new Error(`Video not found: ${videoId}`);
    }

    video.status = 'scheduled';
    video.scheduledAt = scheduledAt.toISOString();

    await this.saveQueue(queue);
    logger.info(`Scheduled video: ${videoId} for ${scheduledAt.toISOString()}`);
  }

  /**
   * Removes a video from the queue
   */
  async removeFromQueue(videoId: string): Promise<void> {
    const queue = await this.loadQueue();
    queue.videos = queue.videos.filter((v) => v.id !== videoId);
    await this.saveQueue(queue);
    logger.info(`Removed video from queue: ${videoId}`);
  }

  /**
   * Exports video metadata for external uploaders
   */
  async exportMetadata(videoId: string): Promise<string> {
    const queue = await this.loadQueue();
    const video = queue.videos.find((v) => v.id === videoId);

    if (!video) {
      throw new Error(`Video not found: ${videoId}`);
    }

    const metadataPath = video.videoPath.replace(`.${config.VIDEO_FORMAT}`, '_metadata.json');
    
    const metadata = {
      title: video.title,
      description: video.description,
      hashtags: video.hashtags,
      hashtagString: video.hashtags.join(' '),
      platform: video.platform,
      createdAt: video.createdAt,
    };

    await writeJSON(metadataPath, metadata);
    logger.info(`Exported metadata: ${metadataPath}`);

    return metadataPath;
  }

  /**
   * Gets queue statistics
   */
  async getStats(): Promise<{
    total: number;
    draft: number;
    scheduled: number;
    published: number;
    byPlatform: Record<string, number>;
  }> {
    const queue = await this.loadQueue();

    const byPlatform: Record<string, number> = {};
    let draft = 0;
    let scheduled = 0;
    let published = 0;

    for (const video of queue.videos) {
      byPlatform[video.platform] = (byPlatform[video.platform] || 0) + 1;

      switch (video.status) {
        case 'draft':
          draft++;
          break;
        case 'scheduled':
          scheduled++;
          break;
        case 'published':
          published++;
          break;
      }
    }

    return {
      total: queue.videos.length,
      draft,
      scheduled,
      published,
      byPlatform,
    };
  }

  /**
   * Creates a batch export of all draft videos
   */
  async batchExport(): Promise<string[]> {
    const drafts = await this.getVideosByStatus('draft');
    const exportedPaths: string[] = [];

    for (const video of drafts) {
      const metadataPath = await this.exportMetadata(video.id);
      exportedPaths.push(video.videoPath, metadataPath);
    }

    logger.info(`Batch exported ${drafts.length} videos`);
    return exportedPaths;
  }
}

// Singleton instance
let publisherInstance: Publisher | null = null;

/**
 * Gets the singleton publisher instance
 */
export function getPublisher(): Publisher {
  if (!publisherInstance) {
    publisherInstance = new Publisher();
  }
  return publisherInstance;
}

export default Publisher;
