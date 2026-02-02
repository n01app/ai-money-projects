// ============================================
// P4: Podcast Clip Factory - Main Pipeline
// ============================================

import type { 
  PodcastEpisode, 
  Transcript, 
  ClipCandidate, 
  ProcessedClip,
  ProcessingResult,
  PipelineConfig 
} from '../types/index.js';
import { PodcastIngester } from '../ingestion/podcast-ingester.js';
import { WhisperTranscriber } from '../transcriber/whisper-transcriber.js';
import { ClipExtractor } from '../clipper/clip-extractor.js';
import { VideoAssembler } from '../processor/video-assembler.js';
import { defaultPipelineConfig, config } from '../config/index.js';
import { logger, ensureDir, writeJson, formatDuration } from '../utils/index.js';
import path from 'path';

export interface PipelineOptions extends Partial<PipelineConfig> {
  skipTranscription?: boolean;
  skipVideoAssembly?: boolean;
  transcriptionLanguage?: string;
}

export class PodcastClipPipeline {
  private ingester: PodcastIngester;
  private transcriber: WhisperTranscriber;
  private extractor: ClipExtractor;
  private videoAssembler: VideoAssembler;
  private config: PipelineConfig;

  constructor(options: PipelineOptions = {}) {
    this.config = { ...defaultPipelineConfig, ...options };
    
    this.ingester = new PodcastIngester(path.join(this.config.outputDir, 'downloads'));
    this.transcriber = new WhisperTranscriber({
      transcriptsDir: path.join(this.config.outputDir, 'transcripts'),
    });
    this.extractor = new ClipExtractor({
      outputDir: path.join(this.config.outputDir, 'clips'),
      minDuration: this.config.minClipDuration,
      maxDuration: this.config.maxClipDuration,
      viralThreshold: this.config.viralScoreThreshold,
      maxCandidates: this.config.maxClipsPerEpisode,
    });
    this.videoAssembler = new VideoAssembler({
      outputDir: path.join(this.config.outputDir, 'clips'),
      videoConfig: this.config.videoConfig,
    });
  }

  /**
   * Run the full pipeline on a podcast source
   */
  async run(
    source: string,
    options: PipelineOptions = {}
  ): Promise<ProcessingResult[]> {
    const opts = { ...this.config, ...options };
    const results: ProcessingResult[] = [];

    logger.info('🎙️ Podcast Clip Factory - Starting Pipeline');
    logger.info('━'.repeat(50));

    try {
      // Step 1: Ingest podcasts
      logger.info('\n📥 Step 1: Ingesting podcast...');
      const episodes = await this.ingester.ingest(source, {
        limit: 1, // Process one episode at a time
        download: true,
      });

      if (episodes.length === 0) {
        logger.warn('No episodes found to process');
        return [];
      }

      logger.success(`Ingested ${episodes.length} episode(s)`);

      // Process each episode
      for (const episode of episodes) {
        const result = await this.processEpisode(episode, opts);
        results.push(result);
      }

      // Summary
      this.printSummary(results);

      return results;
    } catch (error) {
      logger.error(`Pipeline failed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Process a single episode through the pipeline
   */
  async processEpisode(
    episode: PodcastEpisode,
    options: PipelineOptions = {}
  ): Promise<ProcessingResult> {
    const errors: string[] = [];

    logger.info(`\n📼 Processing: ${episode.title}`);
    logger.info(`Duration: ${episode.duration ? formatDuration(episode.duration) : 'Unknown'}`);

    // Step 2: Transcribe
    logger.info('\n🎤 Step 2: Transcribing with Whisper...');
    let transcript: Transcript;
    
    try {
      transcript = await this.transcriber.transcribeEpisode(episode, {
        language: options.transcriptionLanguage,
      });
      logger.success(`Transcribed: ${transcript.segments.length} segments`);
    } catch (error) {
      const errMsg = `Transcription failed: ${(error as Error).message}`;
      logger.error(errMsg);
      errors.push(errMsg);
      
      return {
        episodeId: episode.id,
        episodeTitle: episode.title,
        totalCandidates: 0,
        processedClips: [],
        errors,
      };
    }

    // Step 3: Find and extract viral clips
    logger.info('\n🔍 Step 3: Finding viral moments...');
    let processedClips: ProcessedClip[] = [];
    
    try {
      processedClips = await this.extractor.extractFromEpisode(episode, transcript, {
        minDuration: options.minClipDuration,
        maxDuration: options.maxClipDuration,
        viralThreshold: options.viralScoreThreshold,
      });
    } catch (error) {
      const errMsg = `Clip extraction failed: ${(error as Error).message}`;
      logger.error(errMsg);
      errors.push(errMsg);
    }

    // Step 4: Assemble videos (optional)
    if (!options.skipVideoAssembly && processedClips.length > 0) {
      logger.info('\n🎬 Step 4: Assembling videos with captions...');
      
      for (let i = 0; i < processedClips.length; i++) {
        const clip = processedClips[i];
        logger.step(i + 1, processedClips.length, `Assembling: ${clip.id}`);
        
        try {
          const videoPath = await this.videoAssembler.assembleVideo(clip, {
            quality: 'medium',
          });
          clip.videoPath = videoPath;
        } catch (error) {
          const errMsg = `Video assembly failed for ${clip.id}: ${(error as Error).message}`;
          logger.warn(errMsg);
          errors.push(errMsg);
        }
      }
    }

    return {
      episodeId: episode.id,
      episodeTitle: episode.title,
      totalCandidates: processedClips.length,
      processedClips,
      errors,
    };
  }

  /**
   * Process with a pre-existing transcript
   */
  async processWithTranscript(
    episode: PodcastEpisode,
    transcript: Transcript,
    options: PipelineOptions = {}
  ): Promise<ProcessingResult> {
    logger.info(`\n📼 Processing with existing transcript: ${episode.title}`);

    const errors: string[] = [];
    let processedClips: ProcessedClip[] = [];

    try {
      processedClips = await this.extractor.extractFromEpisode(episode, transcript, {
        minDuration: options.minClipDuration || this.config.minClipDuration,
        maxDuration: options.maxClipDuration || this.config.maxClipDuration,
        viralThreshold: options.viralScoreThreshold || this.config.viralScoreThreshold,
      });

      if (!options.skipVideoAssembly) {
        for (const clip of processedClips) {
          try {
            clip.videoPath = await this.videoAssembler.assembleVideo(clip);
          } catch (error) {
            errors.push(`Video assembly failed for ${clip.id}`);
          }
        }
      }
    } catch (error) {
      errors.push((error as Error).message);
    }

    return {
      episodeId: episode.id,
      episodeTitle: episode.title,
      totalCandidates: processedClips.length,
      processedClips,
      errors,
    };
  }

  /**
   * Batch process multiple sources
   */
  async batchProcess(
    sources: string[],
    options: PipelineOptions = {}
  ): Promise<ProcessingResult[]> {
    const allResults: ProcessingResult[] = [];

    logger.info(`🎙️ Batch Processing ${sources.length} source(s)`);

    for (let i = 0; i < sources.length; i++) {
      logger.info(`\n${'═'.repeat(50)}`);
      logger.info(`Source ${i + 1}/${sources.length}: ${sources[i]}`);
      logger.info('═'.repeat(50));

      try {
        const results = await this.run(sources[i], options);
        allResults.push(...results);
      } catch (error) {
        logger.error(`Failed to process source: ${(error as Error).message}`);
      }
    }

    return allResults;
  }

  /**
   * Get pipeline status and capabilities
   */
  async checkStatus(): Promise<{
    ready: boolean;
    openai: boolean;
    ffmpeg: boolean;
    ytDlp: boolean;
    errors: string[];
  }> {
    const errors: string[] = [];

    // Check OpenAI
    const openai = !!config.openai.apiKey;
    if (!openai) errors.push('OPENAI_API_KEY not set');

    // Check FFmpeg
    const { AudioClipper } = await import('../clipper/audio-clipper.js');
    const audioClipper = new AudioClipper();
    const ffmpeg = await audioClipper.isAvailable();
    if (!ffmpeg) errors.push('FFmpeg not found');

    // Check yt-dlp
    const { YouTubeIngester } = await import('../ingestion/youtube-ingester.js');
    const ytIngester = new YouTubeIngester();
    const ytDlp = await ytIngester.isAvailable();
    if (!ytDlp) errors.push('yt-dlp not found (optional, needed for YouTube)');

    return {
      ready: openai && ffmpeg,
      openai,
      ffmpeg,
      ytDlp,
      errors,
    };
  }

  /**
   * Print processing summary
   */
  private printSummary(results: ProcessingResult[]): void {
    logger.info('\n' + '═'.repeat(50));
    logger.info('📊 Pipeline Summary');
    logger.info('═'.repeat(50));

    let totalClips = 0;
    let totalErrors = 0;

    for (const result of results) {
      totalClips += result.processedClips.length;
      totalErrors += result.errors.length;

      logger.info(`\n📼 ${result.episodeTitle}`);
      logger.info(`   Clips extracted: ${result.processedClips.length}`);
      
      if (result.processedClips.length > 0) {
        const topClip = result.processedClips[0];
        logger.info(`   Top clip score: ${topClip.candidate.viralScore?.overall}/10`);
      }
      
      if (result.errors.length > 0) {
        logger.warn(`   Errors: ${result.errors.length}`);
      }
    }

    logger.info('\n' + '─'.repeat(50));
    logger.success(`Total clips: ${totalClips}`);
    if (totalErrors > 0) {
      logger.warn(`Total errors: ${totalErrors}`);
    }
    logger.info(`Output directory: ${this.config.outputDir}`);
  }

  /**
   * Save final results to JSON
   */
  async saveResults(
    results: ProcessingResult[],
    outputPath?: string
  ): Promise<void> {
    const savePath = outputPath || path.join(this.config.outputDir, 'results.json');
    
    const data = {
      processedAt: new Date().toISOString(),
      config: {
        minClipDuration: this.config.minClipDuration,
        maxClipDuration: this.config.maxClipDuration,
        viralScoreThreshold: this.config.viralScoreThreshold,
      },
      results: results.map(r => ({
        ...r,
        processedClips: r.processedClips.map(c => ({
          id: c.id,
          audioPath: c.audioPath,
          videoPath: c.videoPath,
          captionsPath: c.captionsPath,
          viralScore: c.candidate.viralScore?.overall,
          duration: c.candidate.duration,
          metadata: c.metadata,
        })),
      })),
    };

    await writeJson(savePath, data);
    logger.success(`Results saved to: ${savePath}`);
  }
}
