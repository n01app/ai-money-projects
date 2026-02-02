#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Video Processing CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import path from 'path';
import { VideoAssembler } from '../processor/video-assembler.js';
import { CaptionRenderer } from '../processor/caption-renderer.js';
import { logger, readJson, ensureDir, formatDuration } from '../utils/index.js';
import type { ProcessedClip, TranscriptSegment } from '../types/index.js';

const program = new Command();

program
  .name('process')
  .description('🎬 Process clips into videos with captions')
  .argument('<input>', 'Audio clip or clips directory')
  .option('-o, --output <dir>', 'Output directory', './output/videos')
  .option('-c, --captions <path>', 'Captions file (SRT/VTT/JSON)')
  .option('-w, --width <pixels>', 'Video width', '1080')
  .option('-h, --height <pixels>', 'Video height', '1920')
  .option('--fps <rate>', 'Frames per second', '30')
  .option('--quality <level>', 'Quality: low, medium, high', 'medium')
  .option('--background <color>', 'Background color', '#000000')
  .option('--font-size <size>', 'Caption font size', '48')
  .option('--caption-position <pos>', 'Caption position: top, center, bottom', 'bottom')
  .action(async (input, options) => {
    const spinner = ora('Initializing video assembler...').start();

    try {
      await ensureDir(options.output);

      const assembler = new VideoAssembler({
        outputDir: options.output,
        videoConfig: {
          width: parseInt(options.width),
          height: parseInt(options.height),
          fps: parseInt(options.fps),
          backgroundType: 'solid',
          backgroundColor: options.background,
          captionStyle: {
            fontFamily: 'Arial',
            fontSize: parseInt(options.fontSize),
            fontColor: 'white',
            backgroundColor: 'black@0.7',
            position: options.captionPosition,
            animation: 'none',
          },
        },
      });

      // Check capabilities
      const caps = await assembler.checkCapabilities();
      if (!caps.available) {
        spinner.fail('FFmpeg not available');
        process.exit(1);
      }

      spinner.succeed('Video assembler ready');

      // Check if input is a single file or directory
      const { stat } = await import('fs/promises');
      const stats = await stat(input);

      if (stats.isFile()) {
        // Single clip processing
        await processSingleClip(input, options, assembler);
      } else {
        // Directory processing
        await processDirectory(input, options, assembler);
      }

    } catch (error) {
      spinner.fail('Processing failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program
  .command('captions')
  .description('Generate caption files from transcript')
  .argument('<transcript>', 'Transcript JSON file')
  .option('-f, --format <type>', 'Format: srt, vtt, ass, json', 'srt')
  .option('-o, --output <path>', 'Output file path')
  .option('--style <preset>', 'Style preset: default, karaoke, animated', 'default')
  .action(async (transcriptPath, options) => {
    const spinner = ora('Loading transcript...').start();

    try {
      const transcript = await readJson<{ segments: TranscriptSegment[] }>(transcriptPath);
      spinner.succeed(`Loaded ${transcript.segments.length} segments`);

      const renderer = new CaptionRenderer();
      const outputPath = options.output || transcriptPath.replace('.json', `.${options.format}`);

      if (options.style === 'karaoke' && options.format === 'ass') {
        const content = renderer.renderKaraokeASS(transcript.segments);
        const { writeFile } = await import('fs/promises');
        await writeFile(outputPath, content, 'utf-8');
      } else {
        await renderer.render(
          transcript.segments,
          options.format,
          outputPath
        );
      }

      logger.success(`Captions saved to: ${outputPath}`);

    } catch (error) {
      spinner.fail('Caption generation failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

async function processSingleClip(
  audioPath: string,
  options: any,
  assembler: VideoAssembler
): Promise<void> {
  const spinner = ora('Processing video...').start();

  try {
    // Load captions if provided
    let segments: TranscriptSegment[] = [];
    
    if (options.captions) {
      const captionData = await readJson<any>(options.captions);
      segments = captionData.segments || captionData;
    }

    // Create a mock ProcessedClip
    const clip: ProcessedClip = {
      id: path.basename(audioPath, path.extname(audioPath)),
      audioPath,
      candidate: {
        id: 'manual',
        episodeId: 'manual',
        startTime: 0,
        endTime: 0,
        duration: 0,
        segments,
        text: segments.map(s => s.text).join(' '),
      },
      metadata: {
        title: path.basename(audioPath),
        description: '',
        caption: '',
        hashtags: [],
        viralScore: 0,
        duration: 0,
        createdAt: new Date(),
      },
    };

    const videoPath = await assembler.assembleVideo(clip, {
      quality: options.quality,
    });

    spinner.succeed('Video created');
    logger.success(`Output: ${videoPath}`);

  } catch (error) {
    spinner.fail('Video processing failed');
    throw error;
  }
}

async function processDirectory(
  dirPath: string,
  options: any,
  assembler: VideoAssembler
): Promise<void> {
  const { readdir } = await import('fs/promises');
  const files = await readdir(dirPath);
  
  const audioFiles = files.filter(f => 
    ['.mp3', '.wav', '.m4a'].includes(path.extname(f).toLowerCase())
  );

  if (audioFiles.length === 0) {
    logger.warn('No audio files found in directory');
    return;
  }

  logger.info(`Found ${audioFiles.length} audio file(s)\n`);

  let success = 0;
  let failed = 0;

  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i];
    console.log(`[${i + 1}/${audioFiles.length}] Processing: ${file}`);

    try {
      const audioPath = path.join(dirPath, file);
      
      // Look for matching caption file
      const baseName = path.basename(file, path.extname(file));
      const captionPath = path.join(dirPath, `${baseName}.json`);
      
      let segments: TranscriptSegment[] = [];
      try {
        const captionData = await readJson<any>(captionPath);
        segments = captionData.segments || captionData;
      } catch {
        // No captions found, continue without
      }

      const clip: ProcessedClip = {
        id: baseName,
        audioPath,
        candidate: {
          id: baseName,
          episodeId: baseName,
          startTime: 0,
          endTime: 0,
          duration: 0,
          segments,
          text: segments.map(s => s.text).join(' '),
        },
        metadata: {
          title: baseName,
          description: '',
          caption: '',
          hashtags: [],
          viralScore: 0,
          duration: 0,
          createdAt: new Date(),
        },
      };

      await assembler.assembleVideo(clip, { quality: options.quality });
      success++;
      logger.success(`Created: ${baseName}.mp4`);

    } catch (error) {
      failed++;
      logger.error(`Failed: ${(error as Error).message}`);
    }
  }

  console.log('\n' + '─'.repeat(40));
  logger.info(`Processed: ${success}/${audioFiles.length}`);
  if (failed > 0) {
    logger.warn(`Failed: ${failed}`);
  }
}

program.parse();
