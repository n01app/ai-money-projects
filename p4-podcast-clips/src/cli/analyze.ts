#!/usr/bin/env node
// ============================================
// P4: Podcast Clip Factory - Analyze CLI
// ============================================

import { Command } from 'commander';
import ora from 'ora';
import path from 'path';
import { ClipCandidateFinder } from '../analyzer/clip-candidate-finder.js';
import { TranscriptProcessor } from '../transcriber/transcript-processor.js';
import { logger, readJson, writeJson, ensureDir, formatDuration } from '../utils/index.js';
import type { Transcript, ClipCandidate } from '../types/index.js';

const program = new Command();

program
  .name('analyze')
  .description('🔍 Analyze transcripts for viral moments')
  .argument('<transcript>', 'Path to transcript JSON file')
  .option('-o, --output <dir>', 'Output directory', './output/analysis')
  .option('--min-duration <seconds>', 'Minimum clip duration', '30')
  .option('--max-duration <seconds>', 'Maximum clip duration', '90')
  .option('--threshold <score>', 'Viral score threshold (0-10)', '7')
  .option('--max-clips <count>', 'Maximum clips to find', '10')
  .option('--quick', 'Use quick scoring only (no GPT)', false)
  .action(async (transcriptPath, options) => {
    const spinner = ora('Loading transcript...').start();

    try {
      // Load transcript
      const transcript = await readJson<Transcript>(transcriptPath);
      spinner.succeed(`Loaded transcript: ${transcript.segments.length} segments`);

      // Get transcript statistics
      const processor = new TranscriptProcessor();
      const stats = processor.getStatistics(transcript);
      
      console.log('\n📊 Transcript Statistics');
      console.log(`   Duration: ${formatDuration(stats.totalDuration)}`);
      console.log(`   Words: ${stats.totalWords}`);
      console.log(`   WPM: ${stats.averageWordsPerMinute.toFixed(0)}`);
      console.log(`   Segments: ${stats.segmentCount}`);

      // Find candidates
      console.log('\n🔍 Finding viral moments...\n');

      const finder = new ClipCandidateFinder({
        minDuration: parseInt(options.minDuration),
        maxDuration: parseInt(options.maxDuration),
        viralThreshold: parseFloat(options.threshold),
        maxCandidates: parseInt(options.maxClips),
        usePreFilter: true,
      });

      let candidates: ClipCandidate[];

      if (options.quick) {
        // Quick scoring only
        const windows = processor.createSlidingWindows(transcript, {
          minDuration: parseInt(options.minDuration),
          maxDuration: parseInt(options.maxDuration),
        });

        candidates = windows.map((w, i) => ({
          id: `quick_${i}`,
          episodeId: transcript.episodeId,
          startTime: w.startTime,
          endTime: w.endTime,
          duration: w.duration,
          segments: w.segments,
          text: w.text,
        }));

        // Sort by quick score
        candidates.sort((a, b) => finder.quickScore(b) - finder.quickScore(a));
        candidates = candidates.slice(0, parseInt(options.maxClips));

        console.log(`Found ${candidates.length} candidates (quick scoring)`);
      } else {
        // Full GPT analysis
        candidates = await finder.findCandidates(transcript, {
          minDuration: parseInt(options.minDuration),
          maxDuration: parseInt(options.maxDuration),
          viralThreshold: parseFloat(options.threshold),
          maxCandidates: parseInt(options.maxClips),
        });
      }

      // Display results
      console.log('\n📋 Top Viral Moments:\n');

      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const score = c.viralScore?.overall || finder.quickScore(c);
        
        console.log(`${i + 1}. Score: ${score.toFixed(1)}/10 | ${formatDuration(c.duration)}`);
        console.log(`   Time: ${formatDuration(c.startTime)} - ${formatDuration(c.endTime)}`);
        console.log(`   Preview: "${c.text.slice(0, 100)}..."`);
        
        if (c.viralScore?.reasoning) {
          console.log(`   Reason: ${c.viralScore.reasoning.slice(0, 80)}...`);
        }
        console.log();
      }

      // Save results
      await ensureDir(options.output);
      const outputPath = path.join(options.output, `${transcript.episodeId}_analysis.json`);
      await writeJson(outputPath, {
        episodeId: transcript.episodeId,
        analyzedAt: new Date().toISOString(),
        statistics: stats,
        candidates: candidates.map(c => ({
          id: c.id,
          startTime: c.startTime,
          endTime: c.endTime,
          duration: c.duration,
          text: c.text,
          viralScore: c.viralScore,
        })),
      });

      logger.success(`Analysis saved to: ${outputPath}`);

    } catch (error) {
      spinner.fail('Analysis failed');
      logger.error((error as Error).message);
      process.exit(1);
    }
  });

program.parse();
