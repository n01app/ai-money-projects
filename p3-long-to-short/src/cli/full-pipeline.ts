#!/usr/bin/env node
/**
 * Full Pipeline CLI
 * 
 * Processes a video through the complete pipeline:
 * Ingest → Transcribe → Analyze → Clip → Caption → Export
 * 
 * Usage:
 *   npx tsx src/cli/full-pipeline.ts <video-url-or-path> [options]
 * 
 * Examples:
 *   npx tsx src/cli/full-pipeline.ts https://youtube.com/watch?v=xxx
 *   npx tsx src/cli/full-pipeline.ts ./my-video.mp4 --max-clips 5
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { pipelineOrchestrator } from '../pipeline/index.js';
import type { Platform, ProcessingOptions } from '../types/index.js';

const program = new Command();

program
  .name('long-to-short')
  .description('Transform long videos into viral short-form content')
  .version('1.0.0')
  .argument('<input>', 'YouTube URL or local video path')
  .option('-c, --max-clips <number>', 'Maximum number of clips to generate', '10')
  .option('--min-duration <seconds>', 'Minimum clip duration', '15')
  .option('--max-duration <seconds>', 'Maximum clip duration', '60')
  .option('-p, --platforms <platforms>', 'Platforms to export to (comma-separated)', 'youtube_shorts,tiktok,instagram_reels')
  .option('-l, --language <lang>', 'Video language for transcription', 'en')
  .option('--no-captions', 'Skip caption generation')
  .option('--caption-format <format>', 'Caption format (srt or ass)', 'ass')
  .action(async (input: string, opts) => {
    console.log(chalk.cyan('\n🎬 Long-to-Short Video Converter'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Initializing pipeline...').start();

    try {
      const platforms = opts.platforms.split(',').map((p: string) => p.trim()) as Platform[];

      const options: Partial<ProcessingOptions> = {
        maxClips: parseInt(opts.maxClips),
        minClipDuration: parseInt(opts.minDuration),
        maxClipDuration: parseInt(opts.maxDuration),
        platforms,
        language: opts.language,
        generateCaptions: opts.captions !== false,
        captionFormat: opts.captionFormat as 'srt' | 'ass',
      };

      spinner.text = 'Starting pipeline...';
      spinner.stop();

      const result = await pipelineOrchestrator.run(input, options);

      console.log(chalk.green('\n✅ Pipeline completed successfully!'));
      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('Pipeline ID:')} ${result.id}`);
      console.log(`  ${chalk.bold('Video:')} ${result.ingestedVideo?.title}`);
      console.log(`  ${chalk.bold('Clips created:')} ${result.clips?.length || 0}`);
      console.log(`  ${chalk.bold('Exports:')} ${result.exports?.length || 0}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      if (result.exports && result.exports.length > 0) {
        console.log(chalk.cyan('📁 Exported files:'));
        for (const exp of result.exports) {
          console.log(`  ${chalk.gray('→')} [${exp.platform}] ${exp.outputPath}`);
        }
      }

    } catch (error) {
      spinner.fail('Pipeline failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
