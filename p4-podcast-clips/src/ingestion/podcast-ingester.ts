// ============================================
// P4: Podcast Clip Factory - Unified Podcast Ingester
// ============================================

import type { PodcastEpisode, PodcastSource } from '../types/index.js';
import { RSSIngester } from './rss-ingester.js';
import { YouTubeIngester } from './youtube-ingester.js';
import { AudioFileIngester } from './audio-file-ingester.js';
import { logger, isYouTubeUrl, isValidUrl, fileExists } from '../utils/index.js';

export interface IngestOptions {
  limit?: number;
  download?: boolean;
  copyToOutput?: boolean;
}

export class PodcastIngester {
  private rssIngester: RSSIngester;
  private youtubeIngester: YouTubeIngester;
  private audioFileIngester: AudioFileIngester;

  constructor(downloadDir?: string) {
    this.rssIngester = new RSSIngester(downloadDir);
    this.youtubeIngester = new YouTubeIngester({ downloadDir });
    this.audioFileIngester = new AudioFileIngester({ downloadDir });
  }

  /**
   * Detect the source type from a URL or path
   */
  detectSourceType(source: string): PodcastSource['type'] {
    if (isYouTubeUrl(source)) {
      return 'youtube';
    }
    
    if (isValidUrl(source)) {
      // Check if it's an RSS feed (basic heuristic)
      if (source.includes('/feed') || 
          source.includes('/rss') || 
          source.endsWith('.xml') ||
          source.includes('anchor.fm') ||
          source.includes('spreaker.com') ||
          source.includes('libsyn.com') ||
          source.includes('podbean.com') ||
          source.includes('buzzsprout.com')) {
        return 'rss';
      }
      
      // Could be a direct audio file URL
      const audioExtensions = ['.mp3', '.m4a', '.wav', '.ogg'];
      if (audioExtensions.some(ext => source.toLowerCase().endsWith(ext))) {
        return 'file';
      }
      
      // Default to RSS for other URLs
      return 'rss';
    }
    
    // It's a file path
    return 'file';
  }

  /**
   * Ingest podcast content from any supported source
   */
  async ingest(source: string, options: IngestOptions = {}): Promise<PodcastEpisode[]> {
    const sourceType = this.detectSourceType(source);
    
    logger.info(`Detected source type: ${sourceType}`);

    switch (sourceType) {
      case 'youtube':
        return this.ingestYouTube(source, options);
      
      case 'rss':
        return this.ingestRSS(source, options);
      
      case 'file':
        return this.ingestFile(source, options);
      
      default:
        throw new Error(`Unsupported source type: ${sourceType}`);
    }
  }

  /**
   * Ingest from RSS feed
   */
  async ingestRSS(feedUrl: string, options: IngestOptions = {}): Promise<PodcastEpisode[]> {
    logger.info('Ingesting from RSS feed...');
    
    return this.rssIngester.ingestLatest(feedUrl, {
      limit: options.limit,
      download: options.download ?? true,
    });
  }

  /**
   * Ingest from YouTube
   */
  async ingestYouTube(url: string, options: IngestOptions = {}): Promise<PodcastEpisode[]> {
    logger.info('Ingesting from YouTube...');
    
    // Check if yt-dlp is available
    const available = await this.youtubeIngester.isAvailable();
    if (!available) {
      throw new Error(
        'yt-dlp is required for YouTube ingestion.\n' +
        'Install it with: brew install yt-dlp (macOS) or pip install yt-dlp'
      );
    }

    // Check if it's a playlist or single video
    const isPlaylist = url.includes('playlist') || url.includes('list=');
    
    if (isPlaylist) {
      return this.youtubeIngester.ingestPlaylist(url, options.limit || 10);
    } else {
      const episode = await this.youtubeIngester.ingest(url);
      return [episode];
    }
  }

  /**
   * Ingest from local file or directory
   */
  async ingestFile(filePath: string, options: IngestOptions = {}): Promise<PodcastEpisode[]> {
    logger.info('Ingesting from local file(s)...');
    
    const { stat } = await import('fs/promises');
    const stats = await stat(filePath);
    
    if (stats.isDirectory()) {
      return this.audioFileIngester.ingestDirectory(filePath, {
        recursive: true,
        copyToOutput: options.copyToOutput,
      });
    } else {
      const episode = await this.audioFileIngester.ingest(filePath, {
        copyToOutput: options.copyToOutput,
      });
      return [episode];
    }
  }

  /**
   * Ingest from multiple sources
   */
  async ingestMultiple(
    sources: string[], 
    options: IngestOptions = {}
  ): Promise<PodcastEpisode[]> {
    const allEpisodes: PodcastEpisode[] = [];
    
    for (let i = 0; i < sources.length; i++) {
      logger.step(i + 1, sources.length, `Processing source: ${sources[i]}`);
      
      try {
        const episodes = await this.ingest(sources[i], options);
        allEpisodes.push(...episodes);
      } catch (error) {
        logger.error(`Failed to ingest source: ${(error as Error).message}`);
      }
    }
    
    logger.success(`Total episodes ingested: ${allEpisodes.length}`);
    return allEpisodes;
  }

  /**
   * Get episode info without downloading
   */
  async getInfo(source: string): Promise<{ type: string; episodes: Partial<PodcastEpisode>[] }> {
    const sourceType = this.detectSourceType(source);
    
    switch (sourceType) {
      case 'youtube': {
        const metadata = await this.youtubeIngester.getMetadata(source);
        return {
          type: 'youtube',
          episodes: [{
            title: metadata.title,
            description: metadata.description,
            duration: metadata.duration,
          }],
        };
      }
      
      case 'rss': {
        const episodes = await this.rssIngester.getEpisodes(source);
        return {
          type: 'rss',
          episodes: episodes.map(ep => ({
            title: ep.title,
            description: ep.description,
            duration: ep.duration,
            publishDate: ep.publishDate,
          })),
        };
      }
      
      case 'file': {
        const { stat } = await import('fs/promises');
        const stats = await stat(source);
        
        if (stats.isDirectory()) {
          return {
            type: 'directory',
            episodes: [], // Would need to scan directory
          };
        }
        
        const metadata = await this.audioFileIngester.getMetadata(source);
        return {
          type: 'file',
          episodes: [{
            title: source.split('/').pop(),
            duration: metadata.duration,
          }],
        };
      }
      
      default:
        throw new Error(`Unsupported source type: ${sourceType}`);
    }
  }
}
