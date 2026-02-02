#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Clip Extraction CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import path from 'path';
import { AudioClipper } from '../clipper/audio-clipper.js';
import { logger, ensureDir, formatTime, formatDuration } from '../utils/index.js';

const program = new Command();

program
  .name('clip')
  .description('✂️ Extract audio clips from podcast episodes')
  .argument('<audio>', 'Input audio file')
  .option('-s, --start <time>', 'Start time (seconds or HH:MM:SS)')
  .option('-e, --end <time>', 'End time (seconds or HH:MM:SS)')
  .option('-d, --duration <seconds>', 'Duration in seconds (alternative to --end)')
  .option('-o, --output <path>', 'Output file path')
  .option('--fade-in <seconds>', 'Fade in duration', '0.3')
  .option('--fade-out <seconds>', 'Fade out duration', '0.3')
  .option('--normalize', 'Normalize audio levels', true)
  .option('--no-normalize', 'Disable audio normalization')
  .action(async (audio, options) => {
    const spinner = ora('Initializing clipper...').start();

    try {
      const clipper = new AudioClipper();

      // Check FFmpeg
      const available = await clipper.isAvailable();
      if (!available) {
        spinner.fail('FFmpeg not found');
        logger.error('Please install FFmpeg: brew install ffmpeg');
        process.exit(1);
      }

      // Parse start time
      const startTime = parseTime(options.start || '0');
      
      // Calculate end time
      let endTime: number;
      if (options.end) {
        endTime = parseTime(options.end);
      } else if (options.duration) {
        endTime = startTime + parseFloat(options.duration);
      } else {
        // Default: get full duration
        const duration = await clipper.getAudioDuration(audio);
        endTime = duration;
      }

      const clipDuration = endTime - startTime;
      
      if (clipDuration <= 0) {
        spinner.fail('Invalid time range');
        logger.error('End time must be greater than start time');
        process.exit(1);
      }

      spinner.text = `Extracting clip (${formatDuration(clipDuration)})...`;

      // Generate output path if not specified
      const outputDir = path.dirname(options.output || audio);
      await ensureDir(outputDir);
      
      const outputPath = options.output || 
        audio.replace(/\.[^.]+$/, `_clip_${startTime}-${endTime}.mp3`);

      // Extract clip
      const result = await clipper.extractClip(
        audio,
        startTime,
        endTime,
        outputPath,
        {
          fadeIn: parseFloat(options.fadeIn),
          fadeOut: parseFloat(options.fadeOut),
          normalize: options.normalize,
        }
      );

      spinner.succeed('Clip extracted successfully');

      console.log('\n📋 Clip Details:');
      console.log(`   Input: ${path.basename(audio)}`);
      console.log(`   Output: ${path.basename(result)}`);
      console.log(`   Time: ${formatTime(startTime)} → ${formatTime(endTime)}`);
      console.log(`   Duration: ${formatDuration(clipDuration)}`);

    } catch (error) {
      spinner.fail('Clip extraction failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program
  .command('batch')
  .description('Extract multiple clips from timestamps file')
  .argument('<audio>', 'Input audio file')
  .argument('<timestamps>', 'JSON file with clip definitions')
  .option('-o, --output <dir>', 'Output directory', './output/clips')
  .action(async (audio, timestamps, options) => {
    const spinner = ora('Loading timestamps...').start();

    try {
      const { readJson } = await import('../utils/index.js');
      
      interface ClipDef {
        id?: string;
        start: number;
        end: number;
        name?: string;
      }
      
      const clips = await readJson<ClipDef[]>(timestamps);
      spinner.succeed(`Loaded ${clips.length} clip definitions`);

      await ensureDir(options.output);
      const clipper = new AudioClipper({ outputDir: options.output });

      let success = 0;
      let failed = 0;

      for (let i = 0; i < clips.length; i++) {
        const clip = clips[i];
        const name = clip.name || clip.id || `clip_${i + 1}`;
        
        console.log(`\n[${i + 1}/${clips.length}] Extracting: ${name}`);

        try {
          const outputPath = path.join(options.output, `${name}.mp3`);
          await clipper.extractClip(audio, clip.start, clip.end, outputPath);
          
          logger.success(`Created: ${name}.mp3`);
          success++;
        } catch (error) {
          logger.error(`Failed: ${(error as Error).message}`);
          failed++;
        }
      }

      console.log('\n' + '─'.repeat(40));
      logger.info(`Extracted: ${success}/${clips.length} clips`);
      if (failed > 0) {
        logger.warn(`Failed: ${failed} clips`);
      }

    } catch (error) {
      spinner.fail('Batch extraction failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

function parseTime(time: string): number {
  // Handle HH:MM:SS or MM:SS format
  if (time.includes(':')) {
    const parts = time.split(':').map(Number);
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
  }
  
  // Handle plain seconds
  return parseFloat(time) || 0;
}

program.parse();
