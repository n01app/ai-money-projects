// ============================================
// P4: Podcast Clip Factory - Main Entry Point
// ============================================

// Types
export * from './types/index.js';

// Configuration
export { config, defaultPipelineConfig, defaultVideoConfig } from './config/index.js';

// Ingestion
export { 
  PodcastIngester,
  RSSIngester,
  YouTubeIngester,
  AudioFileIngester 
} from './ingestion/index.js';

// Transcription
export { 
  WhisperTranscriber,
  TranscriptProcessor 
} from './transcriber/index.js';

// Analysis
export { 
  ViralScoreAnalyzer,
  ClipCandidateFinder 
} from './analyzer/index.js';

// Clipping
export { 
  AudioClipper,
  ClipExtractor 
} from './clipper/index.js';

// Processing
export { 
  VideoAssembler,
  CaptionRenderer 
} from './processor/index.js';

// Pipeline
export { PodcastClipPipeline } from './pipeline/index.js';

// Utilities
export { logger, ensureDir, writeJson, readJson } from './utils/index.js';
