#!/usr/bin/env node
/**
 * Video Ingestion CLI
 * 
 * Download a YouTube video or process a local file.
 * 
 * Usage:
 *   npx tsx src/cli/ingest.ts <video-url-or-path>
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { videoIngestionService } from '../ingestion/index.js';
import { writeJson } from '../utils/fs.js';
import { getTempPath } from '../config/index.js';

const program = new Command();

program
  .name('ingest')
  .description('Download or process a video for the pipeline')
  .argument('<input>', 'YouTube URL or local video path')
  .action(async (input: string) => {
    console.log(chalk.cyan('\n📥 Video Ingestion'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Detecting source type...').start();

    try {
      const source = videoIngestionService.detectSourceType(input);
      spinner.text = `Ingesting ${source.type} video...`;

      const video = await videoIngestionService.ingest(source);

      spinner.succeed('Video ingested successfully');

      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('ID:')} ${video.id}`);
      console.log(`  ${chalk.bold('Title:')} ${video.title}`);
      console.log(`  ${chalk.bold('Duration:')} ${Math.floor(video.duration / 60)}:${(video.duration % 60).toString().padStart(2, '0')}`);
      console.log(`  ${chalk.bold('Video path:')} ${video.localPath}`);
      console.log(`  ${chalk.bold('Audio path:')} ${video.audioPath}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      // Save metadata
      const metadataPath = getTempPath(video.id, 'ingestion-result.json');
      await writeJson(metadataPath, video);
      console.log(chalk.gray(`Metadata saved to: ${metadataPath}`));

    } catch (error) {
      spinner.fail('Ingestion failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
