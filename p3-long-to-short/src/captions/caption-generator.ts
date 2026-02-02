import path from 'path';
import { nanoid } from 'nanoid';
import { getOutputPath } from '../config/index.js';
import { logger, logStep, logSuccess, logProgress } from '../utils/logger.js';
import { ensureDir, writeJson } from '../utils/fs.js';
import type {
  Caption,
  CaptionStyle,
  TranscriptSegment,
  Transcription,
  ClippedVideo,
  ClipSuggestion,
} from '../types/index.js';

// Default caption style (TikTok/Shorts style)
const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontName: 'Arial Bold',
  fontSize: 56,
  primaryColor: '&HFFFFFF', // White
  outlineColor: '&H000000', // Black
  outlineWidth: 3,
  shadowColor: '&H80000000', // Semi-transparent black
  shadowDepth: 2,
  bold: true,
  italic: false,
  alignment: 2, // Bottom center
  marginV: 80,
  marginL: 40,
  marginR: 40,
};

// Trendy caption styles
export const CAPTION_PRESETS: Record<string, CaptionStyle> = {
  default: DEFAULT_CAPTION_STYLE,
  
  tiktok: {
    ...DEFAULT_CAPTION_STYLE,
    fontName: 'Montserrat Bold',
    fontSize: 60,
    outlineWidth: 4,
    alignment: 5, // Center
    marginV: 50,
  },
  
  youtube: {
    ...DEFAULT_CAPTION_STYLE,
    fontName: 'Roboto Bold',
    fontSize: 52,
    primaryColor: '&H00FFFF', // Yellow
    alignment: 2,
    marginV: 60,
  },
  
  minimal: {
    ...DEFAULT_CAPTION_STYLE,
    fontName: 'Helvetica',
    fontSize: 48,
    outlineWidth: 2,
    shadowDepth: 0,
    bold: false,
  },
  
  bold: {
    ...DEFAULT_CAPTION_STYLE,
    fontName: 'Impact',
    fontSize: 64,
    outlineWidth: 4,
    primaryColor: '&HFFFFFF',
    outlineColor: '&H000000',
  },
  
  highlight: {
    ...DEFAULT_CAPTION_STYLE,
    fontName: 'Arial Black',
    fontSize: 54,
    primaryColor: '&H000000', // Black text
    outlineColor: '&H00FFFF', // Yellow background
    outlineWidth: 12,
  },
};

export class CaptionGenerator {
  /**
   * Generate captions for a clip
   */
  async generateCaptions(
    clip: ClippedVideo,
    transcription: Transcription,
    clipSuggestion: ClipSuggestion,
    format: 'srt' | 'ass' = 'ass',
    style?: CaptionStyle
  ): Promise<Caption> {
    logStep('Captions', `Generating ${format.toUpperCase()} captions for: ${clip.title}`);

    // Get segments that fall within the clip's time range
    const clipSegments = this.getSegmentsForClip(
      transcription,
      clip.startTime,
      clip.endTime
    );

    // Adjust segment timestamps relative to clip start
    const adjustedSegments = clipSegments.map((seg) => ({
      ...seg,
      start: seg.start - clip.startTime,
      end: seg.end - clip.startTime,
    }));

    // Generate caption file
    const outputDir = path.dirname(clip.outputPath);
    const baseName = path.basename(clip.outputPath, '.mp4');
    const captionPath = path.join(outputDir, `${baseName}.${format}`);

    const captionStyle = style || DEFAULT_CAPTION_STYLE;

    if (format === 'srt') {
      await this.writeSRT(adjustedSegments, captionPath);
    } else {
      await this.writeASS(adjustedSegments, captionPath, captionStyle);
    }

    const caption: Caption = {
      clipId: clip.id,
      format,
      outputPath: captionPath,
      segments: adjustedSegments,
      style: captionStyle,
      createdAt: new Date().toISOString(),
    };

    logSuccess(`Generated captions: ${captionPath}`);
    return caption;
  }

  /**
   * Generate captions for multiple clips
   */
  async generateCaptionsForClips(
    clips: ClippedVideo[],
    transcription: Transcription,
    clipSuggestions: ClipSuggestion[],
    format: 'srt' | 'ass' = 'ass',
    style?: CaptionStyle
  ): Promise<Caption[]> {
    const captions: Caption[] = [];

    for (let i = 0; i < clips.length; i++) {
      logProgress('Generating captions', i + 1, clips.length);

      const clip = clips[i];
      const suggestion = clipSuggestions.find((s) => s.id === clip.clipSuggestionId);

      if (!suggestion) {
        logger.warn(`No suggestion found for clip ${clip.id}`);
        continue;
      }

      try {
        const caption = await this.generateCaptions(
          clip,
          transcription,
          suggestion,
          format,
          style
        );
        captions.push(caption);
      } catch (error) {
        logger.error(`Failed to generate captions for clip ${clip.id}:`, { error });
      }
    }

    return captions;
  }

  /**
   * Get transcript segments that fall within a time range
   */
  private getSegmentsForClip(
    transcription: Transcription,
    startTime: number,
    endTime: number
  ): TranscriptSegment[] {
    return transcription.segments.filter(
      (seg) =>
        (seg.start >= startTime && seg.start < endTime) ||
        (seg.end > startTime && seg.end <= endTime) ||
        (seg.start <= startTime && seg.end >= endTime)
    );
  }

  /**
   * Write SRT format subtitles
   */
  private async writeSRT(
    segments: TranscriptSegment[],
    outputPath: string
  ): Promise<void> {
    const { writeFile } = await import('fs/promises');
    const lines: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const index = i + 1;
      const startTC = this.formatSRTTimestamp(seg.start);
      const endTC = this.formatSRTTimestamp(seg.end);

      lines.push(
        `${index}`,
        `${startTC} --> ${endTC}`,
        seg.text.trim(),
        '' // Empty line between entries
      );
    }

    await writeFile(outputPath, lines.join('\n'), 'utf-8');
  }

  /**
   * Write ASS format subtitles (Advanced SubStation Alpha)
   */
  private async writeASS(
    segments: TranscriptSegment[],
    outputPath: string,
    style: CaptionStyle
  ): Promise<void> {
    const { writeFile } = await import('fs/promises');

    // ASS header
    const header = `[Script Info]
Title: Auto-generated Captions
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.601
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${style.fontName},${style.fontSize},${style.primaryColor},&H000000FF,${style.outlineColor},${style.shadowColor},${style.bold ? -1 : 0},${style.italic ? -1 : 0},0,0,100,100,0,0,1,${style.outlineWidth},${style.shadowDepth},${style.alignment},${style.marginL},${style.marginR},${style.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

    const events: string[] = [];

    for (const seg of segments) {
      const startTC = this.formatASSTimestamp(seg.start);
      const endTC = this.formatASSTimestamp(seg.end);
      
      // Format text with word highlighting if we have word-level timing
      let text = seg.text.trim();
      
      // Add karaoke effect if word timings available
      if (seg.words && seg.words.length > 0) {
        text = this.formatKaraokeText(seg.words, seg.start);
      }

      events.push(`Dialogue: 0,${startTC},${endTC},Default,,0,0,0,,${text}`);
    }

    const content = `${header}\n${events.join('\n')}`;
    await writeFile(outputPath, content, 'utf-8');
  }

  /**
   * Format text with karaoke highlighting effect
   */
  private formatKaraokeText(
    words: { word: string; start: number; end: number }[],
    segmentStart: number
  ): string {
    const parts: string[] = [];

    for (const word of words) {
      const duration = Math.round((word.end - word.start) * 100);
      parts.push(`{\\k${duration}}${word.word}`);
    }

    return parts.join('');
  }

  /**
   * Format timestamp for SRT (HH:MM:SS,mmm)
   */
  private formatSRTTimestamp(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.round((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${minutes
      .toString()
      .padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms
      .toString()
      .padStart(3, '0')}`;
  }

  /**
   * Format timestamp for ASS (H:MM:SS.cc)
   */
  private formatASSTimestamp(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const centiseconds = Math.round((seconds % 1) * 100);

    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}.${centiseconds.toString().padStart(2, '0')}`;
  }

  /**
   * Split long segments into shorter caption chunks
   */
  splitSegments(
    segments: TranscriptSegment[],
    maxWordsPerLine: number = 6,
    maxCharsPerLine: number = 40
  ): TranscriptSegment[] {
    const result: TranscriptSegment[] = [];
    let segmentId = 0;

    for (const seg of segments) {
      const words = seg.text.split(/\s+/);

      if (words.length <= maxWordsPerLine) {
        result.push({ ...seg, id: segmentId++ });
        continue;
      }

      // Split into chunks
      const duration = seg.end - seg.start;
      const wordDuration = duration / words.length;

      for (let i = 0; i < words.length; i += maxWordsPerLine) {
        const chunkWords = words.slice(i, i + maxWordsPerLine);
        const chunkStart = seg.start + i * wordDuration;
        const chunkEnd = Math.min(chunkStart + chunkWords.length * wordDuration, seg.end);

        result.push({
          id: segmentId++,
          start: chunkStart,
          end: chunkEnd,
          text: chunkWords.join(' '),
        });
      }
    }

    return result;
  }

  /**
   * Get available style presets
   */
  getStylePresets(): Record<string, CaptionStyle> {
    return CAPTION_PRESETS;
  }
}

export const captionGenerator = new CaptionGenerator();
