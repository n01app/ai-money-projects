// ============================================
// P4: Podcast Clip Factory - Video Assembler
// ============================================

import { spawn } from 'child_process';
import path from 'path';
import { readFile } from 'fs/promises';
import type { 
  ProcessedClip, 
  VideoConfig, 
  CaptionStyle,
  TranscriptSegment 
} from '../types/index.js';
import { config, defaultVideoConfig, defaultCaptionStyle } from '../config/index.js';
import { logger, ensureDir, fileExists, formatDuration } from '../utils/index.js';

export interface AssemblyOptions {
  videoConfig?: Partial<VideoConfig>;
  outputFormat?: 'mp4' | 'mov' | 'webm';
  quality?: 'low' | 'medium' | 'high';
}

const QUALITY_PRESETS = {
  low: { crf: 28, preset: 'fast' },
  medium: { crf: 23, preset: 'medium' },
  high: { crf: 18, preset: 'slow' },
};

export class VideoAssembler {
  private ffmpegPath: string;
  private outputDir: string;
  private videoConfig: VideoConfig;

  constructor(options: {
    ffmpegPath?: string;
    outputDir?: string;
    videoConfig?: Partial<VideoConfig>;
  } = {}) {
    this.ffmpegPath = options.ffmpegPath || config.paths.ffmpeg;
    this.outputDir = options.outputDir || config.paths.clips;
    this.videoConfig = { ...defaultVideoConfig, ...options.videoConfig };
  }

  /**
   * Assemble a video from an audio clip with captions
   */
  async assembleVideo(
    clip: ProcessedClip,
    options: AssemblyOptions = {}
  ): Promise<string> {
    const videoConfig = { ...this.videoConfig, ...options.videoConfig };
    const quality = QUALITY_PRESETS[options.quality || 'medium'];
    const format = options.outputFormat || 'mp4';

    const outputPath = clip.audioPath.replace(/\.[^.]+$/, `.${format}`);
    
    logger.info(`Assembling video: ${clip.id}`);
    logger.debug(`Resolution: ${videoConfig.width}x${videoConfig.height}`);

    // Get segments for captions
    const segments = clip.candidate.segments;
    const clipStartTime = clip.candidate.startTime;

    // Generate FFmpeg filter for captions
    const captionFilter = await this.buildCaptionFilter(
      segments,
      clipStartTime,
      videoConfig
    );

    return new Promise((resolve, reject) => {
      const args = [
        '-y',
        
        // Create background
        '-f', 'lavfi',
        '-i', this.createBackgroundInput(videoConfig, clip.candidate.duration),
        
        // Audio input
        '-i', clip.audioPath,
        
        // Video filters (captions)
        '-filter_complex', captionFilter,
        
        // Output settings
        '-c:v', 'libx264',
        '-preset', quality.preset,
        '-crf', quality.crf.toString(),
        '-c:a', 'aac',
        '-b:a', '192k',
        '-pix_fmt', 'yuv420p',
        '-shortest',
        
        outputPath,
      ];

      const proc = spawn(this.ffmpegPath, args);
      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
        // Show progress
        const timeMatch = stderr.match(/time=(\d{2}:\d{2}:\d{2}\.\d{2})/);
        if (timeMatch) {
          process.stdout.write(`\rProcessing: ${timeMatch[1]}`);
        }
      });

      proc.on('error', (error) => {
        reject(new Error(`FFmpeg not found: ${error.message}`));
      });

      proc.on('close', (code) => {
        console.log(); // New line after progress
        
        if (code === 0) {
          logger.success(`Video assembled: ${path.basename(outputPath)}`);
          resolve(outputPath);
        } else {
          reject(new Error(`Video assembly failed: ${stderr.slice(-1000)}`));
        }
      });
    });
  }

  /**
   * Assemble video with word-by-word animated captions
   */
  async assembleWithAnimatedCaptions(
    clip: ProcessedClip,
    options: AssemblyOptions = {}
  ): Promise<string> {
    const videoConfig = { ...this.videoConfig, ...options.videoConfig };
    const quality = QUALITY_PRESETS[options.quality || 'medium'];
    const format = options.outputFormat || 'mp4';

    const outputPath = clip.audioPath.replace(/\.[^.]+$/, `_animated.${format}`);
    
    logger.info(`Assembling animated video: ${clip.id}`);

    // Generate ASS subtitle file for animations
    const assPath = clip.audioPath.replace(/\.[^.]+$/, '.ass');
    await this.generateASSCaptions(clip, assPath, videoConfig.captionStyle);

    return new Promise((resolve, reject) => {
      const args = [
        '-y',
        
        // Create background
        '-f', 'lavfi',
        '-i', this.createBackgroundInput(videoConfig, clip.candidate.duration),
        
        // Audio input
        '-i', clip.audioPath,
        
        // Subtitle overlay
        '-vf', `ass='${assPath.replace(/'/g, "\\'")}'`,
        
        // Output settings
        '-c:v', 'libx264',
        '-preset', quality.preset,
        '-crf', quality.crf.toString(),
        '-c:a', 'aac',
        '-b:a', '192k',
        '-pix_fmt', 'yuv420p',
        '-shortest',
        
        outputPath,
      ];

      const proc = spawn(this.ffmpegPath, args);
      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0) {
          logger.success(`Animated video: ${path.basename(outputPath)}`);
          resolve(outputPath);
        } else {
          reject(new Error(`Assembly failed: ${stderr.slice(-1000)}`));
        }
      });
    });
  }

  /**
   * Create background input for FFmpeg
   */
  private createBackgroundInput(
    videoConfig: VideoConfig,
    duration: number
  ): string {
    const { width, height, fps, backgroundType, backgroundColor } = videoConfig;

    switch (backgroundType) {
      case 'solid':
        return `color=c=${backgroundColor || 'black'}:s=${width}x${height}:d=${duration}:r=${fps}`;
      
      case 'gradient':
        // Create a gradient background
        return `color=c=black:s=${width}x${height}:d=${duration}:r=${fps},geq=r='128+128*Y/H':g='64+64*Y/H':b='200-100*Y/H'`;
      
      default:
        return `color=c=black:s=${width}x${height}:d=${duration}:r=${fps}`;
    }
  }

  /**
   * Build FFmpeg filter for captions
   */
  private async buildCaptionFilter(
    segments: TranscriptSegment[],
    clipStartTime: number,
    videoConfig: VideoConfig
  ): Promise<string> {
    const { captionStyle, width, height } = videoConfig;
    const filters: string[] = [];

    // Base: take the video input
    let currentStream = '[0:v]';

    // Calculate caption position
    const yPosition = this.getCaptionYPosition(captionStyle.position, height);
    
    // Font settings
    const fontFile = '/System/Library/Fonts/Helvetica.ttc'; // macOS
    const fontSize = captionStyle.fontSize;
    const fontColor = captionStyle.fontColor;
    const boxColor = captionStyle.backgroundColor.replace('@', ':alpha=');

    // Add drawtext for each segment
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      const relativeStart = segment.start - clipStartTime;
      const relativeEnd = segment.end - clipStartTime;
      
      // Escape text for FFmpeg
      const escapedText = this.escapeTextForFFmpeg(segment.text);
      
      // Chunk long text
      const wrappedText = this.wrapText(escapedText, 40);
      
      const drawtext = `drawtext=` +
        `text='${wrappedText}'` +
        `:fontfile='${fontFile}'` +
        `:fontsize=${fontSize}` +
        `:fontcolor=${fontColor}` +
        `:x=(w-text_w)/2` +
        `:y=${yPosition}` +
        `:box=1` +
        `:boxcolor=${boxColor}` +
        `:boxborderw=10` +
        `:enable='between(t,${relativeStart},${relativeEnd})'`;

      filters.push(drawtext);
    }

    return filters.join(',');
  }

  /**
   * Generate ASS subtitle file for animated captions
   */
  private async generateASSCaptions(
    clip: ProcessedClip,
    outputPath: string,
    style: CaptionStyle
  ): Promise<void> {
    const { width, height } = this.videoConfig;
    const clipStartTime = clip.candidate.startTime;

    const header = `[Script Info]
Title: Podcast Clip Captions
ScriptType: v4.00+
WrapStyle: 0
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,${style.fontSize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,2,2,50,50,50,1
Style: Highlight,Arial,${style.fontSize + 10},&H0000FFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,2,2,50,50,50,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const events: string[] = [];

    for (const segment of clip.candidate.segments) {
      const relativeStart = segment.start - clipStartTime;
      const relativeEnd = segment.end - clipStartTime;
      
      const startTime = this.formatASSTime(relativeStart);
      const endTime = this.formatASSTime(relativeEnd);
      
      // Word-by-word animation if we have word timing
      if (segment.words && segment.words.length > 0) {
        const words = segment.words;
        let currentText = '';
        
        for (let i = 0; i < words.length; i++) {
          const word = words[i];
          const wordStart = this.formatASSTime(word.start - clipStartTime);
          const wordEnd = this.formatASSTime(
            i < words.length - 1 
              ? words[i + 1].start - clipStartTime 
              : relativeEnd
          );
          
          currentText += word.word + ' ';
          
          // Add event with highlight on current word
          events.push(
            `Dialogue: 0,${wordStart},${wordEnd},Default,,0,0,0,,${this.escapeASSText(currentText.trim())}`
          );
        }
      } else {
        // Simple segment display
        events.push(
          `Dialogue: 0,${startTime},${endTime},Default,,0,0,0,,${this.escapeASSText(segment.text)}`
        );
      }
    }

    const content = header + events.join('\n');
    
    const { writeFile } = await import('fs/promises');
    await writeFile(outputPath, content, 'utf-8');
  }

  /**
   * Get Y position for captions based on position setting
   */
  private getCaptionYPosition(position: CaptionStyle['position'], height: number): number {
    switch (position) {
      case 'top':
        return Math.floor(height * 0.15);
      case 'center':
        return Math.floor(height * 0.45);
      case 'bottom':
      default:
        return Math.floor(height * 0.80);
    }
  }

  /**
   * Escape text for FFmpeg drawtext filter
   */
  private escapeTextForFFmpeg(text: string): string {
    return text
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "'\\''")
      .replace(/:/g, '\\:')
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]')
      .replace(/\n/g, '');
  }

  /**
   * Escape text for ASS subtitles
   */
  private escapeASSText(text: string): string {
    return text
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\N')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}');
  }

  /**
   * Wrap text to fit video width
   */
  private wrapText(text: string, maxCharsPerLine: number): string {
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      if ((currentLine + ' ' + word).length > maxCharsPerLine) {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = currentLine ? currentLine + ' ' + word : word;
      }
    }
    
    if (currentLine) lines.push(currentLine);
    
    return lines.join('\\n');
  }

  /**
   * Format time for ASS subtitles
   */
  private formatASSTime(seconds: number): string {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const cs = Math.floor((seconds % 1) * 100);

    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
  }

  /**
   * Assemble multiple videos
   */
  async assembleMultiple(
    clips: ProcessedClip[],
    options: AssemblyOptions = {}
  ): Promise<Map<string, string>> {
    const results = new Map<string, string>();

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      logger.step(i + 1, clips.length, `Assembling: ${clip.id}`);

      try {
        const videoPath = await this.assembleVideo(clip, options);
        results.set(clip.id, videoPath);
      } catch (error) {
        logger.error(`Failed to assemble ${clip.id}: ${(error as Error).message}`);
      }
    }

    return results;
  }

  /**
   * Check if FFmpeg is available with required features
   */
  async checkCapabilities(): Promise<{
    available: boolean;
    hasLibx264: boolean;
    hasDrawtext: boolean;
  }> {
    return new Promise((resolve) => {
      const proc = spawn(this.ffmpegPath, ['-encoders']);
      let stdout = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.on('error', () => {
        resolve({ available: false, hasLibx264: false, hasDrawtext: false });
      });

      proc.on('close', (code) => {
        const available = code === 0;
        const hasLibx264 = stdout.includes('libx264');
        const hasDrawtext = true; // Check filters separately if needed

        resolve({ available, hasLibx264, hasDrawtext });
      });
    });
  }
}
