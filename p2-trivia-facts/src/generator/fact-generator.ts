import OpenAI from 'openai';
import { z } from 'zod';
import { config, CATEGORIES, Category } from '../config/index.js';
import { Fact, FactGenerationOptions } from '../types/index.js';
import { logger, retry } from '../utils/index.js';
import { getDatabase } from '../database/index.js';
import { v4 as uuidv4 } from 'uuid';

// OpenAI client
const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
});

// Schema for GPT-4 response validation
const generatedFactSchema = z.object({
  fact: z.string().min(20).max(500),
  source: z.string().optional(),
  tags: z.array(z.string()).min(1).max(5),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

const generatedFactsResponseSchema = z.object({
  facts: z.array(generatedFactSchema),
});

type GeneratedFact = z.infer<typeof generatedFactSchema>;

/**
 * System prompt for fact generation
 */
const SYSTEM_PROMPT = `You are an expert fact researcher and writer for educational content. 
Your task is to generate fascinating, accurate "Did You Know" facts that are:

1. ACCURATE - Facts must be scientifically accurate and verifiable
2. ENGAGING - Facts should be surprising, counterintuitive, or mind-blowing
3. CONCISE - Each fact should be 1-3 sentences (max 500 characters)
4. UNIQUE - Avoid common facts that everyone already knows
5. VISUAL - Facts that can be illustrated with images/videos work best

For each fact, provide:
- The fact itself (clear, engaging text)
- A credible source (scientific journal, institution, or authoritative website)
- 2-4 relevant tags
- Difficulty level (easy/medium/hard based on concept complexity)

Return ONLY valid JSON with no markdown formatting.`;

/**
 * Generates a user prompt based on options
 */
function createUserPrompt(options: FactGenerationOptions): string {
  const { category, count = 5, difficulty, excludeIds } = options;

  let prompt = `Generate ${count} unique and fascinating "Did You Know" facts about ${category}.\n\n`;

  if (difficulty) {
    prompt += `Focus on ${difficulty} difficulty level facts.\n`;
  }

  prompt += `
Requirements:
- Facts should be surprising and engaging
- Suitable for short-form video content (TikTok/YouTube Shorts)
- Each fact should stand alone and be understandable without context
- Avoid controversial or sensitive topics
- Focus on positive, educational content

Return as JSON in this exact format:
{
  "facts": [
    {
      "fact": "The actual fact text here",
      "source": "Source name or URL",
      "tags": ["tag1", "tag2"],
      "difficulty": "easy|medium|hard"
    }
  ]
}`;

  return prompt;
}

/**
 * FactGenerator - Generates new facts using GPT-4
 */
export class FactGenerator {
  private model: string = 'gpt-4-turbo-preview';

  /**
   * Generates new facts based on options
   */
  async generateFacts(options: FactGenerationOptions): Promise<Fact[]> {
    const { category, count = 5 } = options;

    logger.info(`Generating ${count} facts for category: ${category}`);

    const response = await retry(
      async () => {
        const completion = await openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: createUserPrompt(options) },
          ],
          temperature: 0.8,
          max_tokens: 2000,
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

    // Parse and validate the response
    const parsed = JSON.parse(response);
    const validated = generatedFactsResponseSchema.parse(parsed);

    // Transform to Fact objects
    const facts: Fact[] = validated.facts.map((gf) => ({
      id: uuidv4(),
      category,
      fact: gf.fact,
      source: gf.source,
      tags: gf.tags,
      difficulty: gf.difficulty,
      isVerified: false,
      createdAt: new Date().toISOString(),
      usageCount: 0,
    }));

    logger.info(`Generated ${facts.length} facts successfully`);
    return facts;
  }

  /**
   * Generates facts and saves them to the database
   */
  async generateAndSave(options: FactGenerationOptions): Promise<Fact[]> {
    const facts = await this.generateFacts(options);
    const db = await getDatabase();

    const savedFacts = await db.addFacts(
      facts.map((f) => ({
        category: f.category,
        fact: f.fact,
        source: f.source,
        tags: f.tags,
        difficulty: f.difficulty,
        isVerified: f.isVerified,
      }))
    );

    logger.info(`Saved ${savedFacts.length} facts to database`);
    return savedFacts;
  }

  /**
   * Generates facts for all categories
   */
  async generateForAllCategories(
    countPerCategory: number = 5
  ): Promise<Map<Category, Fact[]>> {
    const results = new Map<Category, Fact[]>();

    for (const category of CATEGORIES) {
      try {
        const facts = await this.generateAndSave({
          category,
          count: countPerCategory,
        });
        results.set(category, facts);

        // Small delay to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 1000));
      } catch (error) {
        logger.error(`Failed to generate facts for ${category}`, error as Error);
        results.set(category, []);
      }
    }

    return results;
  }

  /**
   * Improves an existing fact with GPT-4
   */
  async improveFact(fact: Fact): Promise<Fact> {
    const prompt = `Improve this "Did You Know" fact to make it more engaging and viral-worthy.

Original fact: "${fact.fact}"
Category: ${fact.category}

Requirements:
- Keep the core information accurate
- Make it more surprising or counterintuitive
- Optimize for short-form video (TikTok/YouTube Shorts)
- Keep it under 500 characters

Return JSON:
{
  "fact": "The improved fact text",
  "tags": ["updated", "tags"]
}`;

    const response = await openai.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 500,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    const parsed = JSON.parse(content);

    return {
      ...fact,
      fact: parsed.fact || fact.fact,
      tags: parsed.tags || fact.tags,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Verifies a fact using GPT-4
   */
  async verifyFact(fact: Fact): Promise<{ isValid: boolean; notes: string }> {
    const prompt = `Verify the accuracy of this fact:

"${fact.fact}"

Source cited: ${fact.source || 'None provided'}

Analyze:
1. Is this fact accurate and verifiable?
2. Is the claim exaggerated or misleading?
3. Any corrections needed?

Return JSON:
{
  "isValid": true/false,
  "confidence": 0-100,
  "notes": "Brief explanation",
  "suggestedCorrection": "If invalid, provide corrected version"
}`;

    const response = await openai.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content:
            'You are a fact-checker with expertise in science, history, and trivia.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.3,
      max_tokens: 500,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI');
    }

    const result = JSON.parse(content);

    return {
      isValid: result.isValid && result.confidence >= 70,
      notes: result.notes,
    };
  }
}

// Singleton instance
let generatorInstance: FactGenerator | null = null;

/**
 * Gets the singleton generator instance
 */
export function getFactGenerator(): FactGenerator {
  if (!generatorInstance) {
    generatorInstance = new FactGenerator();
  }
  return generatorInstance;
}

export default FactGenerator;
