#!/usr/bin/env node
/**
 * Process CLI - Quick command for full pipeline
 * 
 * Simple wrapper around full-pipeline for common use cases.
 * 
 * Usage:
 *   npx tsx src/cli/process.ts "https://youtube.com/watch?v=xxx"
 */

import { pipelineOrchestrator } from '../pipeline/index.js';
import chalk from 'chalk';

async function main() {
  const input = process.argv[2];

  if (!input) {
    console.error(chalk.red('❌ Please provide a YouTube URL or local video path'));
    console.log(chalk.gray('\nUsage:'));
    console.log('  npx tsx src/cli/process.ts <video-url-or-path>');
    console.log('\nExamples:');
    console.log('  npx tsx src/cli/process.ts "https://youtube.com/watch?v=dQw4w9WgXcQ"');
    console.log('  npx tsx src/cli/process.ts ./my-podcast.mp4');
    process.exit(1);
  }

  console.log(chalk.cyan(`\n🚀 Processing: ${input}\n`));

  try {
    const result = await pipelineOrchestrator.run(input, {
      maxClips: 10,
      platforms: ['youtube_shorts', 'tiktok', 'instagram_reels'],
      generateCaptions: true,
    });

    console.log(chalk.green('\n🎉 Done! Check the output folder for your shorts.\n'));
  } catch (error) {
    console.error(chalk.red('\n❌ Failed:'), error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main();
