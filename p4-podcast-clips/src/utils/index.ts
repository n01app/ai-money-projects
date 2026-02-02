// ============================================
// P4: Podcast Clip Factory - Utilities
// ============================================

import { mkdir, access, writeFile, readFile } from 'fs/promises';
import path from 'path';
import { nanoid } from 'nanoid';

// ============================================
// Logger
// ============================================

type LogLevel = 'info' | 'warn' | 'error' | 'success' | 'debug';

const logColors: Record<LogLevel, string> = {
  info: '\x1b[36m',    // Cyan
  warn: '\x1b[33m',    // Yellow
  error: '\x1b[31m',   // Red
  success: '\x1b[32m', // Green
  debug: '\x1b[90m',   // Gray
};

const logIcons: Record<LogLevel, string> = {
  info: 'ℹ',
  warn: '⚠',
  error: '✖',
  success: '✔',
  debug: '🔍',
};

const reset = '\x1b[0m';

export const logger = {
  info: (message: string, ...args: unknown[]) => {
    console.log(`${logColors.info}${logIcons.info} ${message}${reset}`, ...args);
  },
  
  warn: (message: string, ...args: unknown[]) => {
    console.warn(`${logColors.warn}${logIcons.warn} ${message}${reset}`, ...args);
  },
  
  error: (message: string, ...args: unknown[]) => {
    console.error(`${logColors.error}${logIcons.error} ${message}${reset}`, ...args);
  },
  
  success: (message: string, ...args: unknown[]) => {
    console.log(`${logColors.success}${logIcons.success} ${message}${reset}`, ...args);
  },
  
  debug: (message: string, ...args: unknown[]) => {
    if (process.env.DEBUG) {
      console.log(`${logColors.debug}${logIcons.debug} ${message}${reset}`, ...args);
    }
  },
  
  step: (step: number, total: number, message: string) => {
    console.log(`\x1b[35m[${step}/${total}]\x1b[0m ${message}`);
  },
};

// ============================================
// File System Utilities
// ============================================

export async function ensureDir(dirPath: string): Promise<void> {
  try {
    await mkdir(dirPath, { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error;
    }
  }
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function writeJson(filePath: string, data: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export async function readJson<T>(filePath: string): Promise<T> {
  const content = await readFile(filePath, 'utf-8');
  return JSON.parse(content) as T;
}

// ============================================
// ID Generation
// ============================================

export function generateId(prefix?: string): string {
  const id = nanoid(10);
  return prefix ? `${prefix}_${id}` : id;
}

// ============================================
// Time Formatting
// ============================================

export function formatTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  
  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

export function parseTime(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(timeStr) || 0;
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// ============================================
// Text Utilities
// ============================================

export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + '...';
}

export function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s.,!?'"()-]/g, '')
    .trim();
}

export function splitIntoSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

// ============================================
// Async Utilities
// ============================================

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function retry<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  delayMs: number = 1000
): Promise<T> {
  let lastError: Error | undefined;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      logger.warn(`Attempt ${attempt}/${maxAttempts} failed: ${lastError.message}`);
      
      if (attempt < maxAttempts) {
        await sleep(delayMs * attempt);
      }
    }
  }
  
  throw lastError;
}

// ============================================
// Validation
// ============================================

export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function isYouTubeUrl(url: string): boolean {
  return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/.test(url);
}

export function extractYouTubeId(url: string): string | null {
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
  const match = url.match(regex);
  return match ? match[1] : null;
}

// ============================================
// Progress Tracking
// ============================================

export class ProgressTracker {
  private total: number;
  private current: number = 0;
  private label: string;
  
  constructor(total: number, label: string = 'Processing') {
    this.total = total;
    this.label = label;
  }
  
  increment(): void {
    this.current++;
    this.log();
  }
  
  private log(): void {
    const percent = Math.round((this.current / this.total) * 100);
    const bar = '█'.repeat(Math.floor(percent / 5)) + '░'.repeat(20 - Math.floor(percent / 5));
    process.stdout.write(`\r${this.label}: [${bar}] ${percent}% (${this.current}/${this.total})`);
    
    if (this.current === this.total) {
      console.log(); // New line when complete
    }
  }
}
