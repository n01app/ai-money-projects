/**
 * P2: Trivia & Facts Video Generator
 * 
 * A complete system for generating "Did You Know" facts videos
 * with AI-powered content, voice synthesis, and video creation.
 * 
 * @module p2-trivia-facts
 */

// Configuration
export { config, CATEGORIES, VOICE_OPTIONS } from './config/index.js';
export type { Category, VoiceId } from './config/index.js';

// Types
export type {
  Fact,
  Script,
  Audio,
  VisualAsset,
  VideoProject,
  Database,
  FactGenerationOptions,
  ScriptGenerationOptions,
  AudioGenerationOptions,
  VideoGenerationOptions,
} from './types/index.js';

// Database
export { FactDatabase, getDatabase } from './database/index.js';

// Generator
export { FactGenerator, getFactGenerator } from './generator/fact-generator.js';
export { ScriptWriter, getScriptWriter } from './generator/script-writer.js';

// TTS
export { ElevenLabsTTS, getElevenLabsTTS } from './tts/elevenlabs.js';

// Visuals
export { PexelsClient, getPexelsClient } from './visuals/pexels.js';
export { VideoGenerator, getVideoGenerator } from './visuals/video-generator.js';

// Publisher
export { Publisher, getPublisher } from './publisher/index.js';

// Utilities
export {
  logger,
  logSection,
  logStep,
  logSuccess,
  logError,
  ensureDir,
  readJSON,
  writeJSON,
  fileExists,
  delay,
  retry,
  chunk,
  pickRandom,
  estimateReadingDuration,
  formatDuration,
  sanitizeFilename,
} from './utils/index.js';

/**
 * Quick start example:
 * 
 * ```typescript
 * import { 
 *   getDatabase, 
 *   getFactGenerator, 
 *   getScriptWriter,
 *   getElevenLabsTTS,
 *   getPexelsClient,
 *   getVideoGenerator,
 *   getPublisher
 * } from 'p2-trivia-facts';
 * 
 * async function createVideo() {
 *   // Get a random fact
 *   const db = await getDatabase();
 *   const [fact] = db.getRandomUnusedFacts(1, 'Science');
 *   
 *   // Generate script
 *   const scriptWriter = getScriptWriter();
 *   const script = await scriptWriter.generateScript(fact);
 *   
 *   // Generate audio
 *   const tts = getElevenLabsTTS();
 *   const audio = await tts.generateForScript(script);
 *   
 *   // Get visuals
 *   const pexels = getPexelsClient();
 *   const [visual] = await pexels.getVisualsForCategory(fact.category, 1);
 *   
 *   // Create video
 *   const videoGen = getVideoGenerator();
 *   const project = await videoGen.createTriviaVideo(fact, script, audio, visual);
 *   
 *   // Prepare for publishing
 *   const publisher = getPublisher();
 *   await publisher.prepareForPublishing(project, fact, script);
 *   
 *   console.log('Video ready:', project.outputPath);
 * }
 * ```
 */
