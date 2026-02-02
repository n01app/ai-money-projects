/**
 * Video Renderer - TypeScript wrapper for Python video assembler
 */

import { spawn } from 'child_process';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config, getVideoConfig } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { ensureDir, saveJson, fileExists, getFileSize } from '../utils/file-utils.js';
import type { 
  NarrationScript, 
  AudioFile, 
  SubtitleEntry, 
  VideoConfig,
  GeneratedVideo 
} from '../types/index.js';

const PYTHON_SCRIPT = path.join(config.paths.python, 'video_assembler.py');

interface PythonResult {
  success: boolean;
  output_path: string;
  story_id: string;
  error?: string;
}

/**
 * Run Python video assembler script
 */
async function runPythonAssembler(args: string[]): Promise<PythonResult> {
  return new Promise((resolve, reject) => {
    const python = spawn('python3', [PYTHON_SCRIPT, ...args], {
      cwd: config.paths.root,
    });

    let stdout = '';
    let stderr = '';

    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    python.stderr.on('data', (data) => {
      stderr += data.toString();
      // Log progress from MoviePy
      if (!data.toString().includes('error')) {
        logger.debug(data.toString().trim());
      }
    });

    python.on('close', (code) => {
      if (code !== 0) {
        logger.error(`Python script error: ${stderr}`);
        reject(new Error(`Python script exited with code ${code}: ${stderr}`));
        return;
      }

      // Parse JSON result from stdout
      try {
        const lines = stdout.trim().split('\n');
        const lastLine = lines[lines.length - 1];
        const result = JSON.parse(lastLine) as PythonResult;
        resolve(result);
      } catch (error) {
        reject(new Error(`Failed to parse Python output: ${stdout}`));
      }
    });

    python.on('error', (error) => {
      reject(new Error(`Failed to spawn Python: ${error.message}`));
    });
  });
}

/**
 * Render video from audio and subtitles
 */
export async function renderVideo(
  storyId: string,
  audioFile: AudioFile,
  subtitleEntries: SubtitleEntry[],
  options: {
    format?: 'shorts' | 'standard';
    backgroundPath?: string;
    musicPath?: string;
  } = {}
): Promise<GeneratedVideo> {
  const format = options.format || 'shorts';
  const videoConfig = getVideoConfig(format);
  
  logger.info(`Rendering ${format} video for story: ${storyId}`);

  // Ensure output directories exist
  const videoOutputDir = path.join(config.paths.output, 'video');
  const tempDir = config.paths.temp;
  await ensureDir(videoOutputDir);
  await ensureDir(tempDir);

  // Create config file for Python script
  const pythonConfig = {
    width: videoConfig.width,
    height: videoConfig.height,
    fps: videoConfig.fps,
    voiceVolume: videoConfig.voiceVolume,
    musicVolume: videoConfig.musicVolume,
    subtitleStyle: videoConfig.subtitleStyle,
    output_dir: videoOutputDir,
  };

  const configPath = path.join(tempDir, `${storyId}_config.json`);
  await saveJson(configPath, pythonConfig);

  // Create subtitles file
  const subtitlesPath = path.join(tempDir, `${storyId}_subtitles.json`);
  await saveJson(subtitlesPath, { entries: subtitleEntries });

  // Build arguments
  const args = [
    '--config', configPath,
    '--story-id', storyId,
    '--audio', audioFile.filePath,
    '--subtitles', subtitlesPath,
  ];

  if (options.backgroundPath && await fileExists(options.backgroundPath)) {
    args.push('--background', options.backgroundPath);
  }

  if (options.musicPath && await fileExists(options.musicPath)) {
    args.push('--music', options.musicPath);
  }

  // Run Python assembler
  const result = await runPythonAssembler(args);

  if (!result.success) {
    throw new Error(`Video rendering failed: ${result.error}`);
  }

  // Get file info
  const fileSize = await getFileSize(result.output_path);

  const video: GeneratedVideo = {
    id: uuidv4(),
    storyId,
    audioId: audioFile.id,
    filePath: result.output_path,
    duration: audioFile.duration,
    fileSize,
    resolution: `${videoConfig.width}x${videoConfig.height}`,
    format: format,
    createdAt: new Date(),
  };

  logger.info(`Video rendered: ${video.id} (${(fileSize / 1024 / 1024).toFixed(2)} MB)`);
  return video;
}

/**
 * Render both shorts and standard format
 */
export async function renderAllFormats(
  storyId: string,
  audioFile: AudioFile,
  subtitleEntries: SubtitleEntry[],
  options: {
    backgroundPath?: string;
    musicPath?: string;
  } = {}
): Promise<GeneratedVideo[]> {
  const videos: GeneratedVideo[] = [];

  for (const format of config.pipeline.outputFormats) {
    try {
      const video = await renderVideo(storyId, audioFile, subtitleEntries, {
        format: format as 'shorts' | 'standard',
        ...options,
      });
      videos.push(video);
    } catch (error) {
      logger.error(`Failed to render ${format} format:`, error);
    }
  }

  return videos;
}

/**
 * Get random background video from assets
 */
export async function getRandomBackground(): Promise<string | undefined> {
  const { listFiles } = await import('../utils/file-utils.js');
  
  const backgrounds = await listFiles(config.paths.backgrounds);
  const videos = backgrounds.filter(f => 
    f.endsWith('.mp4') || f.endsWith('.mov') || f.endsWith('.webm')
  );

  if (videos.length === 0) {
    logger.warn('No background videos found in assets/backgrounds');
    return undefined;
  }

  const randomIndex = Math.floor(Math.random() * videos.length);
  return path.join(config.paths.backgrounds, videos[randomIndex]);
}

/**
 * Get random background music from assets
 */
export async function getRandomMusic(): Promise<string | undefined> {
  const { listFiles } = await import('../utils/file-utils.js');
  
  const musicFiles = await listFiles(config.paths.music);
  const audio = musicFiles.filter(f => 
    f.endsWith('.mp3') || f.endsWith('.wav') || f.endsWith('.m4a')
  );

  if (audio.length === 0) {
    logger.warn('No background music found in assets/music');
    return undefined;
  }

  const randomIndex = Math.floor(Math.random() * audio.length);
  return path.join(config.paths.music, audio[randomIndex]);
}
