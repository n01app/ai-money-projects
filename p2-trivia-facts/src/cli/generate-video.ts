#!/usr/bin/env node

import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config, CATEGORIES, Category } from '../config/index.js';
import { getDatabase } from '../database/index.js';
import { getScriptWriter } from '../generator/index.js';
import { getElevenLabsTTS } from '../tts/index.js';
import { getPexelsClient, getVideoGenerator } from '../visuals/index.js';
import { logger, logSection, logStep, ensureDir } from '../utils/index.js';
import { Fact, Script, Audio, VisualAsset } from '../types/index.js';

async function main() {
  const args = process.argv.slice(2);
  
  let category: Category = 'Science';
  let imagePath: string | undefined;
  let audioPath: string | undefined;
  let textInput: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--category' || args[i] === '-c') {
      category = args[++i] as Category;
    } else if (args[i] === '--image' || args[i] === '-i') {
      imagePath = args[++i];
    } else if (args[i] === '--audio' || args[i] === '-a') {
      audioPath = args[++i];
    } else if (args[i] === '--text' || args[i] === '-t') {
      textInput = args[++i];
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
Generate Video with FFmpeg

Usage: npm run generate:video [options]

Options:
  -c, --category <name>  Category for visuals/fact (default: Science)
  -i, --image <path>     Path to background image
  -a, --audio <path>     Path to audio file
  -t, --text <text>      Custom text (will generate TTS)
  -h, --help             Show this help

If no image/audio provided, will fetch from Pexels and generate with ElevenLabs.

Categories: ${CATEGORIES.join(', ')}
      `);
      process.exit(0);
    }
  }

  if (!CATEGORIES.includes(category)) {
    console.error(`Invalid category: ${category}`);
    process.exit(1);
  }

  logSection('GENERATING VIDEO');

  try {
    await ensureDir(config.PATHS.output);
    await ensureDir(config.PATHS.temp);

    const db = await getDatabase();
    const scriptWriter = getScriptWriter();
    const tts = getElevenLabsTTS();
    const pexels = getPexelsClient();
    const videoGenerator = getVideoGenerator();

    // Get or create fact
    let fact: Fact;
    if (textInput) {
      // Create a temporary fact from input text
      fact = {
        id: uuidv4(),
        category,
        fact: textInput,
        tags: [],
        difficulty: 'medium',
        isVerified: false,
        createdAt: new Date().toISOString(),
        usageCount: 0,
      };
    } else {
      const facts = db.getRandomUnusedFacts(1, category);
      if (facts.length === 0) {
        console.error(`No facts available for category: ${category}`);
        process.exit(1);
      }
      fact = facts[0];
    }

    logger.info(`Fact: "${fact.fact.substring(0, 60)}..."`);

    // Generate script
    logStep(1, 4, 'Generating script...');
    const script = await scriptWriter.generateScript(fact, {
      style: 'casual',
      includeCallToAction: true,
    });
    logger.info(`Script: ${script.wordCount} words`);

    // Get or generate audio
    let audio: Audio;
    if (audioPath) {
      audio = {
        id: uuidv4(),
        scriptId: script.id,
        voiceId: 'custom',
        filePath: audioPath,
        duration: 30, // Will be detected by FFmpeg
        format: path.extname(audioPath).slice(1),
        sampleRate: 44100,
        createdAt: new Date().toISOString(),
      };
    } else {
      logStep(2, 4, 'Generating audio...');
      audio = await tts.generateForScript(script);
    }
    logger.info(`Audio: ${audio.filePath}`);

    // Get or use visual
    let visual: VisualAsset;
    if (imagePath) {
      visual = {
        id: uuidv4(),
        type: 'image',
        source: 'local',
        localPath: imagePath,
        keywords: [category],
        width: config.VIDEO_WIDTH,
        height: config.VIDEO_HEIGHT,
      };
    } else {
      logStep(3, 4, 'Fetching visual from Pexels...');
      const visuals = await pexels.getVisualsForCategory(category, 1);
      if (visuals.length === 0) {
        console.error('No visuals found');
        process.exit(1);
      }
      visual = visuals[0];
    }
    logger.info(`Visual: ${visual.localPath}`);

    // Generate video
    logStep(4, 4, 'Creating video...');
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

    // Mark fact as used if from database
    if (!textInput) {
      await db.markFactUsed(fact.id);
    }

    logger.info('');
    logger.info('✅ VIDEO CREATED SUCCESSFULLY!');
    logger.info(`   Output: ${project.outputPath}`);
    logger.info(`   Duration: ~${Math.round(project.duration)}s`);
    logger.info(`   Resolution: ${project.width}x${project.height}`);

  } catch (error) {
    logger.error('Failed to generate video', error as Error);
    process.exit(1);
  }
}

main();
