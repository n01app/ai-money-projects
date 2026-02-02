// ============================================
// P4: Podcast Clip Factory - YouTube Ingester
// ============================================

import { spawn } from 'child_process';
import path from 'path';
import type { PodcastEpisode } from '../types/index.js';
import { config } from '../config/index.js';
import { 
  logger, 
  ensureDir, 
  generateId, 
  isYouTubeUrl, 
  extractYouTubeId,
  fileExists 
} from '../utils/index.js';

interface YtDlpMetadata {
  id: string;
  title: string;
  description: string;
  duration: number;
  upload_date: string;
  channel: string;
  channel_id: string;
  thumbnail: string;
  webpage_url: string;
}

export class YouTubeIngester {
  private ytDlpPath: string;
  private downloadDir: string;
  private audioFormat: string;
  private audioQuality: string;

  constructor(options: {
    ytDlpPath?: string;
    downloadDir?: string;
    audioFormat?: string;
    audioQuality?: string;
  } = {}) {
    this.ytDlpPath = options.ytDlpPath || config.paths.ytDlp;
    this.downloadDir = options.downloadDir || path.join(config.paths.output, 'downloads');
    this.audioFormat = options.audioFormat || config.audio.format;
    this.audioQuality = options.audioQuality || config.audio.quality;
  }

  /**
   * Check if yt-dlp is available
   */
  async isAvailable(): Promise<boolean> {
    return new Promise((resolve) => {
      const proc = spawn(this.ytDlpPath, ['--version']);
      
      proc.on('error', () => resolve(false));
      proc.on('close', (code) => resolve(code === 0));
    });
  }

  /**
   * Get video metadata without downloading
   */
  async getMetadata(url: string): Promise<YtDlpMetadata> {
    if (!isYouTubeUrl(url)) {
      throw new Error(`Invalid YouTube URL: ${url}`);
    }

    logger.info(`Fetching metadata for: ${url}`);

    return new Promise((resolve, reject) => {
      const args = [
        '--dump-json',
        '--no-playlist',
        url,
      ];

      const proc = spawn(this.ytDlpPath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new Error(`yt-dlp not found: ${error.message}`));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          try {
            const metadata = JSON.parse(stdout) as YtDlpMetadata;
            resolve(metadata);
          } catch (error) {
            reject(new Error(`Failed to parse metadata: ${(error as Error).message}`));
          }
        } else {
          reject(new Error(`yt-dlp failed: ${stderr}`));
        }
      });
    });
  }

  /**
   * Download audio from YouTube video
   */
  async downloadAudio(url: string, outputFilename?: string): Promise<string> {
    if (!isYouTubeUrl(url)) {
      throw new Error(`Invalid YouTube URL: ${url}`);
    }

    await ensureDir(this.downloadDir);

    const videoId = extractYouTubeId(url);
    const episodeId = generateId('yt');
    const filename = outputFilename || `${episodeId}_${videoId}.${this.audioFormat}`;
    const outputPath = path.join(this.downloadDir, filename);

    logger.info(`Downloading audio from: ${url}`);

    return new Promise((resolve, reject) => {
      const args = [
        '-x',                           // Extract audio
        '--audio-format', this.audioFormat,
        '--audio-quality', this.audioQuality,
        '--no-playlist',                // Don't download playlists
        '-o', outputPath,               // Output file
        '--no-warnings',
        url,
      ];

      const proc = spawn(this.ytDlpPath, args);
      let stderr = '';

      proc.stdout.on('data', (data) => {
        const line = data.toString().trim();
        if (line.includes('[download]') && line.includes('%')) {
          // Show download progress
          process.stdout.write(`\r${line}`);
        }
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new Error(`yt-dlp not found: ${error.message}`));
      });

      proc.on('close', async (code) => {
        console.log(); // New line after progress
        
        if (code === 0) {
          // yt-dlp may add extension, find the actual file
          const actualPath = await this.findOutputFile(outputPath);
          logger.success(`Downloaded: ${path.basename(actualPath)}`);
          resolve(actualPath);
        } else {
          reject(new Error(`yt-dlp download failed: ${stderr}`));
        }
      });
    });
  }

  /**
   * Ingest a YouTube video as a podcast episode
   */
  async ingest(url: string): Promise<PodcastEpisode> {
    const available = await this.isAvailable();
    if (!available) {
      throw new Error('yt-dlp is not installed or not in PATH');
    }

    // Get metadata first
    const metadata = await this.getMetadata(url);
    
    // Generate episode ID
    const episodeId = generateId('yt');
    
    // Download audio
    const filename = `${episodeId}_${metadata.id}.${this.audioFormat}`;
    const localPath = await this.downloadAudio(url, filename);

    return {
      id: episodeId,
      title: metadata.title,
      description: metadata.description,
      publishDate: this.parseYouTubeDate(metadata.upload_date),
      duration: metadata.duration,
      audioUrl: metadata.webpage_url,
      localPath,
      source: {
        type: 'youtube',
        url: metadata.webpage_url,
        title: metadata.title,
      },
    };
  }

  /**
   * Ingest multiple YouTube videos (e.g., from a channel or playlist)
   */
  async ingestPlaylist(playlistUrl: string, limit: number = 10): Promise<PodcastEpisode[]> {
    logger.info(`Fetching playlist: ${playlistUrl} (limit: ${limit})`);

    // Get video URLs from playlist
    const videoUrls = await this.getPlaylistVideos(playlistUrl, limit);
    
    const episodes: PodcastEpisode[] = [];
    
    for (let i = 0; i < videoUrls.length; i++) {
      logger.step(i + 1, videoUrls.length, `Processing video ${i + 1}/${videoUrls.length}`);
      
      try {
        const episode = await this.ingest(videoUrls[i]);
        episodes.push(episode);
      } catch (error) {
        logger.warn(`Failed to ingest video: ${(error as Error).message}`);
      }
    }

    return episodes;
  }

  private async getPlaylistVideos(playlistUrl: string, limit: number): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const args = [
        '--flat-playlist',
        '--print', 'url',
        '--playlist-end', limit.toString(),
        playlistUrl,
      ];

      const proc = spawn(this.ytDlpPath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          const urls = stdout.trim().split('\n').filter(Boolean);
          resolve(urls);
        } else {
          reject(new Error(`Failed to get playlist: ${stderr}`));
        }
      });
    });
  }

  private async findOutputFile(expectedPath: string): Promise<string> {
    // Check exact path first
    if (await fileExists(expectedPath)) {
      return expectedPath;
    }

    // yt-dlp may add or change extension
    const dir = path.dirname(expectedPath);
    const baseName = path.basename(expectedPath, path.extname(expectedPath));
    
    const possibleExtensions = ['.mp3', '.m4a', '.webm', '.opus', '.ogg'];
    
    for (const ext of possibleExtensions) {
      const altPath = path.join(dir, `${baseName}${ext}`);
      if (await fileExists(altPath)) {
        return altPath;
      }
    }

    // Return expected path anyway, let caller handle missing file
    return expectedPath;
  }

  private parseYouTubeDate(dateStr: string): Date | undefined {
    if (!dateStr || dateStr.length !== 8) return undefined;
    
    // YouTube date format: YYYYMMDD
    const year = parseInt(dateStr.slice(0, 4));
    const month = parseInt(dateStr.slice(4, 6)) - 1;
    const day = parseInt(dateStr.slice(6, 8));
    
    return new Date(year, month, day);
  }
}
