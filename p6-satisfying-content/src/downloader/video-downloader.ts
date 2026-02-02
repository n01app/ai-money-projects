import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import { config } from '../config';
import { CuratedContent, RedditPost } from '../types';
import { logger, logDownload, logError } from '../utils/logger';

const execAsync = promisify(exec);

export interface DownloadResult {
  success: boolean;
  outputPath?: string;
  error?: string;
  duration?: number;
  fileSize?: number;
}

export class VideoDownloader {
  private outputDir: string;
  private tempDir: string;

  constructor() {
    this.outputDir = config.directories.downloads;
    this.tempDir = config.directories.temp;
  }

  /**
   * Initialize directories
   */
  async init(): Promise<void> {
    await fs.mkdir(this.outputDir, { recursive: true });
    await fs.mkdir(this.tempDir, { recursive: true });
    logDownload('Initialized directories', { outputDir: this.outputDir, tempDir: this.tempDir });
  }

  /**
   * Download video from curated content
   */
  async download(content: CuratedContent): Promise<DownloadResult> {
    const { redditPost } = content;
    const startTime = Date.now();

    logDownload('Starting download', {
      id: content.id,
      postId: redditPost.id,
      url: redditPost.url,
    });

    try {
      await this.init();

      let result: DownloadResult;

      // Determine download method based on source
      if (redditPost.isVideo && redditPost.videoUrl) {
        // Reddit-hosted video (needs audio merge)
        result = await this.downloadRedditVideo(redditPost, content.id);
      } else if (this.isYtDlpSupported(redditPost.url)) {
        // Use yt-dlp for external hosts
        result = await this.downloadWithYtDlp(redditPost.url, content.id);
      } else {
        // Direct download for simple URLs
        result = await this.downloadDirect(redditPost.url, content.id);
      }

      if (result.success) {
        const duration = (Date.now() - startTime) / 1000;
        logDownload('Download complete', {
          id: content.id,
          duration: `${duration.toFixed(2)}s`,
          fileSize: result.fileSize,
        });
      }

      return result;
    } catch (error) {
      logError('Downloader', error as Error, { contentId: content.id });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Download Reddit-hosted video (video + audio separate)
   */
  private async downloadRedditVideo(post: RedditPost, contentId: string): Promise<DownloadResult> {
    const videoPath = path.join(this.tempDir, `${contentId}_video.mp4`);
    const audioPath = path.join(this.tempDir, `${contentId}_audio.mp4`);
    const outputPath = path.join(this.outputDir, `${contentId}.mp4`);

    try {
      // Download video
      if (!post.videoUrl) {
        throw new Error('No video URL available');
      }

      logDownload('Downloading Reddit video', { videoUrl: post.videoUrl });
      await this.downloadFile(post.videoUrl, videoPath);

      // Try to download audio (might not exist for some videos)
      let hasAudio = false;
      if (post.audioUrl) {
        try {
          await this.downloadFile(post.audioUrl, audioPath);
          hasAudio = true;
          logDownload('Downloaded audio track', { audioUrl: post.audioUrl });
        } catch {
          logDownload('No audio track available', { postId: post.id });
        }
      }

      // Merge video and audio if both exist
      if (hasAudio) {
        await this.mergeVideoAudio(videoPath, audioPath, outputPath);
        
        // Clean up temp files
        await fs.unlink(videoPath).catch(() => {});
        await fs.unlink(audioPath).catch(() => {});
      } else {
        // Just move video file
        await fs.rename(videoPath, outputPath);
      }

      const stats = await fs.stat(outputPath);

      return {
        success: true,
        outputPath,
        fileSize: stats.size,
      };
    } catch (error) {
      // Clean up on error
      await fs.unlink(videoPath).catch(() => {});
      await fs.unlink(audioPath).catch(() => {});
      throw error;
    }
  }

  /**
   * Download using yt-dlp
   */
  private async downloadWithYtDlp(url: string, contentId: string): Promise<DownloadResult> {
    const outputPath = path.join(this.outputDir, `${contentId}.mp4`);
    const outputTemplate = path.join(this.outputDir, `${contentId}.%(ext)s`);

    logDownload('Using yt-dlp', { url });

    try {
      // Check if yt-dlp is installed
      await execAsync('which yt-dlp');
    } catch {
      throw new Error('yt-dlp is not installed. Install with: brew install yt-dlp');
    }

    return new Promise((resolve, reject) => {
      const args = [
        url,
        '-o', outputTemplate,
        '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--merge-output-format', 'mp4',
        '--no-playlist',
        '--max-filesize', '100M',
        '--socket-timeout', '30',
        '--retries', '3',
      ];

      const process = spawn('yt-dlp', args);
      let stderr = '';

      process.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      process.on('close', async (code) => {
        if (code === 0) {
          // Find the downloaded file (extension might vary)
          const files = await fs.readdir(this.outputDir);
          const downloadedFile = files.find(f => f.startsWith(contentId));
          
          if (downloadedFile) {
            const finalPath = path.join(this.outputDir, downloadedFile);
            const stats = await fs.stat(finalPath);
            
            resolve({
              success: true,
              outputPath: finalPath,
              fileSize: stats.size,
            });
          } else {
            reject(new Error('Downloaded file not found'));
          }
        } else {
          reject(new Error(`yt-dlp failed: ${stderr}`));
        }
      });

      process.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Direct HTTP download
   */
  private async downloadDirect(url: string, contentId: string): Promise<DownloadResult> {
    const outputPath = path.join(this.outputDir, `${contentId}.mp4`);
    
    logDownload('Direct download', { url });
    await this.downloadFile(url, outputPath);
    
    const stats = await fs.stat(outputPath);
    
    return {
      success: true,
      outputPath,
      fileSize: stats.size,
    };
  }

  /**
   * Download a file from URL
   */
  private async downloadFile(url: string, outputPath: string): Promise<void> {
    const response = await axios({
      method: 'get',
      url,
      responseType: 'arraybuffer',
      timeout: 60000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    await fs.writeFile(outputPath, response.data);
  }

  /**
   * Merge video and audio using FFmpeg
   */
  private async mergeVideoAudio(videoPath: string, audioPath: string, outputPath: string): Promise<void> {
    logDownload('Merging video and audio', { videoPath, audioPath });

    const command = `ffmpeg -i "${videoPath}" -i "${audioPath}" -c:v copy -c:a aac -strict experimental -y "${outputPath}"`;
    
    try {
      await execAsync(command);
    } catch (error) {
      // If merge fails, try without audio
      logDownload('Audio merge failed, copying video only', {});
      await fs.copyFile(videoPath, outputPath);
    }
  }

  /**
   * Check if URL is supported by yt-dlp
   */
  private isYtDlpSupported(url: string): boolean {
    const supportedHosts = [
      'gfycat.com',
      'redgifs.com',
      'streamable.com',
      'imgur.com',
      'giphy.com',
      'youtube.com',
      'youtu.be',
      'twitter.com',
      'x.com',
    ];

    return supportedHosts.some(host => url.includes(host));
  }

  /**
   * Get video info without downloading
   */
  async getVideoInfo(url: string): Promise<{ duration?: number; format?: string } | null> {
    try {
      const { stdout } = await execAsync(
        `yt-dlp --dump-json --no-download "${url}"`,
        { timeout: 30000 }
      );
      
      const info = JSON.parse(stdout);
      return {
        duration: info.duration,
        format: info.format,
      };
    } catch {
      return null;
    }
  }

  /**
   * Batch download multiple content items
   */
  async downloadBatch(
    contents: CuratedContent[],
    concurrency: number = 3
  ): Promise<Map<string, DownloadResult>> {
    const results = new Map<string, DownloadResult>();
    const pLimit = (await import('p-limit')).default;
    const limit = pLimit(concurrency);

    logDownload('Starting batch download', { 
      count: contents.length, 
      concurrency 
    });

    const tasks = contents.map(content =>
      limit(async () => {
        const result = await this.download(content);
        results.set(content.id, result);
        return result;
      })
    );

    await Promise.all(tasks);

    const successful = Array.from(results.values()).filter(r => r.success).length;
    logDownload('Batch download complete', {
      total: contents.length,
      successful,
      failed: contents.length - successful,
    });

    return results;
  }

  /**
   * Clean up old downloads
   */
  async cleanup(maxAgeHours: number = 24): Promise<number> {
    const cutoff = Date.now() - (maxAgeHours * 60 * 60 * 1000);
    let deletedCount = 0;

    try {
      const files = await fs.readdir(this.outputDir);
      
      for (const file of files) {
        const filePath = path.join(this.outputDir, file);
        const stats = await fs.stat(filePath);
        
        if (stats.mtimeMs < cutoff) {
          await fs.unlink(filePath);
          deletedCount++;
        }
      }

      logDownload('Cleanup complete', { deletedCount, maxAgeHours });
    } catch (error) {
      logError('Downloader', error as Error, { action: 'cleanup' });
    }

    return deletedCount;
  }
}

// Export singleton instance
export const videoDownloader = new VideoDownloader();
