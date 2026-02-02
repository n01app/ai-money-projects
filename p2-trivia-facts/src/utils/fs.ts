import fs from 'fs/promises';
import path from 'path';
import { logger } from './logger.js';

/**
 * Ensures a directory exists, creating it if necessary
 */
export async function ensureDir(dirPath: string): Promise<void> {
  try {
    await fs.access(dirPath);
  } catch {
    await fs.mkdir(dirPath, { recursive: true });
    logger.debug(`Created directory: ${dirPath}`);
  }
}

/**
 * Reads and parses a JSON file
 */
export async function readJSON<T>(filePath: string): Promise<T> {
  const content = await fs.readFile(filePath, 'utf-8');
  return JSON.parse(content) as T;
}

/**
 * Writes data to a JSON file
 */
export async function writeJSON<T>(filePath: string, data: T): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Checks if a file exists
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
 * Deletes a file if it exists
 */
export async function deleteFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
    logger.debug(`Deleted file: ${filePath}`);
  } catch (error) {
    // Ignore if file doesn't exist
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}

/**
 * Lists files in a directory with optional extension filter
 */
export async function listFiles(
  dirPath: string,
  extension?: string
): Promise<string[]> {
  await ensureDir(dirPath);
  const files = await fs.readdir(dirPath);
  
  if (extension) {
    return files.filter((file) => file.endsWith(extension));
  }
  
  return files;
}

/**
 * Generates a unique filename with timestamp
 */
export function generateFilename(prefix: string, extension: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `${prefix}_${timestamp}.${extension}`;
}

/**
 * Cleans up old files in a directory (keeps most recent N files)
 */
export async function cleanupOldFiles(
  dirPath: string,
  keepCount: number
): Promise<void> {
  const files = await fs.readdir(dirPath);
  
  const fileStats = await Promise.all(
    files.map(async (file) => {
      const filePath = path.join(dirPath, file);
      const stat = await fs.stat(filePath);
      return { file, mtime: stat.mtime };
    })
  );

  fileStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

  const filesToDelete = fileStats.slice(keepCount);
  
  for (const { file } of filesToDelete) {
    await deleteFile(path.join(dirPath, file));
  }

  if (filesToDelete.length > 0) {
    logger.info(`Cleaned up ${filesToDelete.length} old files from ${dirPath}`);
  }
}
