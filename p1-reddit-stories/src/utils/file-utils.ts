/**
 * File System Utilities
 */

import fs from 'fs/promises';
import path from 'path';
import { config } from '../config/index.js';
import { logger } from './logger.js';

/**
 * Ensure a directory exists, create if it doesn't
 */
export async function ensureDir(dirPath: string): Promise<void> {
  try {
    await fs.mkdir(dirPath, { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error;
    }
  }
}

/**
 * Initialize all required directories
 */
export async function initializeDirectories(): Promise<void> {
  const dirs = [
    config.paths.output,
    config.paths.temp,
    config.paths.assets,
    config.paths.backgrounds,
    config.paths.music,
    config.paths.fonts,
    path.join(config.paths.output, 'audio'),
    path.join(config.paths.output, 'video'),
    path.join(config.paths.output, 'scripts'),
    path.join(config.paths.output, 'subtitles'),
  ];

  for (const dir of dirs) {
    await ensureDir(dir);
  }
  
  logger.debug('Directories initialized');
}

/**
 * Save JSON data to file
 */
export async function saveJson<T>(filePath: string, data: T): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Load JSON data from file
 */
export async function loadJson<T>(filePath: string): Promise<T> {
  const content = await fs.readFile(filePath, 'utf-8');
  return JSON.parse(content) as T;
}

/**
 * Check if file exists
 */
export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get file size in bytes
 */
export async function getFileSize(filePath: string): Promise<number> {
  const stats = await fs.stat(filePath);
  return stats.size;
}

/**
 * Delete file if exists
 */
export async function deleteFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}

/**
 * List files in directory with optional filter
 */
export async function listFiles(dirPath: string, extension?: string): Promise<string[]> {
  try {
    const files = await fs.readdir(dirPath);
    if (extension) {
      return files.filter(f => f.endsWith(extension));
    }
    return files;
  } catch {
    return [];
  }
}

/**
 * Clean temporary files
 */
export async function cleanTempFiles(): Promise<void> {
  const tempFiles = await listFiles(config.paths.temp);
  for (const file of tempFiles) {
    await deleteFile(path.join(config.paths.temp, file));
  }
  logger.debug('Temp files cleaned');
}

/**
 * Generate unique filename
 */
export function generateFilename(storyId: string, type: string, extension: string): string {
  const timestamp = Date.now();
  return `${storyId}_${type}_${timestamp}.${extension}`;
}
