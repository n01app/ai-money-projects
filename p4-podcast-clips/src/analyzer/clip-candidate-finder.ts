// ============================================
// P4: Podcast Clip Factory - Clip Candidate Finder
// ============================================

import type { 
  Transcript, 
  TranscriptSegment, 
  ClipCandidate,
  ViralScore 
} from '../types/index.js';
import { TranscriptProcessor } from '../transcriber/transcript-processor.js';
import { ViralScoreAnalyzer } from './viral-score-analyzer.js';
import { logger, generateId, formatDuration } from '../utils/index.js';
import { config } from '../config/index.js';

export interface CandidateFinderOptions {
  minDuration: number;
  maxDuration: number;
  viralThreshold: number;
  maxCandidates: number;
  usePreFilter: boolean;
}

const DEFAULT_OPTIONS: CandidateFinderOptions = {
  minDuration: config.clip.minDuration,
  maxDuration: config.clip.maxDuration,
  viralThreshold: config.clip.viralThreshold,
  maxCandidates: config.clip.maxPerEpisode,
  usePreFilter: true,
};

export class ClipCandidateFinder {
  private transcriptProcessor: TranscriptProcessor;
  private viralAnalyzer: ViralScoreAnalyzer;
  private options: CandidateFinderOptions;

  constructor(options: Partial<CandidateFinderOptions> = {}) {
    this.transcriptProcessor = new TranscriptProcessor();
    this.viralAnalyzer = new ViralScoreAnalyzer();
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /**
   * Find potential viral clips in a transcript
   */
  async findCandidates(
    transcript: Transcript,
    options?: Partial<CandidateFinderOptions>
  ): Promise<ClipCandidate[]> {
    const opts = { ...this.options, ...options };
    
    logger.info(`Finding clip candidates (${opts.minDuration}-${opts.maxDuration}s)...`);

    // Step 1: Create sliding windows
    const windows = this.transcriptProcessor.createSlidingWindows(transcript, {
      minDuration: opts.minDuration,
      maxDuration: opts.maxDuration,
    });

    logger.info(`Found ${windows.length} potential windows`);

    // Step 2: Create initial candidates
    let candidates = windows.map(window => this.windowToCandidate(window, transcript.episodeId));

    // Step 3: Pre-filter using heuristics (optional)
    if (opts.usePreFilter) {
      const beforeCount = candidates.length;
      candidates = this.preFilterCandidates(candidates);
      logger.info(`Pre-filter: ${beforeCount} → ${candidates.length} candidates`);
    }

    // Step 4: Smart selection to reduce candidates while keeping variety
    candidates = this.selectDiverseCandidates(candidates, opts.maxCandidates * 3);

    logger.info(`Selected ${candidates.length} candidates for viral analysis`);

    // Step 5: Analyze with GPT-4
    const scores = await this.viralAnalyzer.analyzeClips(candidates, {
      concurrency: 5,
      onProgress: (completed, total) => {
        process.stdout.write(`\rAnalyzing: ${completed}/${total}`);
      },
    });
    console.log(); // New line after progress

    // Step 6: Attach scores to candidates
    for (const candidate of candidates) {
      candidate.viralScore = scores.get(candidate.id);
    }

    // Step 7: Filter by threshold and sort
    const viralCandidates = candidates
      .filter(c => c.viralScore && c.viralScore.overall >= opts.viralThreshold)
      .sort((a, b) => (b.viralScore?.overall || 0) - (a.viralScore?.overall || 0))
      .slice(0, opts.maxCandidates);

    logger.success(
      `Found ${viralCandidates.length} viral clips (threshold: ${opts.viralThreshold})`
    );

    return viralCandidates;
  }

  /**
   * Find candidates using keyword-based approach
   */
  findKeywordCandidates(
    transcript: Transcript,
    keywords: string[]
  ): ClipCandidate[] {
    const moments = this.transcriptProcessor.findKeywordMoments(transcript, keywords);
    const candidates: ClipCandidate[] = [];

    for (const moment of moments) {
      // Expand to clip-worthy duration
      const clipSegments = this.expandToClip(
        transcript,
        moment.segment,
        this.options.minDuration,
        this.options.maxDuration
      );

      if (clipSegments.length > 0) {
        const candidate: ClipCandidate = {
          id: generateId('clip'),
          episodeId: transcript.episodeId,
          startTime: clipSegments[0].start,
          endTime: clipSegments[clipSegments.length - 1].end,
          duration: clipSegments[clipSegments.length - 1].end - clipSegments[0].start,
          segments: clipSegments,
          text: clipSegments.map(s => s.text).join(' '),
        };

        candidates.push(candidate);
      }
    }

    return this.deduplicateCandidates(candidates);
  }

  /**
   * Find high-energy moments (based on speaking rate changes)
   */
  findHighEnergyMoments(transcript: Transcript): ClipCandidate[] {
    const emphasisSegments = this.transcriptProcessor.findEmphasisMoments(transcript);
    const candidates: ClipCandidate[] = [];

    for (const segment of emphasisSegments) {
      const clipSegments = this.expandToClip(
        transcript,
        segment,
        this.options.minDuration,
        this.options.maxDuration
      );

      if (clipSegments.length > 0) {
        const candidate: ClipCandidate = {
          id: generateId('clip'),
          episodeId: transcript.episodeId,
          startTime: clipSegments[0].start,
          endTime: clipSegments[clipSegments.length - 1].end,
          duration: clipSegments[clipSegments.length - 1].end - clipSegments[0].start,
          segments: clipSegments,
          text: clipSegments.map(s => s.text).join(' '),
        };

        candidates.push(candidate);
      }
    }

    return this.deduplicateCandidates(candidates);
  }

  /**
   * Quick analysis without full GPT scoring
   */
  quickScore(candidate: ClipCandidate): number {
    const result = this.viralAnalyzer.preFilterCandidate(candidate);
    return result.quickScore;
  }

  /**
   * Convert a segment window to a clip candidate
   */
  private windowToCandidate(
    window: { 
      segments: TranscriptSegment[]; 
      startTime: number; 
      endTime: number;
      text: string;
    },
    episodeId: string
  ): ClipCandidate {
    return {
      id: generateId('clip'),
      episodeId,
      startTime: window.startTime,
      endTime: window.endTime,
      duration: window.endTime - window.startTime,
      segments: window.segments,
      text: window.text,
    };
  }

  /**
   * Pre-filter candidates using heuristics
   */
  private preFilterCandidates(candidates: ClipCandidate[]): ClipCandidate[] {
    return candidates.filter(candidate => {
      const result = this.viralAnalyzer.preFilterCandidate(candidate);
      return result.shouldAnalyze;
    });
  }

  /**
   * Select diverse candidates to avoid analyzing similar content
   */
  private selectDiverseCandidates(
    candidates: ClipCandidate[],
    maxCount: number
  ): ClipCandidate[] {
    if (candidates.length <= maxCount) {
      return candidates;
    }

    // Sort by quick score
    const scored = candidates.map(c => ({
      candidate: c,
      quickScore: this.quickScore(c),
    }));

    scored.sort((a, b) => b.quickScore - a.quickScore);

    // Select top candidates while ensuring time diversity
    const selected: ClipCandidate[] = [];
    const usedTimeRanges: Array<{ start: number; end: number }> = [];

    for (const { candidate } of scored) {
      if (selected.length >= maxCount) break;

      // Check time overlap with already selected
      const hasOverlap = usedTimeRanges.some(range => 
        this.hasSignificantOverlap(candidate, range)
      );

      if (!hasOverlap) {
        selected.push(candidate);
        usedTimeRanges.push({
          start: candidate.startTime,
          end: candidate.endTime,
        });
      }
    }

    return selected;
  }

  /**
   * Check if candidate overlaps significantly with a time range
   */
  private hasSignificantOverlap(
    candidate: ClipCandidate,
    range: { start: number; end: number }
  ): boolean {
    const overlapStart = Math.max(candidate.startTime, range.start);
    const overlapEnd = Math.min(candidate.endTime, range.end);
    
    if (overlapStart >= overlapEnd) {
      return false; // No overlap
    }

    const overlapDuration = overlapEnd - overlapStart;
    const overlapRatio = overlapDuration / candidate.duration;

    return overlapRatio > 0.3; // More than 30% overlap
  }

  /**
   * Expand a single segment to clip-worthy duration
   */
  private expandToClip(
    transcript: Transcript,
    centerSegment: TranscriptSegment,
    minDuration: number,
    maxDuration: number
  ): TranscriptSegment[] {
    const segments = transcript.segments;
    const centerIndex = segments.findIndex(s => s.id === centerSegment.id);
    
    if (centerIndex === -1) return [];

    let startIndex = centerIndex;
    let endIndex = centerIndex;
    let duration = centerSegment.end - centerSegment.start;

    // Expand backwards and forwards to reach minimum duration
    while (duration < minDuration) {
      const canExpandBack = startIndex > 0;
      const canExpandForward = endIndex < segments.length - 1;

      if (!canExpandBack && !canExpandForward) break;

      // Alternate between expanding back and forward
      if (canExpandBack && (!canExpandForward || startIndex - 0 > segments.length - 1 - endIndex)) {
        startIndex--;
      } else if (canExpandForward) {
        endIndex++;
      }

      const newDuration = segments[endIndex].end - segments[startIndex].start;
      
      if (newDuration > maxDuration) break;
      
      duration = newDuration;
    }

    // Check final duration
    const finalDuration = segments[endIndex].end - segments[startIndex].start;
    
    if (finalDuration < minDuration || finalDuration > maxDuration) {
      return [];
    }

    return segments.slice(startIndex, endIndex + 1);
  }

  /**
   * Remove duplicate/overlapping candidates
   */
  private deduplicateCandidates(candidates: ClipCandidate[]): ClipCandidate[] {
    const unique: ClipCandidate[] = [];

    for (const candidate of candidates) {
      const isDuplicate = unique.some(existing => 
        this.hasSignificantOverlap(candidate, {
          start: existing.startTime,
          end: existing.endTime,
        })
      );

      if (!isDuplicate) {
        unique.push(candidate);
      }
    }

    return unique;
  }
}
