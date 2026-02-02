#!/usr/bin/env node
/**
 * Clip CLI
 * 
 * Create video clips from analysis results.
 * 
 * Usage:
 *   npx tsx src/cli/clip.ts <video-id>
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { videoClipper } from '../clipper/index.js';
import { readJson, writeJson, fileExists, formatDuration, formatBytes, getFileSize } from '../utils/fs.js';
import { getTempPath, getOutputPath } from '../config/index.js';
import type { IngestedVideo, AnalysisResult } from '../types/index.js';

const program = new Command();

program
  .name('clip')
  .description('Create video clips from analysis results')
  .argument('<video-id>', 'Video ID')
  .option('--fade', 'Add fade in/out effects', true)
  .option('--no-fade', 'Disable fade effects')
  .action(async (videoId: string, opts) => {
    console.log(chalk.cyan('\n✂️ Video Clipping'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Loading video and analysis...').start();

    try {
      // Load ingested video
      const videoPath = getTempPath(videoId, 'ingestion-result.json');
      if (!(await fileExists(videoPath))) {
        throw new Error(`Video not found. Run ingest first for video ID: ${videoId}`);
      }
      const video = await readJson<IngestedVideo>(videoPath);

      // Load analysis
      const analysisPath = getTempPath(videoId, 'analysis.json');
      if (!(await fileExists(analysisPath))) {
        throw new Error(`Analysis not found. Run analyze first for video ID: ${videoId}`);
      }
      const analysis = await readJson<AnalysisResult>(analysisPath);

      spinner.text = `Creating ${analysis.clips.length} clips...`;

      const clips = await videoClipper.createClips(video, analysis, {
        fade: opts.fade,
      });

      spinner.succeed('Clips created');

      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('Clips created:')} ${clips.length}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      // List clips
      console.log(chalk.cyan('📁 Created clips:'));
      for (const clip of clips) {
        const size = await getFileSize(clip.outputPath);
        console.log(`  ${chalk.gray('→')} ${clip.title}`);
        console.log(`    ${chalk.gray('├')} Duration: ${formatDuration(clip.duration)}`);
        console.log(`    ${chalk.gray('├')} Size: ${formatBytes(size)}`);
        console.log(`    ${chalk.gray('└')} Path: ${clip.outputPath}`);
      }

      // Save clips metadata
      const clipsMetadataPath = getOutputPath(videoId, 'clips-metadata.json');
      await writeJson(clipsMetadataPath, clips);
      console.log(chalk.gray(`\nMetadata saved to: ${clipsMetadataPath}`));

    } catch (error) {
      spinner.fail('Clipping failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
