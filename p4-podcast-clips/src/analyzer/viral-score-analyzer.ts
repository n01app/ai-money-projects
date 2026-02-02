// ============================================
// P4: Podcast Clip Factory - Viral Score Analyzer
// ============================================

import OpenAI from 'openai';
import { z } from 'zod';
import type { 
  ViralScore, 
  ViralFactors, 
  ClipCandidate,
  TranscriptSegment 
} from '../types/index.js';
import { config } from '../config/index.js';
import { logger, retry, sleep } from '../utils/index.js';

// Zod schema for GPT response validation
const viralFactorsSchema = z.object({
  emotionIntensity: z.number().min(0).max(10),
  questionAsked: z.boolean(),
  controversialStatement: z.boolean(),
  personalStory: z.boolean(),
  reactionMoment: z.boolean(),
  hookStrength: z.number().min(0).max(10),
  quotability: z.number().min(0).max(10),
  relatability: z.number().min(0).max(10),
  uniqueInsight: z.boolean(),
  callToAction: z.boolean(),
});

const viralScoreSchema = z.object({
  overall: z.number().min(0).max(10),
  factors: viralFactorsSchema,
  reasoning: z.string(),
  suggestedCaption: z.string().optional(),
  suggestedHashtags: z.array(z.string()).optional(),
});

const VIRAL_SCORE_PROMPT = `You are an expert social media content analyst specializing in identifying viral podcast moments.

Analyze the following podcast clip transcript and rate its viral potential.

## Scoring Criteria (0-10 scale)

### emotionIntensity (0-10)
- 0-3: Neutral, factual, no emotion
- 4-6: Moderate emotion, some passion
- 7-10: Strong emotion, outrage, excitement, vulnerability

### hookStrength (0-10) - Focus on the FIRST 3 seconds
- 0-3: Weak opening, no intrigue
- 4-6: Decent opening, somewhat interesting
- 7-10: Immediately grabs attention, "wait what?" moment

### quotability (0-10)
- 0-3: Hard to quote, complex language
- 4-6: Some quotable phrases
- 7-10: Sound bite ready, tweetable one-liners

### relatability (0-10)
- 0-3: Niche, specific to small audience
- 4-6: Relatable to some groups
- 7-10: Universal human experience, everyone gets it

## Boolean Factors
- questionAsked: Does the speaker ask a thought-provoking question?
- controversialStatement: Is there a hot take or contrarian view?
- personalStory: Is this a personal anecdote or confession?
- reactionMoment: Is there a laugh, gasp, or strong reaction?
- uniqueInsight: Is there novel information or perspective?
- callToAction: Does it prompt viewers to comment/share?

## Response Format
Return a JSON object with this exact structure:
{
  "overall": <0-10>,
  "factors": {
    "emotionIntensity": <0-10>,
    "questionAsked": <boolean>,
    "controversialStatement": <boolean>,
    "personalStory": <boolean>,
    "reactionMoment": <boolean>,
    "hookStrength": <0-10>,
    "quotability": <0-10>,
    "relatability": <0-10>,
    "uniqueInsight": <boolean>,
    "callToAction": <boolean>
  },
  "reasoning": "<2-3 sentences explaining the score>",
  "suggestedCaption": "<optional: viral-worthy caption for this clip>",
  "suggestedHashtags": ["<optional: relevant hashtags>"]
}

## Clip Transcript:
`;

export class ViralScoreAnalyzer {
  private openai: OpenAI;
  private model: string;
  private requestCount = 0;
  private lastRequestTime = 0;
  private minRequestInterval = 200; // ms between requests

  constructor(options: {
    apiKey?: string;
    model?: string;
  } = {}) {
    this.openai = new OpenAI({
      apiKey: options.apiKey || config.openai.apiKey,
    });
    this.model = options.model || config.openai.gptModel;
  }

  /**
   * Analyze a single clip for viral potential
   */
  async analyzeClip(candidate: ClipCandidate): Promise<ViralScore> {
    // Rate limiting
    await this.waitForRateLimit();

    logger.debug(`Analyzing clip: ${candidate.id} (${candidate.duration.toFixed(1)}s)`);

    const prompt = VIRAL_SCORE_PROMPT + candidate.text;

    try {
      const response = await retry(
        () => this.callGPT(prompt),
        3,
        1000
      );

      const viralScore = this.parseResponse(response);
      
      logger.debug(
        `Clip ${candidate.id}: Score ${viralScore.overall}/10 - ${viralScore.reasoning.slice(0, 50)}...`
      );

      return viralScore;
    } catch (error) {
      logger.error(`Failed to analyze clip ${candidate.id}: ${(error as Error).message}`);
      
      // Return a default low score on failure
      return this.getDefaultScore('Analysis failed: ' + (error as Error).message);
    }
  }

  /**
   * Analyze multiple clips with batching
   */
  async analyzeClips(
    candidates: ClipCandidate[],
    options: {
      concurrency?: number;
      onProgress?: (completed: number, total: number) => void;
    } = {}
  ): Promise<Map<string, ViralScore>> {
    const { concurrency = 3, onProgress } = options;
    const results = new Map<string, ViralScore>();

    logger.info(`Analyzing ${candidates.length} clip candidates...`);

    // Process in batches for rate limiting
    for (let i = 0; i < candidates.length; i += concurrency) {
      const batch = candidates.slice(i, i + concurrency);
      
      const batchResults = await Promise.all(
        batch.map(async (candidate) => {
          const score = await this.analyzeClip(candidate);
          return { id: candidate.id, score };
        })
      );

      for (const { id, score } of batchResults) {
        results.set(id, score);
      }

      if (onProgress) {
        onProgress(Math.min(i + concurrency, candidates.length), candidates.length);
      }
    }

    return results;
  }

  /**
   * Quick pre-filter using local heuristics before GPT analysis
   */
  preFilterCandidate(candidate: ClipCandidate): {
    shouldAnalyze: boolean;
    quickScore: number;
    reasons: string[];
  } {
    const reasons: string[] = [];
    let quickScore = 5; // Baseline

    const text = candidate.text.toLowerCase();
    const firstFewWords = text.split(' ').slice(0, 10).join(' ');

    // Positive signals
    if (text.includes('?')) {
      quickScore += 1;
      reasons.push('Contains question');
    }

    if (text.match(/\b(i|my|me|we)\b/i)) {
      quickScore += 0.5;
      reasons.push('Personal language');
    }

    if (text.match(/\b(never|always|most|best|worst|only)\b/i)) {
      quickScore += 0.5;
      reasons.push('Strong absolute statements');
    }

    if (text.match(/\b(secret|truth|actually|honestly|real talk)\b/i)) {
      quickScore += 1;
      reasons.push('Revelation language');
    }

    if (text.match(/\b(crazy|insane|unbelievable|shocking)\b/i)) {
      quickScore += 1;
      reasons.push('Emotional language');
    }

    // Hook strength heuristics (first 10 words)
    if (firstFewWords.match(/\b(here's|let me|want to know|the truth)\b/i)) {
      quickScore += 1;
      reasons.push('Strong hook opener');
    }

    // Negative signals
    if (text.match(/\b(um|uh|like|you know)\b/g)?.length || 0 > 5) {
      quickScore -= 1;
      reasons.push('Many filler words');
    }

    if (candidate.duration < 20) {
      quickScore -= 0.5;
      reasons.push('Very short clip');
    }

    // Decision
    const shouldAnalyze = quickScore >= 4;

    return {
      shouldAnalyze,
      quickScore: Math.max(0, Math.min(10, quickScore)),
      reasons,
    };
  }

  /**
   * Calculate composite score with weighted factors
   */
  calculateWeightedScore(factors: ViralFactors): number {
    const weights = {
      emotionIntensity: 0.15,
      hookStrength: 0.20,
      quotability: 0.15,
      relatability: 0.15,
      questionAsked: 0.05,
      controversialStatement: 0.10,
      personalStory: 0.05,
      reactionMoment: 0.05,
      uniqueInsight: 0.05,
      callToAction: 0.05,
    };

    let score = 0;

    // Numeric factors
    score += factors.emotionIntensity * weights.emotionIntensity;
    score += factors.hookStrength * weights.hookStrength;
    score += factors.quotability * weights.quotability;
    score += factors.relatability * weights.relatability;

    // Boolean factors (converted to 10 or 0)
    score += (factors.questionAsked ? 10 : 0) * weights.questionAsked;
    score += (factors.controversialStatement ? 10 : 0) * weights.controversialStatement;
    score += (factors.personalStory ? 10 : 0) * weights.personalStory;
    score += (factors.reactionMoment ? 10 : 0) * weights.reactionMoment;
    score += (factors.uniqueInsight ? 10 : 0) * weights.uniqueInsight;
    score += (factors.callToAction ? 10 : 0) * weights.callToAction;

    return Math.round(score * 10) / 10;
  }

  private async callGPT(prompt: string): Promise<string> {
    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: 'You are a viral content expert. Always respond with valid JSON only.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.3,
      max_tokens: 1000,
      response_format: { type: 'json_object' },
    });

    this.requestCount++;
    this.lastRequestTime = Date.now();

    return response.choices[0]?.message?.content || '{}';
  }

  private parseResponse(response: string): ViralScore {
    try {
      const data = JSON.parse(response);
      const validated = viralScoreSchema.parse(data);
      return validated;
    } catch (error) {
      logger.warn(`Failed to parse GPT response: ${(error as Error).message}`);
      
      // Try to extract partial data
      try {
        const partial = JSON.parse(response);
        return {
          overall: partial.overall || 5,
          factors: {
            emotionIntensity: partial.factors?.emotionIntensity || 5,
            questionAsked: partial.factors?.questionAsked || false,
            controversialStatement: partial.factors?.controversialStatement || false,
            personalStory: partial.factors?.personalStory || false,
            reactionMoment: partial.factors?.reactionMoment || false,
            hookStrength: partial.factors?.hookStrength || 5,
            quotability: partial.factors?.quotability || 5,
            relatability: partial.factors?.relatability || 5,
            uniqueInsight: partial.factors?.uniqueInsight || false,
            callToAction: partial.factors?.callToAction || false,
          },
          reasoning: partial.reasoning || 'Partial analysis',
          suggestedCaption: partial.suggestedCaption,
          suggestedHashtags: partial.suggestedHashtags,
        };
      } catch {
        return this.getDefaultScore('Failed to parse response');
      }
    }
  }

  private getDefaultScore(reasoning: string): ViralScore {
    return {
      overall: 5,
      factors: {
        emotionIntensity: 5,
        questionAsked: false,
        controversialStatement: false,
        personalStory: false,
        reactionMoment: false,
        hookStrength: 5,
        quotability: 5,
        relatability: 5,
        uniqueInsight: false,
        callToAction: false,
      },
      reasoning,
    };
  }

  private async waitForRateLimit(): Promise<void> {
    const timeSinceLastRequest = Date.now() - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.minRequestInterval) {
      await sleep(this.minRequestInterval - timeSinceLastRequest);
    }
  }
}
