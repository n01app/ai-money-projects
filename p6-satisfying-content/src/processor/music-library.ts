import fs from 'fs/promises';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import { config } from '../config';
import { logger, logProcessing } from '../utils/logger';

interface MusicTrack {
  id: string;
  name: string;
  path: string;
  duration: number;
  bpm?: number;
  mood?: string;
  genre?: string;
}

interface MusicLibraryIndex {
  tracks: MusicTrack[];
  lastUpdated: string;
}

/**
 * Music Library Manager for background tracks
 */
export class MusicLibrary {
  private libraryPath: string;
  private indexPath: string;
  private tracks: MusicTrack[] = [];

  constructor(libraryPath?: string) {
    this.libraryPath = libraryPath || config.music.libraryPath;
    this.indexPath = path.join(this.libraryPath, 'index.json');
  }

  /**
   * Initialize the music library
   */
  async init(): Promise<void> {
    await fs.mkdir(this.libraryPath, { recursive: true });
    await this.loadIndex();
  }

  /**
   * Load library index from disk
   */
  private async loadIndex(): Promise<void> {
    try {
      const indexData = await fs.readFile(this.indexPath, 'utf-8');
      const index: MusicLibraryIndex = JSON.parse(indexData);
      this.tracks = index.tracks;
      logProcessing('Music library loaded', { trackCount: this.tracks.length });
    } catch {
      // Index doesn't exist, scan library
      await this.scanLibrary();
    }
  }

  /**
   * Save library index to disk
   */
  private async saveIndex(): Promise<void> {
    const index: MusicLibraryIndex = {
      tracks: this.tracks,
      lastUpdated: new Date().toISOString(),
    };
    await fs.writeFile(this.indexPath, JSON.stringify(index, null, 2));
  }

  /**
   * Scan library folder and index all tracks
   */
  async scanLibrary(): Promise<void> {
    logProcessing('Scanning music library', { path: this.libraryPath });

    try {
      const files = await fs.readdir(this.libraryPath);
      const audioFiles = files.filter(f => 
        ['.mp3', '.wav', '.m4a', '.aac', '.ogg'].includes(path.extname(f).toLowerCase())
      );

      this.tracks = [];

      for (const file of audioFiles) {
        const filePath = path.join(this.libraryPath, file);
        const trackInfo = await this.getTrackInfo(filePath);
        
        if (trackInfo) {
          this.tracks.push({
            id: path.basename(file, path.extname(file)),
            name: path.basename(file, path.extname(file)),
            path: filePath,
            duration: trackInfo.duration,
            // Parse mood/genre from filename conventions: trackname_mood_genre.mp3
            ...this.parseFilenameMetadata(file),
          });
        }
      }

      await this.saveIndex();
      logProcessing('Music library indexed', { trackCount: this.tracks.length });
    } catch (error) {
      logProcessing('Music library scan failed', { error: (error as Error).message });
    }
  }

  /**
   * Get track info using FFprobe
   */
  private getTrackInfo(filePath: string): Promise<{ duration: number } | null> {
    return new Promise((resolve) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err || !metadata.format.duration) {
          resolve(null);
          return;
        }
        resolve({
          duration: metadata.format.duration,
        });
      });
    });
  }

  /**
   * Parse metadata from filename
   * Convention: trackname_mood_genre.mp3
   */
  private parseFilenameMetadata(filename: string): { mood?: string; genre?: string } {
    const baseName = path.basename(filename, path.extname(filename));
    const parts = baseName.split('_');
    
    if (parts.length >= 3) {
      return {
        mood: parts[parts.length - 2],
        genre: parts[parts.length - 1],
      };
    }
    return {};
  }

  /**
   * Get all tracks
   */
  getAllTracks(): MusicTrack[] {
    return this.tracks;
  }

  /**
   * Get random track
   */
  getRandomTrack(): MusicTrack | null {
    if (this.tracks.length === 0) return null;
    const index = Math.floor(Math.random() * this.tracks.length);
    return this.tracks[index];
  }

  /**
   * Get track by mood
   */
  getTrackByMood(mood: string): MusicTrack | null {
    const matchingTracks = this.tracks.filter(
      t => t.mood?.toLowerCase() === mood.toLowerCase()
    );
    if (matchingTracks.length === 0) return this.getRandomTrack();
    const index = Math.floor(Math.random() * matchingTracks.length);
    return matchingTracks[index];
  }

  /**
   * Get track that fits duration
   */
  getTrackForDuration(targetDuration: number): MusicTrack | null {
    // Find tracks that are at least as long as target duration
    const suitableTracks = this.tracks.filter(t => t.duration >= targetDuration);
    
    if (suitableTracks.length === 0) {
      // If no tracks are long enough, return the longest one
      return this.tracks.reduce((longest, current) => 
        current.duration > longest.duration ? current : longest, 
        this.tracks[0]
      );
    }

    const index = Math.floor(Math.random() * suitableTracks.length);
    return suitableTracks[index];
  }

  /**
   * Get track by ID
   */
  getTrackById(id: string): MusicTrack | null {
    return this.tracks.find(t => t.id === id) || null;
  }

  /**
   * Add track to library
   */
  async addTrack(sourcePath: string, metadata?: { mood?: string; genre?: string }): Promise<MusicTrack | null> {
    const filename = path.basename(sourcePath);
    const destPath = path.join(this.libraryPath, filename);

    try {
      await fs.copyFile(sourcePath, destPath);
      const trackInfo = await this.getTrackInfo(destPath);

      if (!trackInfo) {
        await fs.unlink(destPath);
        return null;
      }

      const track: MusicTrack = {
        id: path.basename(filename, path.extname(filename)),
        name: path.basename(filename, path.extname(filename)),
        path: destPath,
        duration: trackInfo.duration,
        ...metadata,
      };

      this.tracks.push(track);
      await this.saveIndex();

      return track;
    } catch {
      return null;
    }
  }

  /**
   * Remove track from library
   */
  async removeTrack(id: string): Promise<boolean> {
    const track = this.tracks.find(t => t.id === id);
    if (!track) return false;

    try {
      await fs.unlink(track.path);
      this.tracks = this.tracks.filter(t => t.id !== id);
      await this.saveIndex();
      return true;
    } catch {
      return false;
    }
  }
}

// Recommended royalty-free music sources for satisfying content
export const RECOMMENDED_MUSIC_SOURCES = [
  {
    name: 'Pixabay Music',
    url: 'https://pixabay.com/music/',
    license: 'Royalty-free, attribution not required',
    moods: ['chill', 'ambient', 'upbeat'],
  },
  {
    name: 'Mixkit',
    url: 'https://mixkit.co/free-stock-music/',
    license: 'Free license',
    moods: ['cinematic', 'corporate', 'inspirational'],
  },
  {
    name: 'Free Music Archive',
    url: 'https://freemusicarchive.org/',
    license: 'Creative Commons (check individual)',
    moods: ['various'],
  },
  {
    name: 'YouTube Audio Library',
    url: 'https://studio.youtube.com/channel/UC/music',
    license: 'Free for YouTube use',
    moods: ['various'],
  },
];

// Export singleton
export const musicLibrary = new MusicLibrary();
