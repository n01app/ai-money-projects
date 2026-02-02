// ============================================
// P4: Podcast Clip Factory - Transcript Processor
// ============================================

import type { Transcript, TranscriptSegment } from '../types/index.js';
import { logger, splitIntoSentences } from '../utils/index.js';

export interface SegmentWindow {
  startIndex: number;
  endIndex: number;
  segments: TranscriptSegment[];
  startTime: number;
  endTime: number;
  duration: number;
  text: string;
}

export class TranscriptProcessor {
  /**
   * Find segments within a time range
   */
  getSegmentsInRange(
    transcript: Transcript,
    startTime: number,
    endTime: number
  ): TranscriptSegment[] {
    return transcript.segments.filter(
      seg => seg.start >= startTime && seg.end <= endTime
    );
  }

  /**
   * Get text for a time range
   */
  getTextInRange(
    transcript: Transcript,
    startTime: number,
    endTime: number
  ): string {
    const segments = this.getSegmentsInRange(transcript, startTime, endTime);
    return segments.map(s => s.text).join(' ');
  }

  /**
   * Create sliding windows of segments for clip candidates
   */
  createSlidingWindows(
    transcript: Transcript,
    options: {
      minDuration: number;
      maxDuration: number;
      stepSize?: number;
    }
  ): SegmentWindow[] {
    const { minDuration, maxDuration, stepSize = 10 } = options;
    const windows: SegmentWindow[] = [];
    const segments = transcript.segments;

    if (segments.length === 0) {
      return windows;
    }

    // Slide through the transcript
    for (let startIdx = 0; startIdx < segments.length; startIdx++) {
      const startTime = segments[startIdx].start;
      
      // Find end segments that create windows within duration limits
      for (let endIdx = startIdx; endIdx < segments.length; endIdx++) {
        const endTime = segments[endIdx].end;
        const duration = endTime - startTime;

        if (duration < minDuration) {
          continue; // Window too short
        }

        if (duration > maxDuration) {
          break; // Window too long, move to next start
        }

        // Valid window
        const windowSegments = segments.slice(startIdx, endIdx + 1);
        const text = windowSegments.map(s => s.text).join(' ');

        windows.push({
          startIndex: startIdx,
          endIndex: endIdx,
          segments: windowSegments,
          startTime,
          endTime,
          duration,
          text,
        });
      }
    }

    // Deduplicate overlapping windows
    return this.deduplicateWindows(windows);
  }

  /**
   * Find natural break points (end of sentences, pauses)
   */
  findNaturalBreaks(transcript: Transcript): number[] {
    const breaks: number[] = [];

    for (const segment of transcript.segments) {
      // End of sentences
      if (segment.text.match(/[.!?]\s*$/)) {
        breaks.push(segment.end);
      }

      // Check for pauses between segments
      const nextSeg = transcript.segments[segment.id + 1];
      if (nextSeg) {
        const pauseDuration = nextSeg.start - segment.end;
        if (pauseDuration > 0.5) { // 500ms pause
          breaks.push(segment.end);
        }
      }
    }

    return [...new Set(breaks)].sort((a, b) => a - b);
  }

  /**
   * Snap a timestamp to the nearest natural break
   */
  snapToNaturalBreak(
    timestamp: number,
    breaks: number[],
    threshold: number = 3
  ): number {
    let nearestBreak = timestamp;
    let minDistance = Infinity;

    for (const breakPoint of breaks) {
      const distance = Math.abs(breakPoint - timestamp);
      if (distance < minDistance && distance < threshold) {
        minDistance = distance;
        nearestBreak = breakPoint;
      }
    }

    return nearestBreak;
  }

  /**
   * Extract key phrases/sentences from transcript
   */
  extractKeySentences(transcript: Transcript): Array<{
    sentence: string;
    startTime: number;
    endTime: number;
  }> {
    const sentences: Array<{
      sentence: string;
      startTime: number;
      endTime: number;
    }> = [];

    let currentSentence = '';
    let sentenceStartTime = 0;
    let sentenceEndTime = 0;

    for (const segment of transcript.segments) {
      if (currentSentence === '') {
        sentenceStartTime = segment.start;
      }

      currentSentence += ' ' + segment.text;
      sentenceEndTime = segment.end;

      // Check if segment ends a sentence
      if (segment.text.match(/[.!?]\s*$/)) {
        sentences.push({
          sentence: currentSentence.trim(),
          startTime: sentenceStartTime,
          endTime: sentenceEndTime,
        });
        currentSentence = '';
      }
    }

    // Don't forget the last sentence if it doesn't end with punctuation
    if (currentSentence.trim()) {
      sentences.push({
        sentence: currentSentence.trim(),
        startTime: sentenceStartTime,
        endTime: sentenceEndTime,
      });
    }

    return sentences;
  }

  /**
   * Find segments containing specific keywords
   */
  findKeywordMoments(
    transcript: Transcript,
    keywords: string[]
  ): Array<{
    keyword: string;
    segment: TranscriptSegment;
    context: string;
  }> {
    const moments: Array<{
      keyword: string;
      segment: TranscriptSegment;
      context: string;
    }> = [];

    const keywordPatterns = keywords.map(k => ({
      keyword: k,
      pattern: new RegExp(`\\b${k}\\b`, 'gi'),
    }));

    for (let i = 0; i < transcript.segments.length; i++) {
      const segment = transcript.segments[i];
      
      for (const { keyword, pattern } of keywordPatterns) {
        if (pattern.test(segment.text)) {
          // Get context (previous and next segments)
          const prevSeg = transcript.segments[i - 1];
          const nextSeg = transcript.segments[i + 1];
          
          const context = [
            prevSeg?.text || '',
            segment.text,
            nextSeg?.text || '',
          ].join(' ').trim();

          moments.push({
            keyword,
            segment,
            context,
          });
        }
      }
    }

    return moments;
  }

  /**
   * Calculate speaking rate for a segment (words per minute)
   */
  calculateSpeakingRate(segment: TranscriptSegment): number {
    const wordCount = segment.text.split(/\s+/).length;
    const durationMinutes = (segment.end - segment.start) / 60;
    
    if (durationMinutes === 0) return 0;
    return wordCount / durationMinutes;
  }

  /**
   * Find segments with unusual speaking patterns (fast/slow, possible emphasis)
   */
  findEmphasisMoments(
    transcript: Transcript,
    threshold: { slow: number; fast: number } = { slow: 100, fast: 200 }
  ): TranscriptSegment[] {
    const emphasisSegments: TranscriptSegment[] = [];

    for (const segment of transcript.segments) {
      const rate = this.calculateSpeakingRate(segment);
      
      if (rate < threshold.slow || rate > threshold.fast) {
        emphasisSegments.push(segment);
      }
    }

    return emphasisSegments;
  }

  /**
   * Merge consecutive segments into larger chunks
   */
  mergeSegments(
    segments: TranscriptSegment[],
    maxDuration?: number
  ): TranscriptSegment[] {
    if (segments.length === 0) return [];

    const merged: TranscriptSegment[] = [];
    let current: TranscriptSegment = { ...segments[0] };

    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i];
      const newDuration = seg.end - current.start;

      if (maxDuration && newDuration > maxDuration) {
        merged.push(current);
        current = { ...seg };
      } else {
        // Merge
        current = {
          ...current,
          end: seg.end,
          text: current.text + ' ' + seg.text,
          words: current.words && seg.words 
            ? [...current.words, ...seg.words] 
            : undefined,
        };
      }
    }

    merged.push(current);
    return merged;
  }

  /**
   * Remove overlapping windows, keeping the best ones
   */
  private deduplicateWindows(windows: SegmentWindow[]): SegmentWindow[] {
    if (windows.length === 0) return [];

    // Sort by start time
    const sorted = [...windows].sort((a, b) => a.startTime - b.startTime);
    const result: SegmentWindow[] = [];
    let lastEnd = -1;

    for (const window of sorted) {
      // Skip if this window overlaps significantly with the previous one
      const overlap = Math.max(0, lastEnd - window.startTime);
      const overlapRatio = overlap / window.duration;

      if (overlapRatio < 0.5) { // Less than 50% overlap
        result.push(window);
        lastEnd = window.endTime;
      }
    }

    return result;
  }

  /**
   * Get transcript statistics
   */
  getStatistics(transcript: Transcript): {
    totalDuration: number;
    totalWords: number;
    averageWordsPerMinute: number;
    segmentCount: number;
    averageSegmentDuration: number;
  } {
    const totalWords = transcript.fullText.split(/\s+/).length;
    const durationMinutes = transcript.duration / 60;

    const segmentDurations = transcript.segments.map(s => s.end - s.start);
    const avgSegDuration = segmentDurations.reduce((a, b) => a + b, 0) / transcript.segments.length;

    return {
      totalDuration: transcript.duration,
      totalWords,
      averageWordsPerMinute: durationMinutes > 0 ? totalWords / durationMinutes : 0,
      segmentCount: transcript.segments.length,
      averageSegmentDuration: avgSegDuration || 0,
    };
  }
}
