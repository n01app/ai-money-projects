import OpenAI from 'openai';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { Fact, Script, ScriptGenerationOptions } from '../types/index.js';
import { logger, retry, estimateReadingDuration } from '../utils/index.js';

// OpenAI client
const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
});

// Schema for script validation
const scriptResponseSchema = z.object({
  hook: z.string().min(5).max(100),
  body: z.string().min(20).max(600),
  callToAction: z.string().max(150).optional(),
  visualSuggestions: z.array(z.string()).optional(),
});

/**
 * System prompt templates for different script styles
 */
const STYLE_PROMPTS = {
  casual: `You are a friendly, enthusiastic content creator for TikTok and YouTube Shorts.
Your style is casual, conversational, and engaging - like talking to a friend.
Use simple language and relatable comparisons.
Avoid formal or academic tone.`,

  educational: `You are an educational content creator who makes learning fun.
Your style is clear, informative, and slightly more formal but still engaging.
Focus on explaining the "why" behind facts.
Use analogies to help viewers understand complex concepts.`,

  dramatic: `You are a dramatic storyteller creating viral content.
Your style is intense, suspenseful, and attention-grabbing.
Use power words and create a sense of wonder.
Build up to the reveal for maximum impact.`,
};

/**
 * Creates the user prompt for script generation
 */
function createScriptPrompt(
  fact: Fact,
  options: ScriptGenerationOptions
): string {
  const { style = 'casual', includeCallToAction = true, targetDuration = 30 } = options;

  const wordTarget = Math.floor((targetDuration / 60) * 150); // ~150 words per minute

  return `Create an engaging video script for this fact:

FACT: "${fact.fact}"
CATEGORY: ${fact.category}
TARGET DURATION: ~${targetDuration} seconds (~${wordTarget} words)

Create a script with these parts:

1. HOOK (first 3 seconds): 
   - Must grab attention immediately
   - Use phrases like "Did you know...", "This will blow your mind...", "Scientists discovered..."
   - Create curiosity or surprise

2. BODY (main content):
   - Deliver the fact in an engaging way
   - Add context or comparisons to make it relatable
   - Keep it punchy and visual
   - Use short sentences for better TikTok pacing

${
  includeCallToAction
    ? `3. CALL TO ACTION:
   - Encourage engagement (follow, like, comment)
   - Ask a question to boost comments
   - Tease more content`
    : ''
}

Also suggest 2-3 visual ideas that would work well with this script.

Return as JSON:
{
  "hook": "The attention-grabbing opening",
  "body": "The main script content",
  ${includeCallToAction ? '"callToAction": "The closing CTA",' : ''}
  "visualSuggestions": ["visual idea 1", "visual idea 2"]
}`;
}

/**
 * ScriptWriter - Transforms facts into engaging video scripts
 */
export class ScriptWriter {
  private model: string = 'gpt-4-turbo-preview';

  /**
   * Generates a script from a fact
   */
  async generateScript(
    fact: Fact,
    options: ScriptGenerationOptions = {}
  ): Promise<Script> {
    const { style = 'casual' } = options;

    logger.info(`Generating ${style} script for fact: ${fact.id}`);

    const response = await retry(
      async () => {
        const completion = await openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: STYLE_PROMPTS[style] },
            { role: 'user', content: createScriptPrompt(fact, options) },
          ],
          temperature: 0.8,
          max_tokens: 1000,
          response_format: { type: 'json_object' },
        });

        const content = completion.choices[0]?.message?.content;
        if (!content) {
          throw new Error('Empty response from OpenAI');
        }

        return content;
      },
      {
        maxAttempts: 3,
        onRetry: (error, attempt) => {
          logger.warn(`Retry attempt ${attempt}: ${error.message}`);
        },
      }
    );

    // Parse and validate
    const parsed = JSON.parse(response);
    const validated = scriptResponseSchema.parse(parsed);

    // Build full script
    const fullScript = [
      validated.hook,
      validated.body,
      validated.callToAction,
    ]
      .filter(Boolean)
      .join('\n\n');

    const wordCount = fullScript.split(/\s+/).length;
    const duration = estimateReadingDuration(fullScript);

    const script: Script = {
      id: uuidv4(),
      factId: fact.id,
      hook: validated.hook,
      body: validated.body,
      callToAction: validated.callToAction,
      fullScript,
      duration,
      wordCount,
      createdAt: new Date().toISOString(),
    };

    logger.info(
      `Generated script: ${wordCount} words, ~${Math.round(duration)}s duration`
    );

    return script;
  }

  /**
   * Generates multiple script variations for A/B testing
   */
  async generateVariations(
    fact: Fact,
    count: number = 3
  ): Promise<Script[]> {
    const styles: ('casual' | 'educational' | 'dramatic')[] = [
      'casual',
      'educational',
      'dramatic',
    ];
    const scripts: Script[] = [];

    for (let i = 0; i < Math.min(count, styles.length); i++) {
      try {
        const script = await this.generateScript(fact, { style: styles[i] });
        scripts.push(script);
        
        // Small delay between requests
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        logger.error(`Failed to generate ${styles[i]} variation`, error as Error);
      }
    }

    return scripts;
  }

  /**
   * Optimizes an existing script for better engagement
   */
  async optimizeScript(script: Script): Promise<Script> {
    const prompt = `Optimize this video script for maximum engagement on TikTok/YouTube Shorts:

CURRENT SCRIPT:
Hook: "${script.hook}"
Body: "${script.body}"
CTA: "${script.callToAction || 'None'}"

Improve by:
1. Making the hook more attention-grabbing (first 3 seconds are crucial)
2. Adding power words and emotional triggers
3. Improving pacing with shorter sentences
4. Adding a pattern interrupt if script is longer than 20 seconds
5. Making the CTA more compelling

Return JSON:
{
  "hook": "Improved hook",
  "body": "Improved body",
  "callToAction": "Improved CTA",
  "improvements": ["list of changes made"]
}`;

    const response = await openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content:
            'You are a viral content expert who has studied millions of successful short-form videos.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 1000,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    const parsed = JSON.parse(content);

    const fullScript = [parsed.hook, parsed.body, parsed.callToAction]
      .filter(Boolean)
      .join('\n\n');

    return {
      ...script,
      hook: parsed.hook,
      body: parsed.body,
      callToAction: parsed.callToAction,
      fullScript,
      wordCount: fullScript.split(/\s+/).length,
      duration: estimateReadingDuration(fullScript),
    };
  }

  /**
   * Generates hashtags for the script/fact
   */
  async generateHashtags(
    fact: Fact,
    script: Script,
    platform: 'tiktok' | 'youtube' | 'instagram' = 'tiktok'
  ): Promise<string[]> {
    const prompt = `Generate viral hashtags for this ${platform} video:

CATEGORY: ${fact.category}
FACT: "${fact.fact}"
TAGS: ${fact.tags.join(', ')}

Requirements:
- Mix of broad reach hashtags (millions of views) and niche hashtags
- Include trending hashtags when relevant
- ${platform === 'tiktok' ? 'Max 5-7 hashtags' : 'Max 15-20 hashtags'}
- Include category-specific hashtags
- Include general educational/fact hashtags

Return JSON:
{
  "hashtags": ["#hashtag1", "#hashtag2", ...]
}`;

    const response = await openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: `You are a ${platform} growth expert who understands hashtag strategy.`,
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.6,
      max_tokens: 300,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    const parsed = JSON.parse(content);
    return parsed.hashtags || [];
  }

  /**
   * Generates a title/caption for the video
   */
  async generateTitle(fact: Fact, script: Script): Promise<string> {
    const prompt = `Create a viral video title/caption for this content:

HOOK: "${script.hook}"
CATEGORY: ${fact.category}

Requirements:
- Under 100 characters
- Creates curiosity
- Uses power words
- Suitable for TikTok/YouTube Shorts

Return JSON:
{
  "title": "The viral title here"
}`;

    const response = await openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content: 'You are a viral content title expert.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.8,
      max_tokens: 150,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    const parsed = JSON.parse(content);
    return parsed.title;
  }
}

// Singleton instance
let writerInstance: ScriptWriter | null = null;

/**
 * Gets the singleton script writer instance
 */
export function getScriptWriter(): ScriptWriter {
  if (!writerInstance) {
    writerInstance = new ScriptWriter();
  }
  return writerInstance;
}

export default ScriptWriter;
