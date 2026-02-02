/**
 * Main Pipeline Orchestrator
 * Coordinates the full Reddit Story to Video workflow
 */

import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { logger, logPipelineStart, logPipelineStep, logPipelineComplete } from '../utils/logger.js';
import { saveJson, initializeDirectories } from '../utils/file-utils.js';
import { scrapeSubreddit, scrapeAllSubreddits, getTopStories } from '../scraper/index.js';
import { generateScript, generateScriptsBatch } from '../processor/index.js';
import { generateAudioFromScript, generateSubtitles, hasEnoughCharacters } from '../tts/index.js';
import { renderVideo, getRandomBackground, getRandomMusic } from '../video/index.js';
import path from 'path';
import type {
  ProcessedStory,
  NarrationScript,
  AudioFile,
  GeneratedVideo,
  PipelineStatus,
  SubtitleEntry,
} from '../types/index.js';

interface PipelineResult {
  storyId: string;
  success: boolean;
  story?: ProcessedStory;
  script?: NarrationScript;
  audio?: AudioFile;
  subtitles?: SubtitleEntry[];
  video?: GeneratedVideo;
  error?: string;
  duration: number;
}

/**
 * Process a single story through the entire pipeline
 */
export async function processStory(
  story: ProcessedStory,
  options: {
    format?: 'shorts' | 'standard';
    backgroundPath?: string;
    musicPath?: string;
    skipVideo?: boolean;
  } = {}
): Promise<PipelineResult> {
  const startTime = Date.now();
  const storyId = story.id;
  
  logPipelineStart(storyId);
  
  const result: PipelineResult = {
    storyId,
    success: false,
    story,
    duration: 0,
  };

  try {
    // Step 1: Generate narration script with GPT-4
    logPipelineStep(storyId, 'Script Generation', 'start');
    const script = await generateScript(story);
    result.script = script;
    logPipelineStep(storyId, 'Script Generation', 'complete', `${script.estimatedDuration}s estimated`);

    // Step 2: Check character quota
    const hasQuota = await hasEnoughCharacters(script.fullScript);
    if (!hasQuota) {
      throw new Error('Insufficient ElevenLabs character quota');
    }

    // Step 3: Generate audio with ElevenLabs
    logPipelineStep(storyId, 'TTS Audio', 'start');
    const audio = await generateAudioFromScript(script);
    result.audio = audio;
    logPipelineStep(storyId, 'TTS Audio', 'complete', `${audio.duration}s actual`);

    // Step 4: Generate subtitles
    logPipelineStep(storyId, 'Subtitles', 'start');
    const { entries } = await generateSubtitles(script, audio.duration, storyId);
    result.subtitles = entries;
    logPipelineStep(storyId, 'Subtitles', 'complete', `${entries.length} entries`);

    // Step 5: Render video (optional)
    if (!options.skipVideo) {
      logPipelineStep(storyId, 'Video Render', 'start');
      
      // Get background and music if not provided
      const backgroundPath = options.backgroundPath || await getRandomBackground();
      const musicPath = options.musicPath || await getRandomMusic();
      
      const video = await renderVideo(storyId, audio, entries, {
        format: options.format || 'shorts',
        backgroundPath,
        musicPath,
      });
      result.video = video;
      logPipelineStep(storyId, 'Video Render', 'complete', video.filePath);
    }

    result.success = true;
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logPipelineStep(storyId, 'Pipeline', 'error', errorMessage);
    result.error = errorMessage;
  }

  result.duration = (Date.now() - startTime) / 1000;
  logPipelineComplete(storyId, result.duration);

  // Save result to file
  const resultPath = path.join(config.paths.output, 'results', `${storyId}_result.json`);
  await saveJson(resultPath, result);

  return result;
}

/**
 * Process multiple stories in sequence
 */
export async function processBatch(
  stories: ProcessedStory[],
  options: {
    format?: 'shorts' | 'standard';
    maxConcurrent?: number;
  } = {}
): Promise<PipelineResult[]> {
  const results: PipelineResult[] = [];
  const maxConcurrent = options.maxConcurrent || 1; // Default to sequential

  logger.info(`Processing batch of ${stories.length} stories...`);

  // Process sequentially to respect rate limits
  for (let i = 0; i < stories.length; i++) {
    const story = stories[i];
    logger.info(`Processing story ${i + 1}/${stories.length}: ${story.id}`);
    
    try {
      const result = await processStory(story, {
        format: options.format,
      });
      results.push(result);
      
      // Delay between stories to respect rate limits
      if (i < stories.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    } catch (error) {
      logger.error(`Failed to process story ${story.id}:`, error);
      results.push({
        storyId: story.id,
        success: false,
        story,
        error: error instanceof Error ? error.message : String(error),
        duration: 0,
      });
    }
  }

  // Summary
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  logger.info(`Batch complete: ${successful} successful, ${failed} failed`);

  return results;
}

/**
 * Run the full automated pipeline
 * 1. Scrape stories
 * 2. Process top N stories
 * 3. Generate videos
 */
export async function runFullPipeline(options: {
  maxStories?: number;
  format?: 'shorts' | 'standard';
  subreddits?: string[];
} = {}): Promise<PipelineResult[]> {
  const maxStories = options.maxStories || config.pipeline.maxStoriesPerRun;
  
  logger.info('='.repeat(50));
  logger.info('Starting Full Pipeline');
  logger.info('='.repeat(50));

  // Initialize directories
  await initializeDirectories();

  // Step 1: Scrape stories
  logger.info('Step 1: Scraping Reddit stories...');
  const stories = await getTopStories(maxStories);
  
  if (stories.length === 0) {
    logger.warn('No stories found matching criteria');
    return [];
  }

  logger.info(`Found ${stories.length} stories to process`);

  // Step 2: Process each story
  logger.info('Step 2: Processing stories through pipeline...');
  const results = await processBatch(stories, {
    format: options.format,
  });

  // Step 3: Generate summary report
  logger.info('Step 3: Generating summary...');
  const summary = {
    timestamp: new Date().toISOString(),
    totalStories: stories.length,
    successful: results.filter(r => r.success).length,
    failed: results.filter(r => !r.success).length,
    totalDuration: results.reduce((sum, r) => sum + r.duration, 0),
    results: results.map(r => ({
      storyId: r.storyId,
      success: r.success,
      duration: r.duration,
      videoPath: r.video?.filePath,
      error: r.error,
    })),
  };

  const summaryPath = path.join(config.paths.output, 'pipeline_summary.json');
  await saveJson(summaryPath, summary);

  logger.info('='.repeat(50));
  logger.info('Pipeline Complete');
  logger.info(`Total: ${summary.successful}/${summary.totalStories} successful`);
  logger.info(`Duration: ${summary.totalDuration.toFixed(1)}s`);
  logger.info('='.repeat(50));

  return results;
}

/**
 * Quick test pipeline with a single story
 */
export async function testPipeline(subreddit: string = 'AmItheAsshole'): Promise<PipelineResult | null> {
  logger.info('Running test pipeline...');
  
  await initializeDirectories();

  // Get one story
  const subredditConfig = config.subreddits.find(s => s.name === subreddit);
  if (!subredditConfig) {
    logger.error(`Subreddit ${subreddit} not configured`);
    return null;
  }

  const stories = await scrapeSubreddit(subredditConfig, 5);
  if (stories.length === 0) {
    logger.error('No stories found');
    return null;
  }

  const story = stories[0];
  logger.info(`Testing with story: ${story.originalPost.title.slice(0, 50)}...`);

  return processStory(story, { format: 'shorts' });
}
