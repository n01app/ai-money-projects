#!/usr/bin/env node
/**
 * Export CLI
 * 
 * Export clips to multiple platform formats.
 * 
 * Usage:
 *   npx tsx src/cli/export.ts <video-id> [options]
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { multiFormatExporter } from '../exporter/index.js';
import { captionGenerator } from '../captions/index.js';
import { readJson, writeJson, fileExists, formatBytes } from '../utils/fs.js';
import { getTempPath, getOutputPath } from '../config/index.js';
import type { 
  IngestedVideo, 
  AnalysisResult, 
  ClippedVideo, 
  Transcription,
  Platform 
} from '../types/index.js';

const program = new Command();

program
  .name('export')
  .description('Export clips to multiple platform formats')
  .argument('<video-id>', 'Video ID')
  .option('-p, --platforms <platforms>', 'Platforms (comma-separated)', 'youtube_shorts,tiktok,instagram_reels')
  .option('--burn-captions', 'Burn captions into video', true)
  .option('--no-burn-captions', 'Do not burn captions')
  .option('--caption-format <format>', 'Caption format (srt or ass)', 'ass')
  .action(async (videoId: string, opts) => {
    console.log(chalk.cyan('\n📤 Multi-Platform Export'));
    console.log(chalk.gray('═══════════════════════════════════════════════════\n'));

    const spinner = ora('Loading clips and metadata...').start();

    try {
      // Load required data
      const clipsPath = getOutputPath(videoId, 'clips-metadata.json');
      const analysisPath = getTempPath(videoId, 'analysis.json');
      const transcriptionPath = getTempPath(videoId, 'transcription.json');

      if (!(await fileExists(clipsPath))) {
        throw new Error(`Clips not found. Run clip first for video ID: ${videoId}`);
      }

      const clips = await readJson<ClippedVideo[]>(clipsPath);
      const analysis = await readJson<AnalysisResult>(analysisPath);
      const transcription = await readJson<Transcription>(transcriptionPath);

      const platforms = opts.platforms.split(',').map((p: string) => p.trim()) as Platform[];

      // Generate captions if burning
      let captions: any[] = [];
      if (opts.burnCaptions) {
        spinner.text = 'Generating captions...';
        captions = await captionGenerator.generateCaptionsForClips(
          clips,
          transcription,
          analysis.clips,
          opts.captionFormat
        );
      }

      spinner.text = `Exporting ${clips.length} clips to ${platforms.length} platforms...`;

      const exports = await multiFormatExporter.exportAllClips(
        clips,
        analysis.clips,
        captions,
        { platforms, burnCaptions: opts.burnCaptions }
      );

      spinner.succeed('Export complete');

      console.log(chalk.gray('───────────────────────────────────────────────────'));
      console.log(`  ${chalk.bold('Total exports:')} ${exports.length}`);
      console.log(`  ${chalk.bold('Platforms:')} ${platforms.join(', ')}`);
      console.log(chalk.gray('───────────────────────────────────────────────────\n'));

      // Group by platform
      const byPlatform = exports.reduce((acc, exp) => {
        if (!acc[exp.platform]) acc[exp.platform] = [];
        acc[exp.platform].push(exp);
        return acc;
      }, {} as Record<string, typeof exports>);

      for (const [platform, platformExports] of Object.entries(byPlatform)) {
        const config = multiFormatExporter.getPlatformConfig(platform as Platform);
        console.log(chalk.cyan(`\n${config.name} (${platformExports.length} videos):`));
        
        for (const exp of platformExports) {
          console.log(`  ${chalk.gray('→')} ${exp.metadata.title}`);
          console.log(`    ${chalk.gray('├')} Size: ${formatBytes(exp.fileSize)}`);
          console.log(`    ${chalk.gray('├')} Resolution: ${exp.width}x${exp.height}`);
          console.log(`    ${chalk.gray('└')} Path: ${exp.outputPath}`);
        }
      }

      // Save exports metadata
      const exportsPath = getOutputPath(videoId, 'exports-metadata.json');
      await writeJson(exportsPath, exports);
      console.log(chalk.gray(`\nMetadata saved to: ${exportsPath}`));

    } catch (error) {
      spinner.fail('Export failed');
      console.error(chalk.red('\n❌ Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
