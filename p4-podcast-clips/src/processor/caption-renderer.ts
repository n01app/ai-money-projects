// ============================================
// P4: Podcast Clip Factory - Caption Renderer
// ============================================

import { writeFile } from 'fs/promises';
import type { TranscriptSegment, CaptionStyle } from '../types/index.js';

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
  isHighlighted?: boolean;
}

export interface CaptionFrame {
  time: number;
  text: string;
  words: CaptionWord[];
  style?: Partial<CaptionStyle>;
}

export type CaptionFormat = 'srt' | 'vtt' | 'ass' | 'json';

export class CaptionRenderer {
  /**
   * Render captions to various formats
   */
  async render(
    segments: TranscriptSegment[],
    format: CaptionFormat,
    outputPath: string,
    options: {
      baseTime?: number;  // Subtract from all timestamps
      style?: CaptionStyle;
    } = {}
  ): Promise<void> {
    const baseTime = options.baseTime || 0;
    
    let content: string;
    
    switch (format) {
      case 'srt':
        content = this.renderSRT(segments, baseTime);
        break;
      case 'vtt':
        content = this.renderVTT(segments, baseTime);
        break;
      case 'ass':
        content = this.renderASS(segments, baseTime, options.style);
        break;
      case 'json':
        content = this.renderJSON(segments, baseTime);
        break;
      default:
        throw new Error(`Unsupported format: ${format}`);
    }

    await writeFile(outputPath, content, 'utf-8');
  }

  /**
   * Render to SRT format
   */
  renderSRT(segments: TranscriptSegment[], baseTime: number = 0): string {
    const lines: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const start = this.formatSRTTime(seg.start - baseTime);
      const end = this.formatSRTTime(seg.end - baseTime);

      lines.push(`${i + 1}`);
      lines.push(`${start} --> ${end}`);
      lines.push(seg.text);
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Render to WebVTT format
   */
  renderVTT(segments: TranscriptSegment[], baseTime: number = 0): string {
    const lines: string[] = ['WEBVTT', ''];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const start = this.formatVTTTime(seg.start - baseTime);
      const end = this.formatVTTTime(seg.end - baseTime);

      lines.push(`${i + 1}`);
      lines.push(`${start} --> ${end}`);
      lines.push(seg.text);
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Render to ASS format with styling
   */
  renderASS(
    segments: TranscriptSegment[],
    baseTime: number = 0,
    style?: CaptionStyle
  ): string {
    const defaultStyle: CaptionStyle = {
      fontFamily: 'Arial',
      fontSize: 48,
      fontColor: 'white',
      backgroundColor: 'black@0.7',
      position: 'bottom',
      animation: 'none',
    };

    const s = { ...defaultStyle, ...style };
    const fontColorHex = this.colorNameToASSHex(s.fontColor);

    const header = `[Script Info]
Title: Podcast Captions
ScriptType: v4.00+
WrapStyle: 0
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${s.fontFamily},${s.fontSize},${fontColorHex},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,2,2,50,50,200,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const events: string[] = [];

    for (const seg of segments) {
      const start = this.formatASSTime(seg.start - baseTime);
      const end = this.formatASSTime(seg.end - baseTime);
      const text = this.escapeASS(seg.text);

      // Apply animation if specified
      let animatedText = text;
      if (s.animation === 'fade') {
        animatedText = `{\\fad(200,200)}${text}`;
      } else if (s.animation === 'pop') {
        animatedText = `{\\t(0,100,\\fscx110\\fscy110)\\t(100,200,\\fscx100\\fscy100)}${text}`;
      }

      events.push(`Dialogue: 0,${start},${end},Default,,0,0,0,,${animatedText}`);
    }

    return header + events.join('\n');
  }

  /**
   * Render to JSON format (for custom renderers)
   */
  renderJSON(segments: TranscriptSegment[], baseTime: number = 0): string {
    const data = segments.map(seg => ({
      start: seg.start - baseTime,
      end: seg.end - baseTime,
      text: seg.text,
      words: seg.words?.map(w => ({
        word: w.word,
        start: w.start - baseTime,
        end: w.end - baseTime,
      })),
    }));

    return JSON.stringify(data, null, 2);
  }

  /**
   * Generate word-by-word animated captions
   */
  generateWordAnimations(
    segments: TranscriptSegment[],
    baseTime: number = 0
  ): CaptionFrame[] {
    const frames: CaptionFrame[] = [];

    for (const segment of segments) {
      if (!segment.words || segment.words.length === 0) {
        // No word timing, show full segment
        frames.push({
          time: segment.start - baseTime,
          text: segment.text,
          words: [{
            word: segment.text,
            start: segment.start - baseTime,
            end: segment.end - baseTime,
          }],
        });
        continue;
      }

      // Build up text word by word
      for (let i = 0; i < segment.words.length; i++) {
        const currentWords = segment.words.slice(0, i + 1);
        const text = currentWords.map(w => w.word).join(' ');

        frames.push({
          time: segment.words[i].start - baseTime,
          text,
          words: currentWords.map((w, idx) => ({
            word: w.word,
            start: w.start - baseTime,
            end: w.end - baseTime,
            isHighlighted: idx === i, // Current word is highlighted
          })),
        });
      }
    }

    return frames;
  }

  /**
   * Create karaoke-style ASS captions
   */
  renderKaraokeASS(
    segments: TranscriptSegment[],
    baseTime: number = 0
  ): string {
    const header = `[Script Info]
Title: Karaoke Captions
ScriptType: v4.00+
WrapStyle: 0
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,60,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,4,2,2,50,50,200,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const events: string[] = [];

    for (const seg of segments) {
      if (!seg.words || seg.words.length === 0) {
        const start = this.formatASSTime(seg.start - baseTime);
        const end = this.formatASSTime(seg.end - baseTime);
        events.push(`Dialogue: 0,${start},${end},Default,,0,0,0,,${this.escapeASS(seg.text)}`);
        continue;
      }

      const start = this.formatASSTime(seg.start - baseTime);
      const end = this.formatASSTime(seg.end - baseTime);

      // Build karaoke timing tags
      let karaokeText = '';
      for (const word of seg.words) {
        const duration = Math.round((word.end - word.start) * 100); // centiseconds
        karaokeText += `{\\kf${duration}}${this.escapeASS(word.word)} `;
      }

      events.push(`Dialogue: 0,${start},${end},Default,,0,0,0,karaoke,${karaokeText.trim()}`);
    }

    return header + events.join('\n');
  }

  // Time formatting helpers
  private formatSRTTime(seconds: number): string {
    seconds = Math.max(0, seconds);
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
  }

  private formatVTTTime(seconds: number): string {
    seconds = Math.max(0, seconds);
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
  }

  private formatASSTime(seconds: number): string {
    seconds = Math.max(0, seconds);
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const cs = Math.floor((seconds % 1) * 100);

    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
  }

  private escapeASS(text: string): string {
    return text
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\N')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}');
  }

  private colorNameToASSHex(color: string): string {
    const colors: Record<string, string> = {
      white: '&H00FFFFFF',
      black: '&H00000000',
      red: '&H000000FF',
      green: '&H0000FF00',
      blue: '&H00FF0000',
      yellow: '&H0000FFFF',
      cyan: '&H00FFFF00',
      magenta: '&H00FF00FF',
    };

    return colors[color.toLowerCase()] || colors.white;
  }
}
