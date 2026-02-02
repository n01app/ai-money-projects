#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Ingest CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import { PodcastIngester } from '../ingestion/podcast-ingester.js';
import { logger, writeJson, ensureDir } from '../utils/index.js';
import path from 'path';

const program = new Command();

program
  .name('ingest')
  .description('📥 Ingest podcasts from various sources')
  .argument('<source>', 'Source: RSS URL, YouTube URL, or file/directory path')
  .option('-o, --output <dir>', 'Output directory', './output/downloads')
  .option('-l, --limit <count>', 'Maximum episodes to download', '5')
  .option('--no-download', 'Skip downloading, only fetch metadata')
  .option('--info', 'Only show source information')
  .action(async (source, options) => {
    const spinner = ora('Initializing...').start();

    try {
      const ingester = new PodcastIngester(options.output);

      // Just show info
      if (options.info) {
        spinner.text = 'Fetching source info...';
        const info = await ingester.getInfo(source);
        spinner.stop();

        console.log('\n📋 Source Information\n');
        console.log(`Type: ${info.type}`);
        console.log(`Episodes found: ${info.episodes.length}\n`);

        for (const ep of info.episodes.slice(0, 10)) {
          console.log(`📼 ${ep.title}`);
          if (ep.duration) {
            const mins = Math.floor(ep.duration / 60);
            console.log(`   Duration: ${mins} min`);
          }
          if (ep.publishDate) {
            console.log(`   Published: ${ep.publishDate}`);
          }
          console.log();
        }

        return;
      }

      // Ingest episodes
      spinner.text = `Ingesting from ${source}...`;
      const episodes = await ingester.ingest(source, {
        limit: parseInt(options.limit),
        download: options.download !== false,
      });

      spinner.succeed(`Ingested ${episodes.length} episode(s)`);

      // Save episode metadata
      if (episodes.length > 0) {
        await ensureDir(options.output);
        const metadataPath = path.join(options.output, 'episodes.json');
        await writeJson(metadataPath, episodes);
        logger.success(`Metadata saved to: ${metadataPath}`);
      }

      // Display results
      console.log('\n📋 Ingested Episodes:\n');
      for (const ep of episodes) {
        console.log(`📼 ${ep.title}`);
        console.log(`   ID: ${ep.id}`);
        if (ep.localPath) {
          console.log(`   File: ${path.basename(ep.localPath)}`);
        }
        console.log();
      }
    } catch (error) {
      spinner.fail('Ingestion failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program.parse();
