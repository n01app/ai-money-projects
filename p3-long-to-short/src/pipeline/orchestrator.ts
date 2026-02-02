import { nanoid } from 'nanoid';
import { videoIngestionService } from '../ingestion/index.js';
import { whisperTranscriber } from '../transcriber/index.js';
import { clipFinder } from '../analyzer/index.js';
import { videoClipper } from '../clipper/index.js';
import { captionGenerator } from '../captions/index.js';
import { multiFormatExporter } from '../exporter/index.js';
import { config, getOutputPath, getTempPath } from '../config/index.js';
import { logger, logStep, logSuccess, logError } from '../utils/logger.js';
import { ensureDir, writeJson, readJson, fileExists, formatDuration } from '../utils/fs.js';
import type {
  VideoSource,
  PipelineState,
  ProcessingOptions,
  IngestedVideo,
  Transcription,
  AnalysisResult,
  ClippedVideo,
  Caption,
  ExportedVideo,
} from '../types/index.js';

const DEFAULT_OPTIONS: ProcessingOptions = {
  maxClips: 10,
  minClipDuration: 15,
  maxClipDuration: 60,
  platforms: ['youtube_shorts', 'tiktok', 'instagram_reels'],
  generateCaptions: true,
  captionFormat: 'ass',
  language: 'en',
};

export class PipelineOrchestrator {
  /**
   * Run the complete video-to-shorts pipeline
   */
  async run(
    input: string | VideoSource,
    options: Partial<ProcessingOptions> = {}
  ): Promise<PipelineState> {
    const mergedOptions = { ...DEFAULT_OPTIONS, ...options };
    const pipelineId = nanoid(10);

    // Determine source
    const source: VideoSource =
      typeof input === 'string'
        ? videoIngestionService.detectSourceType(input)
        : input;

    // Initialize pipeline state
    const state: PipelineState = {
      id: pipelineId,
      status: 'pending',
      source,
      startedAt: new Date().toISOString(),
    };

    // Ensure output directories exist
    await ensureDir(config.paths.outputDir);
    await ensureDir(config.paths.tempDir);

    logger.info('═══════════════════════════════════════════════════════════════');
    logger.info(`🎬 Long-to-Short Pipeline Started (ID: ${pipelineId})`);
    logger.info('═══════════════════════════════════════════════════════════════');

    try {
      // Step 1: Ingest video
      state.status = 'ingesting';
      const ingestedVideo = await this.ingestVideo(source);
      state.ingestedVideo = ingestedVideo;

      // Save state
      await this.saveState(state);

      // Step 2: Transcribe
      state.status = 'transcribing';
      const transcription = await this.transcribeVideo(ingestedVideo, mergedOptions.language);
      state.transcription = transcription;

      await this.saveState(state);

      // Step 3: Analyze and find clips
      state.status = 'analyzing';
      const analysis = await this.analyzeForClips(transcription, mergedOptions);
      state.analysis = analysis;

      await this.saveState(state);

      // Step 4: Create clips
      state.status = 'clipping';
      const clips = await this.createClips(ingestedVideo, analysis);
      state.clips = clips;

      await this.saveState(state);

      // Step 5: Generate captions
      let captions: Caption[] = [];
      if (mergedOptions.generateCaptions) {
        state.status = 'captioning';
        captions = await this.generateCaptions(
          clips,
          transcription,
          analysis.clips,
          mergedOptions.captionFormat
        );
        state.captions = captions;

        await this.saveState(state);
      }

      // Step 6: Export to platforms
      state.status = 'exporting';
      const exports = await this.exportToplatforms(
        clips,
        analysis.clips,
        captions,
        mergedOptions.platforms
      );
      state.exports = exports;

      // Complete
      state.status = 'completed';
      state.completedAt = new Date().toISOString();

      await this.saveState(state);

      // Log summary
      this.logSummary(state);

      return state;
    } catch (error) {
      state.status = 'failed';
      state.error = error instanceof Error ? error.message : String(error);
      state.completedAt = new Date().toISOString();

      await this.saveState(state);

      logError('Pipeline failed', error as Error);
      throw error;
    }
  }

  /**
   * Resume a failed pipeline from a specific state
   */
  async resume(stateFilePath: string): Promise<PipelineState> {
    const state = await readJson<PipelineState>(stateFilePath);
    logger.info(`Resuming pipeline ${state.id} from status: ${state.status}`);

    const options = DEFAULT_OPTIONS;

    // Continue from where it failed
    switch (state.status) {
      case 'ingesting':
        return this.run(state.source, options);

      case 'transcribing':
        if (!state.ingestedVideo) {
          throw new Error('Cannot resume: missing ingested video');
        }
        state.transcription = await this.transcribeVideo(state.ingestedVideo, options.language);
        // Continue with analysis...
        break;

      // ... handle other cases
    }

    return state;
  }

  /**
   * Step 1: Ingest video
   */
  private async ingestVideo(source: VideoSource): Promise<IngestedVideo> {
    logger.info('\n📥 STEP 1: Video Ingestion');
    logger.info('───────────────────────────────────────────────────────────────');

    const video = await videoIngestionService.ingest(source);

    logger.info(`  Title: ${video.title}`);
    logger.info(`  Duration: ${formatDuration(video.duration)}`);
    logger.info(`  Local path: ${video.localPath}`);

    return video;
  }

  /**
   * Step 2: Transcribe video
   */
  private async transcribeVideo(
    video: IngestedVideo,
    language: string
  ): Promise<Transcription> {
    logger.info('\n🎙️ STEP 2: Transcription (Whisper)');
    logger.info('───────────────────────────────────────────────────────────────');

    const transcription = await whisperTranscriber.transcribe(video, language);

    logger.info(`  Language: ${transcription.language}`);
    logger.info(`  Segments: ${transcription.segments.length}`);
    logger.info(`  Characters: ${transcription.fullText.length}`);

    return transcription;
  }

  /**
   * Step 3: Analyze for viral clips
   */
  private async analyzeForClips(
    transcription: Transcription,
    options: ProcessingOptions
  ): Promise<AnalysisResult> {
    logger.info('\n🔍 STEP 3: AI Clip Analysis (GPT-4)');
    logger.info('───────────────────────────────────────────────────────────────');

    const analysis = await clipFinder.findClips(transcription, options);

    logger.info(`  Clips found: ${analysis.totalClipsFound}`);
    logger.info(`  Processing time: ${analysis.processingTime}ms`);

    return analysis;
  }

  /**
   * Step 4: Create video clips
   */
  private async createClips(
    video: IngestedVideo,
    analysis: AnalysisResult
  ): Promise<ClippedVideo[]> {
    logger.info('\n✂️ STEP 4: Video Clipping (FFmpeg)');
    logger.info('───────────────────────────────────────────────────────────────');

    const clips = await videoClipper.createClips(video, analysis);

    logger.info(`  Clips created: ${clips.length}`);

    return clips;
  }

  /**
   * Step 5: Generate captions
   */
  private async generateCaptions(
    clips: ClippedVideo[],
    transcription: Transcription,
    suggestions: any[],
    format: 'srt' | 'ass'
  ): Promise<Caption[]> {
    logger.info('\n📝 STEP 5: Caption Generation');
    logger.info('───────────────────────────────────────────────────────────────');

    const captions = await captionGenerator.generateCaptionsForClips(
      clips,
      transcription,
      suggestions,
      format
    );

    logger.info(`  Captions generated: ${captions.length}`);

    return captions;
  }

  /**
   * Step 6: Export to platforms
   */
  private async exportToplatforms(
    clips: ClippedVideo[],
    suggestions: any[],
    captions: Caption[],
    platforms: any[]
  ): Promise<ExportedVideo[]> {
    logger.info('\n📤 STEP 6: Multi-Platform Export');
    logger.info('───────────────────────────────────────────────────────────────');

    const exports = await multiFormatExporter.exportAllClips(
      clips,
      suggestions,
      captions,
      { platforms, burnCaptions: true }
    );

    logger.info(`  Total exports: ${exports.length}`);

    return exports;
  }

  /**
   * Save pipeline state to disk
   */
  private async saveState(state: PipelineState): Promise<void> {
    const statePath = getOutputPath(state.id, 'pipeline-state.json');
    await writeJson(statePath, state);
  }

  /**
   * Log final summary
   */
  private logSummary(state: PipelineState): void {
    const duration = state.completedAt
      ? (new Date(state.completedAt).getTime() - new Date(state.startedAt).getTime()) / 1000
      : 0;

    logger.info('\n═══════════════════════════════════════════════════════════════');
    logger.info('✅ PIPELINE COMPLETED SUCCESSFULLY');
    logger.info('═══════════════════════════════════════════════════════════════');
    logger.info(`  Pipeline ID: ${state.id}`);
    logger.info(`  Video: ${state.ingestedVideo?.title}`);
    logger.info(`  Total duration: ${formatDuration(duration)}`);
    logger.info(`  Clips created: ${state.clips?.length || 0}`);
    logger.info(`  Exports: ${state.exports?.length || 0}`);
    logger.info(`  Output directory: ${getOutputPath(state.id)}`);
    logger.info('═══════════════════════════════════════════════════════════════\n');

    // List all exports
    if (state.exports && state.exports.length > 0) {
      logger.info('📁 Exported files:');
      for (const exp of state.exports) {
        logger.info(`  → [${exp.platform}] ${exp.outputPath}`);
      }
    }
  }
}

export const pipelineOrchestrator = new PipelineOrchestrator();
