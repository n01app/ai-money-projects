import OpenAI from 'openai';
import { nanoid } from 'nanoid';
import { config, getTempPath } from '../config/index.js';
import { logger, logStep, logSuccess } from '../utils/logger.js';
import { writeJson, formatDuration } from '../utils/fs.js';
import type {
  Transcription,
  TranscriptSegment,
  ClipSuggestion,
  AnalysisResult,
  Platform,
  ProcessingOptions,
} from '../types/index.js';

const CLIP_FINDER_PROMPT = `You are an expert viral content analyzer specializing in identifying the most engaging moments from long-form video content for short-form platforms.

Your task is to analyze the transcript and identify the BEST clips that would perform well as short-form content (15-60 seconds).

For each clip, look for:
1. **Strong hooks** - First 3 seconds must grab attention
2. **Complete thoughts** - Don't cut mid-sentence or mid-story
3. **Emotional peaks** - Funny moments, surprising revelations, controversial takes
4. **Educational nuggets** - Quick tips, facts, insights
5. **Quotable moments** - Memorable one-liners, wisdom
6. **Story arcs** - Mini-stories with setup and payoff

AVOID:
- Segments that require previous context to understand
- Low-energy or filler content
- Incomplete thoughts or stories
- Technical jargon without explanation
- Content that's too niche for general audience

Return EXACTLY this JSON format:
{
  "clips": [
    {
      "startTime": <start in seconds>,
      "endTime": <end in seconds>,
      "title": "<catchy title for the clip>",
      "hook": "<the exact text for the first 3 seconds that grabs attention>",
      "transcript": "<full transcript of the clip>",
      "viralScore": <0-100 score based on viral potential>,
      "engagementFactors": ["<factor1>", "<factor2>"],
      "suggestedPlatforms": ["youtube_shorts", "tiktok", "instagram_reels", "linkedin"],
      "hashtags": ["#hashtag1", "#hashtag2"],
      "category": "<category like: comedy, education, motivation, story, tips, news>"
    }
  ]
}

Rules:
- Find at least {{minClips}} clips, up to {{maxClips}} clips
- Each clip should be {{minDuration}}-{{maxDuration}} seconds
- Order clips by viralScore (highest first)
- Ensure clips don't overlap
- Use actual timestamps from the transcript`;

export class ClipFinder {
  private openai: OpenAI;
  private model: string;

  constructor() {
    this.openai = new OpenAI({
      apiKey: config.openai.apiKey,
    });
    this.model = config.openai.gptModel;
  }

  /**
   * Analyze transcript and find viral clip moments
   */
  async findClips(
    transcription: Transcription,
    options: ProcessingOptions
  ): Promise<AnalysisResult> {
    const startTime = Date.now();
    logStep('Clip Analysis', `Analyzing ${transcription.segments.length} segments for viral moments...`);

    // Prepare transcript with timestamps for GPT
    const formattedTranscript = this.formatTranscriptForAnalysis(transcription);

    // Build prompt
    const prompt = CLIP_FINDER_PROMPT
      .replace('{{minClips}}', Math.min(5, options.maxClips).toString())
      .replace('{{maxClips}}', options.maxClips.toString())
      .replace('{{minDuration}}', options.minClipDuration.toString())
      .replace('{{maxDuration}}', options.maxClipDuration.toString());

    // Call GPT-4 for analysis
    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: prompt,
        },
        {
          role: 'user',
          content: `Analyze this transcript and find the best clips:\n\n${formattedTranscript}`,
        },
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('No response from GPT-4');
    }

    // Parse response
    let parsedResponse: { clips: any[] };
    try {
      parsedResponse = JSON.parse(content);
    } catch (error) {
      logger.error('Failed to parse GPT response:', { content });
      throw new Error('Invalid JSON response from GPT-4');
    }

    // Convert to ClipSuggestion format
    const clips: ClipSuggestion[] = parsedResponse.clips.map((clip, index) => ({
      id: nanoid(8),
      startTime: clip.startTime,
      endTime: clip.endTime,
      duration: clip.endTime - clip.startTime,
      title: clip.title,
      hook: clip.hook,
      transcript: clip.transcript,
      viralScore: clip.viralScore,
      engagementFactors: clip.engagementFactors || [],
      suggestedPlatforms: this.validatePlatforms(clip.suggestedPlatforms),
      hashtags: clip.hashtags || [],
      category: clip.category || 'general',
    }));

    // Sort by viral score
    clips.sort((a, b) => b.viralScore - a.viralScore);

    // Validate and filter clips
    const validClips = this.validateClips(clips, transcription, options);

    const processingTime = Date.now() - startTime;

    const result: AnalysisResult = {
      videoId: transcription.videoId,
      clips: validClips,
      totalClipsFound: validClips.length,
      processingTime,
      model: this.model,
      createdAt: new Date().toISOString(),
    };

    // Save analysis to file
    const outputPath = getTempPath(transcription.videoId, 'analysis.json');
    await writeJson(outputPath, result);

    logSuccess(`Found ${validClips.length} viral clips (processed in ${processingTime}ms)`);

    // Log top clips
    for (const clip of validClips.slice(0, 5)) {
      logger.info(
        `  → ${clip.title} (${formatDuration(clip.startTime)}-${formatDuration(clip.endTime)}) - Score: ${clip.viralScore}`
      );
    }

    return result;
  }

  /**
   * Format transcript with timestamps for GPT analysis
   */
  private formatTranscriptForAnalysis(transcription: Transcription): string {
    const lines: string[] = [];

    for (const segment of transcription.segments) {
      const timestamp = `[${formatDuration(segment.start)}]`;
      lines.push(`${timestamp} ${segment.text}`);
    }

    return lines.join('\n');
  }

  /**
   * Validate platform names
   */
  private validatePlatforms(platforms: string[]): Platform[] {
    const validPlatforms: Platform[] = [
      'youtube_shorts',
      'tiktok',
      'instagram_reels',
      'linkedin',
    ];

    return platforms
      .map((p) => p.toLowerCase().replace(/\s+/g, '_') as Platform)
      .filter((p) => validPlatforms.includes(p));
  }

  /**
   * Validate and filter clips
   */
  private validateClips(
    clips: ClipSuggestion[],
    transcription: Transcription,
    options: ProcessingOptions
  ): ClipSuggestion[] {
    const validClips: ClipSuggestion[] = [];
    const videoDuration = transcription.duration;

    for (const clip of clips) {
      // Validate timestamps
      if (clip.startTime < 0 || clip.endTime > videoDuration) {
        logger.warn(`Skipping clip "${clip.title}" - invalid timestamps`);
        continue;
      }

      // Validate duration
      const duration = clip.endTime - clip.startTime;
      if (duration < options.minClipDuration || duration > options.maxClipDuration) {
        logger.warn(`Skipping clip "${clip.title}" - duration ${duration}s out of range`);
        continue;
      }

      // Check for overlap with existing clips
      const overlaps = validClips.some(
        (existing) =>
          (clip.startTime >= existing.startTime && clip.startTime < existing.endTime) ||
          (clip.endTime > existing.startTime && clip.endTime <= existing.endTime)
      );

      if (overlaps) {
        logger.warn(`Skipping clip "${clip.title}" - overlaps with existing clip`);
        continue;
      }

      // Enrich clip with actual transcript text
      clip.transcript = this.getTranscriptForTimeRange(
        transcription,
        clip.startTime,
        clip.endTime
      );

      validClips.push(clip);

      // Stop if we have enough clips
      if (validClips.length >= options.maxClips) {
        break;
      }
    }

    return validClips;
  }

  /**
   * Get transcript text for a specific time range
   */
  private getTranscriptForTimeRange(
    transcription: Transcription,
    startTime: number,
    endTime: number
  ): string {
    return transcription.segments
      .filter((s) => s.start >= startTime - 1 && s.end <= endTime + 1)
      .map((s) => s.text)
      .join(' ');
  }

  /**
   * Re-analyze specific clips with more detail
   */
  async enhanceClip(clip: ClipSuggestion): Promise<ClipSuggestion> {
    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: `You are a viral content expert. Enhance this clip suggestion with:
1. A more catchy, clickbait-style title
2. 5 trending hashtags
3. A suggested caption for social media
4. Engagement prediction

Return JSON format:
{
  "title": "...",
  "hashtags": ["...", "..."],
  "caption": "...",
  "engagementPrediction": "..."
}`,
        },
        {
          role: 'user',
          content: `Enhance this clip:\nTitle: ${clip.title}\nTranscript: ${clip.transcript}\nCategory: ${clip.category}`,
        },
      ],
      temperature: 0.8,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (content) {
      try {
        const enhanced = JSON.parse(content);
        return {
          ...clip,
          title: enhanced.title || clip.title,
          hashtags: enhanced.hashtags || clip.hashtags,
        };
      } catch {
        return clip;
      }
    }

    return clip;
  }
}

export const clipFinder = new ClipFinder();
