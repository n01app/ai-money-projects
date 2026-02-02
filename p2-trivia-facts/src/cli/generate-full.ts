#!/usr/bin/env node

import { config, CATEGORIES, Category } from '../config/index.js';
import { getDatabase } from '../database/index.js';
import { getFactGenerator, getScriptWriter } from '../generator/index.js';
import { getElevenLabsTTS } from '../tts/index.js';
import { getPexelsClient, getVideoGenerator } from '../visuals/index.js';
import { getPublisher } from '../publisher/index.js';
import { logger, logSection, logStep, logSuccess, logError, ensureDir } from '../utils/index.js';

interface GenerationOptions {
  category?: Category;
  useExisting?: boolean;
  skipVideo?: boolean;
  skipPublish?: boolean;
}

/**
 * Main pipeline for generating a complete trivia video
 */
async function generateTriviaVideo(options: GenerationOptions = {}): Promise<void> {
  const {
    category = config.DEFAULT_CATEGORY as Category,
    useExisting = true,
    skipVideo = false,
    skipPublish = false,
  } = options;

  logSection('P2: TRIVIA & FACTS VIDEO GENERATOR');
  logger.info(`Category: ${category}`);
  logger.info(`Mode: ${useExisting ? 'Use existing facts' : 'Generate new facts'}`);

  try {
    // Ensure output directories exist
    await ensureDir(config.PATHS.output);
    await ensureDir(config.PATHS.temp);

    // Step 1: Get or generate a fact
    logStep(1, 6, 'Getting fact...');
    const db = await getDatabase();
    let fact;

    if (useExisting) {
      const facts = db.getRandomUnusedFacts(1, category);
      if (facts.length === 0) {
        logger.info('No unused facts, generating new ones...');
        const generator = getFactGenerator();
        const newFacts = await generator.generateAndSave({ category, count: 5 });
        fact = newFacts[0];
      } else {
        fact = facts[0];
      }
    } else {
      const generator = getFactGenerator();
      const newFacts = await generator.generateAndSave({ category, count: 1 });
      fact = newFacts[0];
    }

    logger.info(`Fact: "${fact.fact.substring(0, 80)}..."`);

    // Step 2: Generate script
    logStep(2, 6, 'Generating script...');
    const scriptWriter = getScriptWriter();
    const script = await scriptWriter.generateScript(fact, {
      style: 'casual',
      includeCallToAction: true,
      targetDuration: 30,
    });
    logger.info(`Script generated: ${script.wordCount} words, ~${Math.round(script.duration)}s`);

    // Step 3: Generate audio
    logStep(3, 6, 'Generating audio with ElevenLabs...');
    const tts = getElevenLabsTTS();
    const audio = await tts.generateForScript(script, {
      voiceId: config.ELEVENLABS_VOICE_ID,
      stability: 0.5,
      similarityBoost: 0.75,
    });
    logger.info(`Audio generated: ${audio.filePath}`);

    // Step 4: Get visuals
    logStep(4, 6, 'Fetching visuals from Pexels...');
    const pexels = getPexelsClient();
    const visuals = await pexels.getVisualsForCategory(category, 1);
    
    if (visuals.length === 0) {
      throw new Error('No visuals found for category');
    }
    
    const visual = visuals[0];
    logger.info(`Visual downloaded: ${visual.localPath}`);

    if (skipVideo) {
      logger.info('Skipping video generation (--skip-video flag)');
      await db.markFactUsed(fact.id);
      logSuccess('Pipeline completed (without video)');
      return;
    }

    // Step 5: Generate video
    logStep(5, 6, 'Creating video with FFmpeg...');
    const videoGenerator = getVideoGenerator();
    const project = await videoGenerator.createTriviaVideo(
      fact,
      script,
      audio,
      visual,
      {
        width: config.VIDEO_WIDTH,
        height: config.VIDEO_HEIGHT,
        fps: config.VIDEO_FPS,
        textOverlay: true,
      }
    );
    logger.info(`Video created: ${project.outputPath}`);

    // Mark fact as used
    await db.markFactUsed(fact.id);

    if (skipPublish) {
      logger.info('Skipping publish preparation (--skip-publish flag)');
      logSuccess('Video generation completed!');
      return;
    }

    // Step 6: Prepare for publishing
    logStep(6, 6, 'Preparing for publishing...');
    const publisher = getPublisher();
    const hashtags = await scriptWriter.generateHashtags(fact, script, 'tiktok');
    const title = await scriptWriter.generateTitle(fact, script);

    const published = await publisher.prepareForPublishing(project, fact, script, {
      title,
      hashtags,
      platform: 'all',
    });

    await publisher.exportMetadata(published.id);

    logSuccess('PIPELINE COMPLETED!');
    logger.info('');
    logger.info('📊 Summary:');
    logger.info(`   Fact ID: ${fact.id}`);
    logger.info(`   Category: ${fact.category}`);
    logger.info(`   Script Duration: ~${Math.round(script.duration)}s`);
    logger.info(`   Video: ${project.outputPath}`);
    logger.info(`   Ready to publish: ${published.videoPath}`);
    logger.info('');

  } catch (error) {
    logError('Pipeline failed', error as Error);
    process.exit(1);
  }
}

/**
 * Parses command line arguments
 */
function parseArgs(): GenerationOptions {
  const args = process.argv.slice(2);
  const options: GenerationOptions = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--category' || arg === '-c') {
      const category = args[++i] as Category;
      if (CATEGORIES.includes(category)) {
        options.category = category;
      } else {
        console.error(`Invalid category: ${category}`);
        console.error(`Valid categories: ${CATEGORIES.join(', ')}`);
        process.exit(1);
      }
    } else if (arg === '--new') {
      options.useExisting = false;
    } else if (arg === '--skip-video') {
      options.skipVideo = true;
    } else if (arg === '--skip-publish') {
      options.skipPublish = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
P2: Trivia & Facts Video Generator

Usage: npm run generate:full [options]

Options:
  -c, --category <name>  Category for the fact (default: ${config.DEFAULT_CATEGORY})
  --new                  Generate a new fact instead of using existing
  --skip-video           Skip video generation
  --skip-publish         Skip publish preparation
  -h, --help             Show this help message

Categories: ${CATEGORIES.join(', ')}

Examples:
  npm run generate:full
  npm run generate:full --category Space
  npm run generate:full --category Animals --new
      `);
      process.exit(0);
    }
  }

  return options;
}

// Run the pipeline
const options = parseArgs();
generateTriviaVideo(options);
