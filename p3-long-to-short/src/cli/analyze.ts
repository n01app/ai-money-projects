#!/usr/bin/env node
/**
 * Analysis CLI
 * 
 * Analyze a transcript to find viral clip moments using GPT-4.
 * 
 * Usage:
 *   npx tsx src/cli/analyze.ts <video-id> [options]
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { clipFinder } from '../analyzer/index.js';
import { readJson, writeJson, fileExists, formatDuration } from '../utils/fs.js';
import { getTempPath } from '../config/index.js';
import type { Transcription, ProcessingOptions } from '../types/index.js';

const program = new Command();

program
  .name('analyze')
  .description('Analyze transcript for viral clip moments')
  .argument('<video-id>', 'Video ID from transcription')
  .option('-c, --max-clips <number>', 'Maximum clips to find', '10')
  .option('--min-duration <seconds>', 'Minimum clip duration', '15')
  .option('--max-duration <seconds>', 'Maximum clip duration', '60')
  .action(async (videoId: string, opts) => {
    console.log(chalk.cyan('\n🔍 AI Clip Analysis'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Loading transcription...').start();

    try {
      // Load transcription
      const transcriptionPath = getTempPath(videoId, 'transcription.json');
      
      if (!(await fileExists(transcriptionPath))) {
        throw new Error(`Transcription not found. Run transcribe first for video ID: ${videoId}`);
      }

      const transcription = await readJson<Transcription>(transcriptionPath);
      
      const options: ProcessingOptions = {
        maxClips: parseInt(opts.maxClips),
        minClipDuration: parseInt(opts.minDuration),
        maxClipDuration: parseInt(opts.maxDuration),
        platforms: ['youtube_shorts', 'tiktok'],
        generateCaptions: true,
        captionFormat: 'ass',
        language: 'en',
      };

      spinner.text = 'Analyzing with GPT-4...';

      const analysis = await clipFinder.findClips(transcription, options);

      spinner.succeed('Analysis complete');

      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('Clips found:')} ${analysis.totalClipsFound}`);
      console.log(`  ${chalk.bold('Processing time:')} ${analysis.processingTime}ms`);
      console.log(`  ${chalk.bold('Model:')} ${analysis.model}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      // List clips
      console.log(chalk.cyan('🎬 Top Clips:'));
      for (const clip of analysis.clips) {
        console.log(`\n  ${chalk.bold(clip.title)}`);
        console.log(`  ${chalk.gray('├')} Time: ${formatDuration(clip.startTime)} - ${formatDuration(clip.endTime)} (${clip.duration}s)`);
        console.log(`  ${chalk.gray('├')} Viral Score: ${chalk.yellow(clip.viralScore.toString())}/100`);
        console.log(`  ${chalk.gray('├')} Category: ${clip.category}`);
        console.log(`  ${chalk.gray('├')} Platforms: ${clip.suggestedPlatforms.join(', ')}`);
        console.log(`  ${chalk.gray('└')} Hook: "${clip.hook.substring(0, 60)}..."`);
      }

      console.log(chalk.gray('\n───────────────────────────────────────────────────\n'));

    } catch (error) {
      spinner.fail('Analysis failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
