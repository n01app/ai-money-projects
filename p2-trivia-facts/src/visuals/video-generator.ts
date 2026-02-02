import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { VideoProject, Audio, Script, VisualAsset, Fact, VideoGenerationOptions } from '../types/index.js';
import { logger, ensureDir, fileExists, generateFilename } from '../utils/index.js';

/**
 * Text overlay configuration
 */
interface TextOverlay {
  text: string;
  fontSize?: number;
  fontColor?: string;
  backgroundColor?: string;
  position?: 'top' | 'center' | 'bottom';
  startTime?: number;
  endTime?: number;
}

/**
 * VideoGenerator - Creates videos using FFmpeg
 */
export class VideoGenerator {
  private outputDir: string;
  private tempDir: string;

  constructor() {
    this.outputDir = path.join(config.PATHS.output, 'videos');
    this.tempDir = config.PATHS.temp;
  }

  /**
   * Initializes the video generator
   */
  async initialize(): Promise<void> {
    await ensureDir(this.outputDir);
    await ensureDir(this.tempDir);
    logger.info('Video generator initialized');
  }

  /**
   * Gets FFmpeg filter for text overlay
   */
  private getTextFilter(overlay: TextOverlay, duration: number): string {
    const {
      text,
      fontSize = 48,
      fontColor = 'white',
      backgroundColor = 'black@0.6',
      position = 'center',
      startTime = 0,
      endTime = duration,
    } = overlay;

    // Escape special characters for FFmpeg
    const escapedText = text
      .replace(/'/g, "'\\''")
      .replace(/:/g, '\\:')
      .replace(/\\/g, '\\\\');

    // Position mapping
    const positionY = {
      top: 'h*0.15',
      center: '(h-text_h)/2',
      bottom: 'h*0.80',
    }[position];

    return `drawtext=text='${escapedText}':fontsize=${fontSize}:fontcolor=${fontColor}:` +
      `x=(w-text_w)/2:y=${positionY}:` +
      `box=1:boxcolor=${backgroundColor}:boxborderw=10:` +
      `enable='between(t,${startTime},${endTime})'`;
  }

  /**
   * Creates a video from an image with audio
   */
  async createVideoFromImage(
    imagePath: string,
    audioPath: string,
    outputPath: string,
    options: VideoGenerationOptions = {}
  ): Promise<string> {
    const {
      width = config.VIDEO_WIDTH,
      height = config.VIDEO_HEIGHT,
      fps = config.VIDEO_FPS,
    } = options;

    return new Promise((resolve, reject) => {
      // Get audio duration first
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const duration = metadata.format.duration || 30;

        ffmpeg()
          .input(imagePath)
          .loop(duration)
          .input(audioPath)
          .outputOptions([
            `-c:v libx264`,
            `-preset fast`,
            `-crf 23`,
            `-c:a aac`,
            `-b:a 192k`,
            `-pix_fmt yuv420p`,
            `-vf scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
            `-r ${fps}`,
            `-shortest`,
          ])
          .output(outputPath)
          .on('start', (cmd) => {
            logger.debug(`FFmpeg command: ${cmd}`);
          })
          .on('progress', (progress) => {
            logger.debug(`Processing: ${Math.round(progress.percent || 0)}%`);
          })
          .on('end', () => {
            logger.info(`Video created: ${outputPath}`);
            resolve(outputPath);
          })
          .on('error', (err) => {
            logger.error('FFmpeg error', err);
            reject(err);
          })
          .run();
      });
    });
  }

  /**
   * Creates a video with text overlay
   */
  async createVideoWithText(
    backgroundPath: string,
    audioPath: string,
    textOverlays: TextOverlay[],
    outputPath: string,
    options: VideoGenerationOptions = {}
  ): Promise<string> {
    const {
      width = config.VIDEO_WIDTH,
      height = config.VIDEO_HEIGHT,
      fps = config.VIDEO_FPS,
    } = options;

    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const duration = metadata.format.duration || 30;

        // Build filter string
        const scaleFilter = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
        const textFilters = textOverlays.map((overlay) =>
          this.getTextFilter(overlay, duration)
        );

        const filterComplex = [scaleFilter, ...textFilters].join(',');

        let command = ffmpeg()
          .input(backgroundPath)
          .inputOptions(['-stream_loop -1'])
          .input(audioPath)
          .complexFilter(filterComplex)
          .outputOptions([
            `-c:v libx264`,
            `-preset fast`,
            `-crf 23`,
            `-c:a aac`,
            `-b:a 192k`,
            `-pix_fmt yuv420p`,
            `-r ${fps}`,
            `-t ${duration}`,
          ])
          .output(outputPath);

        command
          .on('start', (cmd) => {
            logger.debug(`FFmpeg command: ${cmd}`);
          })
          .on('progress', (progress) => {
            logger.debug(`Processing: ${Math.round(progress.percent || 0)}%`);
          })
          .on('end', () => {
            logger.info(`Video with text created: ${outputPath}`);
            resolve(outputPath);
          })
          .on('error', (err) => {
            logger.error('FFmpeg error', err);
            reject(err);
          })
          .run();
      });
    });
  }

  /**
   * Concatenates multiple videos into one
   */
  async concatenateVideos(
    videoPaths: string[],
    outputPath: string
  ): Promise<string> {
    await this.initialize();

    // Create a temp file list
    const listPath = path.join(this.tempDir, `concat_${uuidv4()}.txt`);
    const listContent = videoPaths.map((p) => `file '${p}'`).join('\n');
    await fs.writeFile(listPath, listContent);

    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(listPath)
        .inputOptions(['-f concat', '-safe 0'])
        .outputOptions(['-c copy'])
        .output(outputPath)
        .on('end', async () => {
          await fs.unlink(listPath);
          logger.info(`Concatenated video created: ${outputPath}`);
          resolve(outputPath);
        })
        .on('error', async (err) => {
          await fs.unlink(listPath).catch(() => {});
          reject(err);
        })
        .run();
    });
  }

  /**
   * Adds background music to a video
   */
  async addBackgroundMusic(
    videoPath: string,
    musicPath: string,
    outputPath: string,
    musicVolume: number = 0.1
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(videoPath)
        .input(musicPath)
        .complexFilter([
          `[1:a]volume=${musicVolume}[music]`,
          `[0:a][music]amix=inputs=2:duration=first[out]`,
        ])
        .outputOptions(['-map 0:v', '-map [out]', '-c:v copy', '-c:a aac'])
        .output(outputPath)
        .on('end', () => {
          logger.info(`Added background music: ${outputPath}`);
          resolve(outputPath);
        })
        .on('error', reject)
        .run();
    });
  }

  /**
   * Creates a complete trivia video
   */
  async createTriviaVideo(
    fact: Fact,
    script: Script,
    audio: Audio,
    visual: VisualAsset,
    options: VideoGenerationOptions = {}
  ): Promise<VideoProject> {
    await this.initialize();

    const projectId = uuidv4();
    const filename = generateFilename(`trivia_${fact.category.toLowerCase()}`, config.VIDEO_FORMAT);
    const outputPath = path.join(this.outputDir, filename);

    const {
      width = config.VIDEO_WIDTH,
      height = config.VIDEO_HEIGHT,
      fps = config.VIDEO_FPS,
      textOverlay = true,
    } = options;

    // Prepare text overlays
    const textOverlays: TextOverlay[] = [];
    
    if (textOverlay) {
      // Hook text (first 3 seconds)
      textOverlays.push({
        text: 'Did You Know? 🤔',
        fontSize: 64,
        fontColor: 'white',
        position: 'top',
        startTime: 0,
        endTime: 3,
      });

      // Category badge
      textOverlays.push({
        text: `#${fact.category}`,
        fontSize: 36,
        fontColor: 'yellow',
        position: 'top',
        startTime: 0,
        endTime: audio.duration,
      });
    }

    // Check if visual is image or video
    if (!visual.localPath || !(await fileExists(visual.localPath))) {
      throw new Error('Visual asset not found');
    }

    if (textOverlays.length > 0 && visual.type === 'image') {
      await this.createVideoWithText(
        visual.localPath,
        audio.filePath,
        textOverlays,
        outputPath,
        options
      );
    } else {
      await this.createVideoFromImage(
        visual.localPath,
        audio.filePath,
        outputPath,
        options
      );
    }

    const project: VideoProject = {
      id: projectId,
      factId: fact.id,
      scriptId: script.id,
      audioId: audio.id,
      visuals: [visual],
      outputPath,
      status: 'completed',
      width,
      height,
      fps,
      duration: audio.duration,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    logger.info(`Trivia video created: ${outputPath}`);
    return project;
  }

  /**
   * Gets video metadata
   */
  async getVideoMetadata(videoPath: string): Promise<{
    duration: number;
    width: number;
    height: number;
    fps: number;
    format: string;
  }> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(videoPath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const videoStream = metadata.streams.find((s) => s.codec_type === 'video');
        
        resolve({
          duration: metadata.format.duration || 0,
          width: videoStream?.width || 0,
          height: videoStream?.height || 0,
          fps: eval(videoStream?.r_frame_rate || '30') || 30,
          format: metadata.format.format_name || 'unknown',
        });
      });
    });
  }

  /**
   * Creates a slideshow from multiple images
   */
  async createSlideshow(
    imagePaths: string[],
    audioPath: string,
    outputPath: string,
    options: {
      secondsPerImage?: number;
      transition?: 'fade' | 'none';
    } = {}
  ): Promise<string> {
    const { secondsPerImage = 5, transition = 'fade' } = options;

    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const duration = metadata.format.duration || imagePaths.length * secondsPerImage;
        const adjustedDuration = duration / imagePaths.length;

        const inputs = imagePaths.map((img, i) => ({
          input: img,
          duration: adjustedDuration,
        }));

        let command = ffmpeg();

        // Add all images as inputs
        inputs.forEach(({ input, duration }) => {
          command = command.input(input).loop(duration);
        });

        // Add audio
        command = command.input(audioPath);

        // Build filter complex for concatenation
        const filterParts: string[] = [];
        inputs.forEach((_, i) => {
          filterParts.push(
            `[${i}:v]scale=${config.VIDEO_WIDTH}:${config.VIDEO_HEIGHT}:force_original_aspect_ratio=decrease,pad=${config.VIDEO_WIDTH}:${config.VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1[v${i}]`
          );
        });

        const concatInputs = inputs.map((_, i) => `[v${i}]`).join('');
        filterParts.push(`${concatInputs}concat=n=${inputs.length}:v=1:a=0[outv]`);

        command
          .complexFilter(filterParts.join(';'))
          .outputOptions([
            '-map [outv]',
            `-map ${inputs.length}:a`,
            '-c:v libx264',
            '-preset fast',
            '-crf 23',
            '-c:a aac',
            '-b:a 192k',
            '-pix_fmt yuv420p',
            `-t ${duration}`,
          ])
          .output(outputPath)
          .on('end', () => {
            logger.info(`Slideshow created: ${outputPath}`);
            resolve(outputPath);
          })
          .on('error', reject)
          .run();
      });
    });
  }

  /**
   * Extracts audio from video
   */
  async extractAudio(videoPath: string, outputPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(videoPath)
        .outputOptions(['-vn', '-c:a libmp3lame', '-b:a 192k'])
        .output(outputPath)
        .on('end', () => {
          logger.info(`Audio extracted: ${outputPath}`);
          resolve(outputPath);
        })
        .on('error', reject)
        .run();
    });
  }

  /**
   * Trims a video
   */
  async trimVideo(
    videoPath: string,
    outputPath: string,
    startTime: number,
    endTime: number
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(videoPath)
        .setStartTime(startTime)
        .setDuration(endTime - startTime)
        .outputOptions(['-c copy'])
        .output(outputPath)
        .on('end', () => {
          logger.info(`Video trimmed: ${outputPath}`);
          resolve(outputPath);
        })
        .on('error', reject)
        .run();
    });
  }
}

// Singleton instance
let generatorInstance: VideoGenerator | null = null;

/**
 * Gets the singleton video generator instance
 */
export function getVideoGenerator(): VideoGenerator {
  if (!generatorInstance) {
    generatorInstance = new VideoGenerator();
  }
  return generatorInstance;
}

export default VideoGenerator;
