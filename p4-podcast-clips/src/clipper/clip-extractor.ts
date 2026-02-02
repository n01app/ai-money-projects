// ============================================
// P4: Podcast Clip Factory - Clip Extractor
// ============================================

import path from 'path';
import type { 
  PodcastEpisode, 
  Transcript, 
  ClipCandidate, 
  ProcessedClip,
  ClipMetadata 
} from '../types/index.js';
import { AudioClipper, type ClipOptions } from './audio-clipper.js';
import { ClipCandidateFinder, type CandidateFinderOptions } from '../analyzer/clip-candidate-finder.js';
import { TranscriptProcessor } from '../transcriber/transcript-processor.js';
import { config } from '../config/index.js';
import { logger, ensureDir, writeJson, formatDuration } from '../utils/index.js';

export interface ExtractorOptions extends Partial<CandidateFinderOptions> {
  clipOptions?: ClipOptions;
  outputDir?: string;
  generateMetadata?: boolean;
}

export class ClipExtractor {
  private audioClipper: AudioClipper;
  private candidateFinder: ClipCandidateFinder;
  private transcriptProcessor: TranscriptProcessor;
  private outputDir: string;

  constructor(options: ExtractorOptions = {}) {
    this.outputDir = options.outputDir || config.paths.clips;
    this.audioClipper = new AudioClipper({ outputDir: this.outputDir });
    this.candidateFinder = new ClipCandidateFinder(options);
    this.transcriptProcessor = new TranscriptProcessor();
  }

  /**
   * Extract viral clips from an episode
   */
  async extractFromEpisode(
    episode: PodcastEpisode,
    transcript: Transcript,
    options: ExtractorOptions = {}
  ): Promise<ProcessedClip[]> {
    if (!episode.localPath) {
      throw new Error(`Episode has no local audio file: ${episode.title}`);
    }

    logger.info(`Extracting clips from: ${episode.title}`);

    // Step 1: Find viral candidates
    const candidates = await this.candidateFinder.findCandidates(transcript, options);

    if (candidates.length === 0) {
      logger.warn('No viral clips found above threshold');
      return [];
    }

    // Step 2: Create output directory for this episode
    const episodeOutputDir = path.join(this.outputDir, episode.id);
    await ensureDir(episodeOutputDir);

    // Step 3: Extract audio clips
    const processedClips: ProcessedClip[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      logger.step(
        i + 1, 
        candidates.length, 
        `Extracting: Score ${candidate.viralScore?.overall}/10 (${formatDuration(candidate.duration)})`
      );

      try {
        const processedClip = await this.processCandidate(
          episode,
          candidate,
          episodeOutputDir,
          options
        );
        processedClips.push(processedClip);
      } catch (error) {
        logger.error(`Failed to process candidate ${candidate.id}: ${(error as Error).message}`);
      }
    }

    // Step 4: Save extraction report
    await this.saveExtractionReport(episode, processedClips, episodeOutputDir);

    logger.success(`Extracted ${processedClips.length} clips`);

    return processedClips;
  }

  /**
   * Process a single clip candidate
   */
  private async processCandidate(
    episode: PodcastEpisode,
    candidate: ClipCandidate,
    outputDir: string,
    options: ExtractorOptions
  ): Promise<ProcessedClip> {
    // Adjust boundaries for clean cuts
    const adjusted = await this.audioClipper.adjustBoundaries(
      episode.localPath!,
      candidate.startTime,
      candidate.endTime
    );

    // Extract audio
    const audioPath = path.join(outputDir, `${candidate.id}.mp3`);
    await this.audioClipper.extractClip(
      episode.localPath!,
      adjusted.start,
      adjusted.end,
      audioPath,
      options.clipOptions
    );

    // Generate metadata
    const metadata = this.generateMetadata(episode, candidate);

    // Save captions file
    const captionsPath = path.join(outputDir, `${candidate.id}.srt`);
    await this.saveCaptions(candidate, captionsPath);

    return {
      id: candidate.id,
      candidate,
      audioPath,
      captionsPath,
      metadata,
    };
  }

  /**
   * Generate clip metadata for social media
   */
  private generateMetadata(
    episode: PodcastEpisode,
    candidate: ClipCandidate
  ): ClipMetadata {
    const viralScore = candidate.viralScore;
    
    // Generate title from first sentence or truncated text
    let title = candidate.text.split(/[.!?]/)[0] || candidate.text;
    if (title.length > 100) {
      title = title.slice(0, 97) + '...';
    }

    // Use GPT-suggested caption or generate one
    const caption = viralScore?.suggestedCaption || this.generateCaption(candidate);

    // Use GPT-suggested hashtags or generate defaults
    const hashtags = viralScore?.suggestedHashtags || [
      '#podcast',
      '#viral',
      '#mustwatch',
      '#podcastclips',
    ];

    return {
      title,
      description: `Clip from ${episode.title}: ${title}`,
      caption,
      hashtags,
      viralScore: viralScore?.overall || 0,
      duration: candidate.duration,
      createdAt: new Date(),
    };
  }

  /**
   * Generate a social media caption
   */
  private generateCaption(candidate: ClipCandidate): string {
    const text = candidate.text;
    
    // Try to find a quotable section
    const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
    
    if (sentences.length > 0) {
      // Use the most impactful sentence (often the first or one with strong words)
      const impactfulSentence = sentences.find(s => 
        s.match(/\b(never|always|truth|secret|amazing|incredible|everyone|nobody)\b/i)
      ) || sentences[0];

      if (impactfulSentence.length <= 200) {
        return `"${impactfulSentence}"`;
      }
    }

    // Fallback: truncate the text
    if (text.length <= 200) {
      return text;
    }

    return text.slice(0, 197) + '...';
  }

  /**
   * Save captions/subtitles file
   */
  private async saveCaptions(
    candidate: ClipCandidate,
    outputPath: string
  ): Promise<void> {
    const lines: string[] = [];
    let index = 1;

    for (const segment of candidate.segments) {
      // Adjust times relative to clip start
      const relativeStart = segment.start - candidate.startTime;
      const relativeEnd = segment.end - candidate.startTime;

      lines.push(`${index}`);
      lines.push(`${this.formatSRTTime(relativeStart)} --> ${this.formatSRTTime(relativeEnd)}`);
      lines.push(segment.text);
      lines.push('');
      index++;
    }

    const { writeFile } = await import('fs/promises');
    await writeFile(outputPath, lines.join('\n'), 'utf-8');
  }

  /**
   * Format time for SRT files
   */
  private formatSRTTime(seconds: number): string {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
  }

  /**
   * Save extraction report
   */
  private async saveExtractionReport(
    episode: PodcastEpisode,
    clips: ProcessedClip[],
    outputDir: string
  ): Promise<void> {
    const report = {
      episodeId: episode.id,
      episodeTitle: episode.title,
      extractedAt: new Date().toISOString(),
      totalClips: clips.length,
      clips: clips.map(clip => ({
        id: clip.id,
        startTime: clip.candidate.startTime,
        endTime: clip.candidate.endTime,
        duration: clip.candidate.duration,
        viralScore: clip.candidate.viralScore?.overall,
        reasoning: clip.candidate.viralScore?.reasoning,
        audioPath: clip.audioPath,
        metadata: clip.metadata,
      })),
    };

    await writeJson(path.join(outputDir, 'report.json'), report);
  }

  /**
   * Extract clips from multiple episodes
   */
  async extractFromMultipleEpisodes(
    episodes: Array<{ episode: PodcastEpisode; transcript: Transcript }>,
    options: ExtractorOptions = {}
  ): Promise<Map<string, ProcessedClip[]>> {
    const results = new Map<string, ProcessedClip[]>();

    for (let i = 0; i < episodes.length; i++) {
      const { episode, transcript } = episodes[i];
      logger.info(`\n[Episode ${i + 1}/${episodes.length}] ${episode.title}`);

      try {
        const clips = await this.extractFromEpisode(episode, transcript, options);
        results.set(episode.id, clips);
      } catch (error) {
        logger.error(`Failed to process episode: ${(error as Error).message}`);
        results.set(episode.id, []);
      }
    }

    return results;
  }

  /**
   * Get extraction statistics
   */
  getStatistics(clips: ProcessedClip[]): {
    totalClips: number;
    averageScore: number;
    averageDuration: number;
    topScore: number;
    totalDuration: number;
  } {
    if (clips.length === 0) {
      return {
        totalClips: 0,
        averageScore: 0,
        averageDuration: 0,
        topScore: 0,
        totalDuration: 0,
      };
    }

    const scores = clips.map(c => c.candidate.viralScore?.overall || 0);
    const durations = clips.map(c => c.candidate.duration);

    return {
      totalClips: clips.length,
      averageScore: scores.reduce((a, b) => a + b, 0) / scores.length,
      averageDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
      topScore: Math.max(...scores),
      totalDuration: durations.reduce((a, b) => a + b, 0),
    };
  }
}
