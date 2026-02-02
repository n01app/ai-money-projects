/**
 * Long-to-Short Video Converter
 * 
 * Transform long-form videos into viral short-form content
 * optimized for YouTube Shorts, TikTok, Instagram Reels, and LinkedIn.
 * 
 * @example
 * ```typescript
 * import { pipelineOrchestrator } from 'p3-long-to-short';
 * 
 * // Process a YouTube video
 * const result = await pipelineOrchestrator.run(
 *   'https://youtube.com/watch?v=xxx',
 *   {
 *     maxClips: 10,
 *     platforms: ['youtube_shorts', 'tiktok'],
 *     generateCaptions: true,
 *   }
 * );
 * 
 * console.log(result.exports);
 * ```
 */

// Types
export * from './types/index.js';

// Config
export { config, getOutputPath, getTempPath } from './config/index.js';

// Utils
export * from './utils/index.js';

// Ingestion
export {
  VideoIngestionService,
  videoIngestionService,
  YouTubeDownloader,
  youtubeDownloader,
  LocalIngester,
  localIngester,
} from './ingestion/index.js';

// Transcription
export {
  WhisperTranscriber,
  whisperTranscriber,
} from './transcriber/index.js';

// Analysis
export {
  ClipFinder,
  clipFinder,
} from './analyzer/index.js';

// Clipping
export {
  VideoClipper,
  videoClipper,
} from './clipper/index.js';

// Captions
export {
  CaptionGenerator,
  captionGenerator,
  CAPTION_PRESETS,
} from './captions/index.js';

// Export
export {
  MultiFormatExporter,
  multiFormatExporter,
} from './exporter/index.js';

// Pipeline
export {
  PipelineOrchestrator,
  pipelineOrchestrator,
} from './pipeline/index.js';
