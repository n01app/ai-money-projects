import { youtubeDownloader, YouTubeDownloader } from './youtube-downloader.js';
import { localIngester, LocalIngester } from './local-ingester.js';
import type { IngestedVideo, VideoSource } from '../types/index.js';
import { logger } from '../utils/logger.js';

export { YouTubeDownloader, youtubeDownloader } from './youtube-downloader.js';
export { LocalIngester, localIngester } from './local-ingester.js';

/**
 * Unified video ingestion service
 * Handles both YouTube downloads and local file uploads
 */
export class VideoIngestionService {
  private youtubeDownloader: YouTubeDownloader;
  private localIngester: LocalIngester;

  constructor() {
    this.youtubeDownloader = new YouTubeDownloader();
    this.localIngester = new LocalIngester();
  }

  /**
   * Ingest a video from any supported source
   */
  async ingest(source: VideoSource): Promise<IngestedVideo> {
    logger.info(`Ingesting video from ${source.type} source`);

    switch (source.type) {
      case 'youtube':
        return this.youtubeDownloader.download(source.url);

      case 'local':
        return this.localIngester.ingest(source.path);

      default:
        throw new Error(`Unsupported source type: ${(source as any).type}`);
    }
  }

  /**
   * Auto-detect source type from input string
   */
  detectSourceType(input: string): VideoSource {
    // Check if it's a YouTube URL
    const youtubePatterns = [
      /youtube\.com\/watch/,
      /youtu\.be\//,
      /youtube\.com\/shorts/,
      /youtube\.com\/embed/,
    ];

    for (const pattern of youtubePatterns) {
      if (pattern.test(input)) {
        return {
          type: 'youtube',
          url: input,
        };
      }
    }

    // Assume it's a local file path
    return {
      type: 'local',
      path: input,
    };
  }

  /**
   * Ingest from string (auto-detect source type)
   */
  async ingestFromString(input: string): Promise<IngestedVideo> {
    const source = this.detectSourceType(input);
    return this.ingest(source);
  }
}

export const videoIngestionService = new VideoIngestionService();
