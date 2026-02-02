#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Full Pipeline CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import { PodcastClipPipeline } from '../pipeline/podcast-clip-pipeline.js';
import { logger } from '../utils/index.js';

const program = new Command();

program
  .name('podcast-clips')
  .description('🎙️ Podcast Clip Factory - Extract viral moments from podcasts')
  .version('1.0.0');

program
  .command('process')
  .description('Process a podcast source (RSS feed, YouTube URL, or local file)')
  .argument('<source>', 'Podcast source (RSS URL, YouTube URL, or file path)')
  .option('-o, --output <dir>', 'Output directory', './output')
  .option('--min-duration <seconds>', 'Minimum clip duration', '30')
  .option('--max-duration <seconds>', 'Maximum clip duration', '90')
  .option('--threshold <score>', 'Viral score threshold (0-10)', '7')
  .option('--max-clips <count>', 'Maximum clips per episode', '10')
  .option('--language <code>', 'Transcription language (e.g., en, es, fr)')
  .option('--skip-video', 'Skip video assembly', false)
  .option('--skip-transcription', 'Use cached transcription if available', false)
  .action(async (source, options) => {
    const spinner = ora('Initializing pipeline...').start();

    try {
      const pipeline = new PodcastClipPipeline({
        outputDir: options.output,
        minClipDuration: parseInt(options.minDuration),
        maxClipDuration: parseInt(options.maxDuration),
        viralScoreThreshold: parseFloat(options.threshold),
        maxClipsPerEpisode: parseInt(options.maxClips),
      });

      // Check status first
      spinner.text = 'Checking dependencies...';
      const status = await pipeline.checkStatus();

      if (!status.ready) {
        spinner.fail('Pipeline not ready');
        for (const error of status.errors) {
          logger.error(`  - ${error}`);
        }
        process.exit(1);
      }

      spinner.succeed('Dependencies OK');
      console.log();

      // Run pipeline
      const results = await pipeline.run(source, {
        skipVideoAssembly: options.skipVideo,
        skipTranscription: options.skipTranscription,
        transcriptionLanguage: options.language,
      });

      // Save results
      await pipeline.saveResults(results);

      console.log('\n✅ Pipeline complete!');
    } catch (error) {
      spinner.fail('Pipeline failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program
  .command('check')
  .description('Check if all dependencies are available')
  .action(async () => {
    const spinner = ora('Checking dependencies...').start();

    try {
      const pipeline = new PodcastClipPipeline();
      const status = await pipeline.checkStatus();

      spinner.stop();

      console.log('\n📋 Dependency Status\n');
      console.log(`  OpenAI API Key: ${status.openai ? '✅' : '❌'}`);
      console.log(`  FFmpeg:         ${status.ffmpeg ? '✅' : '❌'}`);
      console.log(`  yt-dlp:         ${status.ytDlp ? '✅' : '⚠️ (optional)'}`);

      if (status.ready) {
        console.log('\n✅ Pipeline is ready to use!');
      } else {
        console.log('\n❌ Pipeline is not ready. Fix the following:');
        for (const error of status.errors) {
          console.log(`   - ${error}`);
        }
        process.exit(1);
      }
    } catch (error) {
      spinner.fail('Check failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program
  .command('info')
  .description('Get information about a podcast source')
  .argument('<source>', 'Podcast source URL or file path')
  .action(async (source) => {
    const spinner = ora('Fetching info...').start();

    try {
      const { PodcastIngester } = await import('../ingestion/podcast-ingester.js');
      const ingester = new PodcastIngester();

      const info = await ingester.getInfo(source);
      spinner.stop();

      console.log('\n📋 Source Information\n');
      console.log(`  Type: ${info.type}`);
      console.log(`  Episodes: ${info.episodes.length}\n`);

      for (const ep of info.episodes.slice(0, 5)) {
        console.log(`  📼 ${ep.title}`);
        if (ep.duration) {
          const mins = Math.floor(ep.duration / 60);
          console.log(`     Duration: ${mins} minutes`);
        }
      }

      if (info.episodes.length > 5) {
        console.log(`\n  ... and ${info.episodes.length - 5} more episodes`);
      }
    } catch (error) {
      spinner.fail('Failed to get info');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program
  .command('batch')
  .description('Process multiple podcast sources')
  .argument('<sources...>', 'Multiple podcast sources')
  .option('-o, --output <dir>', 'Output directory', './output')
  .option('--threshold <score>', 'Viral score threshold', '7')
  .action(async (sources, options) => {
    console.log(`\n🎙️ Batch Processing ${sources.length} source(s)\n`);

    try {
      const pipeline = new PodcastClipPipeline({
        outputDir: options.output,
        viralScoreThreshold: parseFloat(options.threshold),
      });

      const results = await pipeline.batchProcess(sources);
      await pipeline.saveResults(results);

      console.log('\n✅ Batch processing complete!');
    } catch (error) {
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

// Parse arguments
program.parse();

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}
