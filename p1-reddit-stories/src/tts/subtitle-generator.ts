/**
 * Subtitle/Caption Generator
 * Creates SRT and VTT files from narration scripts
 */

import fs from 'fs/promises';
import path from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { ensureDir } from '../utils/file-utils.js';
import type { NarrationScript, SubtitleEntry } from '../types/index.js';

/**
 * Format time for SRT (HH:MM:SS,mmm)
 */
function formatSrtTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
}

/**
 * Format time for VTT (HH:MM:SS.mmm)
 */
function formatVttTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

/**
 * Split text into caption-friendly chunks
 */
function splitIntoChunks(text: string, maxChars: number = 42): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let currentChunk = '';

  for (const word of words) {
    if (currentChunk.length + word.length + 1 <= maxChars) {
      currentChunk += (currentChunk ? ' ' : '') + word;
    } else {
      if (currentChunk) chunks.push(currentChunk);
      currentChunk = word;
    }
  }
  
  if (currentChunk) chunks.push(currentChunk);
  return chunks;
}

/**
 * Generate subtitle entries from script
 */
export function generateSubtitleEntries(
  script: NarrationScript,
  totalDuration: number
): SubtitleEntry[] {
  const entries: SubtitleEntry[] = [];
  const fullText = script.fullScript;
  
  // Split into sentences
  const sentences = fullText
    .split(/(?<=[.!?])\s+/)
    .filter(s => s.trim().length > 0);
  
  // Calculate words and timing
  const totalWords = fullText.split(/\s+/).length;
  const wordsPerSecond = totalWords / totalDuration;
  
  let currentTime = 0;
  
  for (const sentence of sentences) {
    const chunks = splitIntoChunks(sentence, 42);
    
    for (const chunk of chunks) {
      const wordCount = chunk.split(/\s+/).length;
      const duration = Math.max(1.5, wordCount / wordsPerSecond); // Minimum 1.5s display
      
      entries.push({
        startTime: currentTime,
        endTime: currentTime + duration,
        text: chunk.trim(),
      });
      
      currentTime += duration;
    }
    
    // Add small gap between sentences
    currentTime += 0.1;
  }
  
  // Adjust to fit total duration
  if (entries.length > 0) {
    const scaleFactor = totalDuration / entries[entries.length - 1].endTime;
    for (const entry of entries) {
      entry.startTime *= scaleFactor;
      entry.endTime *= scaleFactor;
    }
  }
  
  return entries;
}

/**
 * Generate SRT subtitle file
 */
export async function generateSrt(
  entries: SubtitleEntry[],
  outputPath: string
): Promise<string> {
  await ensureDir(path.dirname(outputPath));
  
  const srtContent = entries
    .map((entry, index) => {
      return `${index + 1}\n${formatSrtTime(entry.startTime)} --> ${formatSrtTime(entry.endTime)}\n${entry.text}\n`;
    })
    .join('\n');
  
  await fs.writeFile(outputPath, srtContent, 'utf-8');
  logger.info(`SRT generated: ${outputPath}`);
  return outputPath;
}

/**
 * Generate VTT subtitle file
 */
export async function generateVtt(
  entries: SubtitleEntry[],
  outputPath: string
): Promise<string> {
  await ensureDir(path.dirname(outputPath));
  
  const vttContent = 'WEBVTT\n\n' + entries
    .map((entry, index) => {
      return `${index + 1}\n${formatVttTime(entry.startTime)} --> ${formatVttTime(entry.endTime)}\n${entry.text}\n`;
    })
    .join('\n');
  
  await fs.writeFile(outputPath, vttContent, 'utf-8');
  logger.info(`VTT generated: ${outputPath}`);
  return outputPath;
}

/**
 * Generate both SRT and VTT files from script
 */
export async function generateSubtitles(
  script: NarrationScript,
  audioDuration: number,
  storyId: string
): Promise<{ srtPath: string; vttPath: string; entries: SubtitleEntry[] }> {
  logger.info(`Generating subtitles for story: ${storyId}`);
  
  const entries = generateSubtitleEntries(script, audioDuration);
  const subtitlesDir = path.join(config.paths.output, 'subtitles');
  
  const srtPath = path.join(subtitlesDir, `${storyId}.srt`);
  const vttPath = path.join(subtitlesDir, `${storyId}.vtt`);
  
  await Promise.all([
    generateSrt(entries, srtPath),
    generateVtt(entries, vttPath),
  ]);
  
  return { srtPath, vttPath, entries };
}

/**
 * Generate word-by-word subtitles for karaoke-style effect
 */
export function generateWordByWordEntries(
  script: NarrationScript,
  totalDuration: number
): SubtitleEntry[] {
  const entries: SubtitleEntry[] = [];
  const words = script.fullScript.split(/\s+/).filter(w => w.length > 0);
  
  const durationPerWord = totalDuration / words.length;
  
  for (let i = 0; i < words.length; i++) {
    entries.push({
      startTime: i * durationPerWord,
      endTime: (i + 1) * durationPerWord,
      text: words[i],
    });
  }
  
  return entries;
}
