#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Transcribe CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import path from 'path';
import { WhisperTranscriber } from '../transcriber/whisper-transcriber.js';
import { logger, writeJson, readJson, fileExists, ensureDir } from '../utils/index.js';
import type { PodcastEpisode, Transcript } from '../types/index.js';

const program = new Command();

program
  .name('transcribe')
  .description('🎤 Transcribe audio files using OpenAI Whisper')
  .argument('<input>', 'Audio file or episodes.json path')
  .option('-o, --output <dir>', 'Output directory for transcripts', './output/transcripts')
  .option('-l, --language <code>', 'Language code (e.g., en, es, fr)')
  .option('-f, --format <type>', 'Export format: json, srt, vtt', 'json')
  .option('--export-all', 'Export to all formats')
  .action(async (input, options) => {
    const spinner = ora('Initializing Whisper...').start();

    try {
      await ensureDir(options.output);
      const transcriber = new WhisperTranscriber({
        transcriptsDir: options.output,
      });

      let audioFiles: Array<{ path: string; id: string; title: string }> = [];

      // Check if input is episodes.json or direct audio file
      if (input.endsWith('.json')) {
        spinner.text = 'Loading episodes...';
        const episodes = await readJson<PodcastEpisode[]>(input);
        
        audioFiles = episodes
          .filter(ep => ep.localPath)
          .map(ep => ({
            path: ep.localPath!,
            id: ep.id,
            title: ep.title,
          }));
      } else {
        // Single file
        audioFiles = [{
          path: input,
          id: `file_${Date.now()}`,
          title: path.basename(input, path.extname(input)),
        }];
      }

      if (audioFiles.length === 0) {
        spinner.fail('No audio files to transcribe');
        process.exit(1);
      }

      spinner.succeed(`Found ${audioFiles.length} file(s) to transcribe`);

      // Transcribe each file
      const transcripts: Transcript[] = [];

      for (let i = 0; i < audioFiles.length; i++) {
        const file = audioFiles[i];
        console.log(`\n[${i + 1}/${audioFiles.length}] Transcribing: ${file.title}`);

        const spinner2 = ora('Processing...').start();

        try {
          const transcript = await transcriber.transcribe(file.path, file.id, {
            language: options.language,
          });

          transcripts.push(transcript);
          spinner2.succeed(`Transcribed: ${transcript.segments.length} segments`);

          // Export to requested formats
          if (options.exportAll || options.format !== 'json') {
            await exportTranscript(transcriber, transcript, options);
          }
        } catch (error) {
          spinner2.fail(`Failed: ${(error as Error).message}`);
        }
      }

      // Summary
      console.log('\n' + '─'.repeat(40));
      logger.success(`Transcribed ${transcripts.length}/${audioFiles.length} file(s)`);
      logger.info(`Output directory: ${options.output}`);

    } catch (error) {
      spinner.fail('Transcription failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

async function exportTranscript(
  transcriber: WhisperTranscriber,
  transcript: Transcript,
  options: { output: string; format: string; exportAll?: boolean }
): Promise<void> {
  const { writeFile } = await import('fs/promises');
  const basePath = path.join(options.output, transcript.episodeId);

  const formats = options.exportAll 
    ? ['srt', 'vtt']
    : [options.format];

  for (const format of formats) {
    let content: string;
    let ext: string;

    switch (format) {
      case 'srt':
        content = transcriber.exportToSRT(transcript);
        ext = '.srt';
        break;
      case 'vtt':
        content = transcriber.exportToVTT(transcript);
        ext = '.vtt';
        break;
      default:
        continue;
    }

    await writeFile(`${basePath}${ext}`, content, 'utf-8');
    logger.debug(`Exported: ${transcript.episodeId}${ext}`);
  }
}

program.parse();
