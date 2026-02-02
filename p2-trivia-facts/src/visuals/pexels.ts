import axios, { AxiosInstance } from 'axios';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { VisualAsset, Category } from '../types/index.js';
import { logger, ensureDir, retry } from '../utils/index.js';

const PEXELS_API_URL = 'https://api.pexels.com';

/**
 * Pexels photo response
 */
interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  src: {
    original: string;
    large2x: string;
    large: string;
    medium: string;
    small: string;
    portrait: string;
    landscape: string;
    tiny: string;
  };
  alt: string;
}

/**
 * Pexels video response
 */
interface PexelsVideo {
  id: number;
  width: number;
  height: number;
  url: string;
  duration: number;
  user: {
    name: string;
    url: string;
  };
  video_files: {
    id: number;
    quality: string;
    file_type: string;
    width: number;
    height: number;
    link: string;
  }[];
}

/**
 * Category to keywords mapping
 */
const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  Science: ['science', 'laboratory', 'experiment', 'research', 'technology', 'abstract'],
  History: ['history', 'ancient', 'vintage', 'architecture', 'museum', 'monuments'],
  Animals: ['animals', 'wildlife', 'nature', 'pets', 'zoo', 'marine life'],
  Space: ['space', 'galaxy', 'stars', 'planets', 'astronomy', 'universe'],
  Technology: ['technology', 'computer', 'digital', 'innovation', 'future', 'robotics'],
  'Human Body': ['human body', 'anatomy', 'medical', 'health', 'biology', 'fitness'],
};

/**
 * PexelsClient - Wrapper for Pexels API
 */
export class PexelsClient {
  private client: AxiosInstance;
  private outputDir: string;

  constructor() {
    this.client = axios.create({
      baseURL: PEXELS_API_URL,
      headers: {
        Authorization: config.PEXELS_API_KEY,
      },
    });

    this.outputDir = path.join(config.PATHS.output, 'visuals');
  }

  /**
   * Initializes the Pexels client
   */
  async initialize(): Promise<void> {
    await ensureDir(this.outputDir);
    await ensureDir(path.join(this.outputDir, 'images'));
    await ensureDir(path.join(this.outputDir, 'videos'));
    logger.info('Pexels client initialized');
  }

  /**
   * Searches for photos
   */
  async searchPhotos(
    query: string,
    options: { perPage?: number; page?: number; orientation?: string } = {}
  ): Promise<PexelsPhoto[]> {
    const { perPage = 10, page = 1, orientation = 'portrait' } = options;

    try {
      const response = await retry(async () => {
        return this.client.get('/v1/search', {
          params: {
            query,
            per_page: perPage,
            page,
            orientation,
          },
        });
      });

      return response.data.photos;
    } catch (error) {
      logger.error(`Failed to search photos for: ${query}`, error as Error);
      throw error;
    }
  }

  /**
   * Searches for videos
   */
  async searchVideos(
    query: string,
    options: { perPage?: number; page?: number; orientation?: string } = {}
  ): Promise<PexelsVideo[]> {
    const { perPage = 10, page = 1, orientation = 'portrait' } = options;

    try {
      const response = await retry(async () => {
        return this.client.get('/videos/search', {
          params: {
            query,
            per_page: perPage,
            page,
            orientation,
          },
        });
      });

      return response.data.videos;
    } catch (error) {
      logger.error(`Failed to search videos for: ${query}`, error as Error);
      throw error;
    }
  }

  /**
   * Downloads a photo and returns the local path
   */
  async downloadPhoto(
    photo: PexelsPhoto,
    size: 'original' | 'large2x' | 'large' | 'portrait' = 'portrait'
  ): Promise<string> {
    await this.initialize();

    const url = photo.src[size];
    const filename = `photo_${photo.id}_${uuidv4().slice(0, 8)}.jpg`;
    const outputPath = path.join(this.outputDir, 'images', filename);

    const response = await axios.get(url, { responseType: 'arraybuffer' });
    await fs.writeFile(outputPath, Buffer.from(response.data));

    logger.info(`Downloaded photo: ${filename}`);
    return outputPath;
  }

  /**
   * Downloads a video and returns the local path
   */
  async downloadVideo(
    video: PexelsVideo,
    quality: 'hd' | 'sd' = 'hd'
  ): Promise<string> {
    await this.initialize();

    // Find the best matching video file
    const videoFile = video.video_files.find(
      (vf) => vf.quality === quality && vf.file_type === 'video/mp4'
    ) || video.video_files[0];

    if (!videoFile) {
      throw new Error('No suitable video file found');
    }

    const filename = `video_${video.id}_${uuidv4().slice(0, 8)}.mp4`;
    const outputPath = path.join(this.outputDir, 'videos', filename);

    const response = await axios.get(videoFile.link, { responseType: 'arraybuffer' });
    await fs.writeFile(outputPath, Buffer.from(response.data));

    logger.info(`Downloaded video: ${filename}`);
    return outputPath;
  }

  /**
   * Gets visuals for a category
   */
  async getVisualsForCategory(
    category: Category,
    count: number = 5
  ): Promise<VisualAsset[]> {
    const keywords = CATEGORY_KEYWORDS[category];
    const randomKeyword = keywords[Math.floor(Math.random() * keywords.length)];

    const photos = await this.searchPhotos(randomKeyword, { perPage: count });
    const assets: VisualAsset[] = [];

    for (const photo of photos) {
      try {
        const localPath = await this.downloadPhoto(photo);
        
        assets.push({
          id: uuidv4(),
          type: 'image',
          source: 'pexels',
          sourceId: photo.id.toString(),
          url: photo.url,
          localPath,
          keywords: [randomKeyword, ...category.toLowerCase().split(' ')],
          photographer: photo.photographer,
          photographerUrl: photo.photographer_url,
          width: photo.width,
          height: photo.height,
        });
      } catch (error) {
        logger.error(`Failed to download photo ${photo.id}`, error as Error);
      }
    }

    return assets;
  }

  /**
   * Gets background videos for a category
   */
  async getBackgroundVideos(
    category: Category,
    count: number = 3
  ): Promise<VisualAsset[]> {
    const keywords = CATEGORY_KEYWORDS[category];
    const randomKeyword = keywords[Math.floor(Math.random() * keywords.length)];

    const videos = await this.searchVideos(randomKeyword, { perPage: count });
    const assets: VisualAsset[] = [];

    for (const video of videos) {
      try {
        const localPath = await this.downloadVideo(video);
        
        assets.push({
          id: uuidv4(),
          type: 'video',
          source: 'pexels',
          sourceId: video.id.toString(),
          url: video.url,
          localPath,
          keywords: [randomKeyword, ...category.toLowerCase().split(' ')],
          photographer: video.user.name,
          photographerUrl: video.user.url,
          width: video.width,
          height: video.height,
          duration: video.duration,
        });
      } catch (error) {
        logger.error(`Failed to download video ${video.id}`, error as Error);
      }
    }

    return assets;
  }

  /**
   * Searches and downloads visuals based on specific keywords
   */
  async getVisualsForKeywords(
    keywords: string[],
    type: 'image' | 'video' = 'image',
    count: number = 3
  ): Promise<VisualAsset[]> {
    const query = keywords.join(' ');
    const assets: VisualAsset[] = [];

    if (type === 'image') {
      const photos = await this.searchPhotos(query, { perPage: count });
      
      for (const photo of photos) {
        try {
          const localPath = await this.downloadPhoto(photo);
          
          assets.push({
            id: uuidv4(),
            type: 'image',
            source: 'pexels',
            sourceId: photo.id.toString(),
            url: photo.url,
            localPath,
            keywords,
            photographer: photo.photographer,
            photographerUrl: photo.photographer_url,
            width: photo.width,
            height: photo.height,
          });
        } catch (error) {
          logger.error(`Failed to download photo ${photo.id}`, error as Error);
        }
      }
    } else {
      const videos = await this.searchVideos(query, { perPage: count });
      
      for (const video of videos) {
        try {
          const localPath = await this.downloadVideo(video);
          
          assets.push({
            id: uuidv4(),
            type: 'video',
            source: 'pexels',
            sourceId: video.id.toString(),
            url: video.url,
            localPath,
            keywords,
            photographer: video.user.name,
            photographerUrl: video.user.url,
            width: video.width,
            height: video.height,
            duration: video.duration,
          });
        } catch (error) {
          logger.error(`Failed to download video ${video.id}`, error as Error);
        }
      }
    }

    return assets;
  }

  /**
   * Gets a curated photo (high quality)
   */
  async getCuratedPhotos(count: number = 10): Promise<PexelsPhoto[]> {
    try {
      const response = await this.client.get('/v1/curated', {
        params: { per_page: count },
      });
      return response.data.photos;
    } catch (error) {
      logger.error('Failed to fetch curated photos', error as Error);
      throw error;
    }
  }

  /**
   * Gets popular videos
   */
  async getPopularVideos(count: number = 10): Promise<PexelsVideo[]> {
    try {
      const response = await this.client.get('/videos/popular', {
        params: { per_page: count },
      });
      return response.data.videos;
    } catch (error) {
      logger.error('Failed to fetch popular videos', error as Error);
      throw error;
    }
  }
}

// Singleton instance
let pexelsInstance: PexelsClient | null = null;

/**
 * Gets the singleton Pexels client instance
 */
export function getPexelsClient(): PexelsClient {
  if (!pexelsInstance) {
    pexelsInstance = new PexelsClient();
  }
  return pexelsInstance;
}

export default PexelsClient;
