// ============================================
// P4: Podcast Clip Factory - RSS Feed Ingester
// ============================================

import Parser from 'rss-parser';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import path from 'path';
import type { PodcastEpisode, RSSFeed, RSSFeedItem } from '../types/index.js';
import { config } from '../config/index.js';
import { logger, ensureDir, generateId } from '../utils/index.js';

type CustomFeed = {
  title: string;
  description?: string;
  link?: string;
};

type CustomItem = RSSFeedItem;

export class RSSIngester {
  private parser: Parser<CustomFeed, CustomItem>;
  private downloadDir: string;

  constructor(downloadDir?: string) {
    this.parser = new Parser<CustomFeed, CustomItem>({
      customFields: {
        item: [
          ['itunes:duration', 'itunes.duration'],
          ['itunes:summary', 'itunes.summary'],
          ['itunes:episode', 'itunes.episode'],
          ['itunes:season', 'itunes.season'],
        ],
      },
    });
    this.downloadDir = downloadDir || path.join(config.paths.output, 'downloads');
  }

  /**
   * Parse an RSS feed and return feed metadata with episodes
   */
  async parseFeed(feedUrl: string): Promise<RSSFeed> {
    logger.info(`Parsing RSS feed: ${feedUrl}`);
    
    try {
      const feed = await this.parser.parseURL(feedUrl);
      
      const items: RSSFeedItem[] = feed.items.map(item => ({
        title: item.title || 'Untitled Episode',
        link: item.link,
        pubDate: item.pubDate,
        enclosure: item.enclosure,
        itunes: item.itunes as RSSFeedItem['itunes'],
        guid: item.guid,
        content: item.content,
      }));

      logger.success(`Found ${items.length} episodes in feed: ${feed.title}`);
      
      return {
        title: feed.title || 'Unknown Podcast',
        description: feed.description,
        link: feed.link,
        items,
      };
    } catch (error) {
      logger.error(`Failed to parse RSS feed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Get podcast episodes from RSS feed
   */
  async getEpisodes(feedUrl: string, limit?: number): Promise<PodcastEpisode[]> {
    const feed = await this.parseFeed(feedUrl);
    
    let items = feed.items.filter(item => item.enclosure?.url);
    
    if (limit) {
      items = items.slice(0, limit);
    }

    return items.map(item => this.mapToEpisode(item, feedUrl));
  }

  /**
   * Download an episode's audio file
   */
  async downloadEpisode(episode: PodcastEpisode): Promise<string> {
    if (!episode.audioUrl) {
      throw new Error(`No audio URL for episode: ${episode.title}`);
    }

    await ensureDir(this.downloadDir);
    
    const ext = this.getAudioExtension(episode.audioUrl);
    const filename = `${episode.id}${ext}`;
    const outputPath = path.join(this.downloadDir, filename);

    logger.info(`Downloading: ${episode.title}`);
    logger.debug(`URL: ${episode.audioUrl}`);
    logger.debug(`Output: ${outputPath}`);

    try {
      const response = await fetch(episode.audioUrl);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error('No response body');
      }

      const fileStream = createWriteStream(outputPath);
      
      // Convert web stream to node stream and pipe
      const reader = response.body.getReader();
      const nodeStream = new ReadableStream({
        async pull(controller) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
          } else {
            controller.enqueue(value);
          }
        },
      });

      // Use a simpler approach for downloading
      const chunks: Uint8Array[] = [];
      const readerForDownload = response.body.getReader();
      
      while (true) {
        const { done, value } = await readerForDownload.read();
        if (done) break;
        chunks.push(value);
      }
      
      const buffer = Buffer.concat(chunks);
      const { writeFile } = await import('fs/promises');
      await writeFile(outputPath, buffer);

      logger.success(`Downloaded: ${filename}`);
      
      return outputPath;
    } catch (error) {
      logger.error(`Failed to download episode: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Get latest episodes and optionally download them
   */
  async ingestLatest(
    feedUrl: string, 
    options: { 
      limit?: number; 
      download?: boolean;
    } = {}
  ): Promise<PodcastEpisode[]> {
    const { limit = 5, download = true } = options;
    
    const episodes = await this.getEpisodes(feedUrl, limit);
    
    if (download) {
      for (const episode of episodes) {
        try {
          episode.localPath = await this.downloadEpisode(episode);
        } catch (error) {
          logger.warn(`Skipping download for: ${episode.title}`);
        }
      }
    }
    
    return episodes;
  }

  private mapToEpisode(item: RSSFeedItem, feedUrl: string): PodcastEpisode {
    const duration = this.parseDuration(item.itunes?.duration);
    
    return {
      id: generateId('ep'),
      title: item.title || 'Untitled Episode',
      description: item.itunes?.summary || item.content,
      publishDate: item.pubDate ? new Date(item.pubDate) : undefined,
      duration,
      audioUrl: item.enclosure?.url,
      source: {
        type: 'rss',
        url: feedUrl,
        title: item.title,
      },
    };
  }

  private parseDuration(duration?: string): number | undefined {
    if (!duration) return undefined;
    
    // Handle HH:MM:SS or MM:SS format
    const parts = duration.split(':').map(Number);
    
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    } else if (parts.length === 1 && !isNaN(parts[0])) {
      return parts[0]; // Already in seconds
    }
    
    return undefined;
  }

  private getAudioExtension(url: string): string {
    const urlPath = new URL(url).pathname;
    const ext = path.extname(urlPath).toLowerCase();
    
    if (['.mp3', '.m4a', '.wav', '.ogg', '.aac'].includes(ext)) {
      return ext;
    }
    
    return '.mp3'; // Default
  }
}
