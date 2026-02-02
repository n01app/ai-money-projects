#!/usr/bin/env node
/**
 * Transcription CLI
 * 
 * Transcribe a video using OpenAI Whisper.
 * 
 * Usage:
 *   npx tsx src/cli/transcribe.ts <video-id> [--language en]
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { whisperTranscriber } from '../transcriber/index.js';
import { readJson, writeJson, fileExists } from '../utils/fs.js';
import { getTempPath } from '../config/index.js';
import type { IngestedVideo } from '../types/index.js';

const program = new Command();

program
  .name('transcribe')
  .description('Transcribe a video using OpenAI Whisper')
  .argument('<video-id>', 'Video ID from ingestion')
  .option('-l, --language <lang>', 'Language code', 'en')
  .option('--output-text', 'Also output plain text transcript')
  .action(async (videoId: string, opts) => {
    console.log(chalk.cyan('\n🎙️ Video Transcription'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Loading video metadata...').start();

    try {
      // Load ingested video metadata
      const metadataPath = getTempPath(videoId, 'ingestion-result.json');
      
      if (!(await fileExists(metadataPath))) {
        throw new Error(`Video metadata not found. Run ingest first for video ID: ${videoId}`);
      }

      const video = await readJson<IngestedVideo>(metadataPath);
      spinner.text = `Transcribing: ${video.title}...`;

      const transcription = await whisperTranscriber.transcribe(video, opts.language);

      spinner.succeed('Transcription complete');

      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('Language:')} ${transcription.language}`);
      console.log(`  ${chalk.bold('Segments:')} ${transcription.segments.length}`);
      console.log(`  ${chalk.bold('Duration:')} ${Math.floor(transcription.duration / 60)}:${(transcription.duration % 60).toString().padStart(2, '0')}`);
      console.log(`  ${chalk.bold('Characters:')} ${transcription.fullText.length}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      // Preview
      console.log(chalk.cyan('📝 Preview (first 500 chars):'));
      console.log(chalk.gray(transcription.fullText.substring(0, 500) + '...\n'));

      // Output plain text if requested
      if (opts.outputText) {
        const { writeFile } = await import('fs/promises');
        const textPath = getTempPath(videoId, 'transcript.txt');
        await writeFile(textPath, whisperTranscriber.formatAsText(transcription));
        console.log(chalk.gray(`Plain text saved to: ${textPath}`));
      }

    } catch (error) {
      spinner.fail('Transcription failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
