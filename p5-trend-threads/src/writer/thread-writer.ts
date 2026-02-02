import { generateJSON, generateCompletion } from '../lib/openai.js';
import { config } from '../config/index.js';
import { 
  ResearchResult, 
  Thread, 
  Tweet, 
  ThreadTemplate,
  ThreadStatus 
} from '../types/index.js';
import { getTemplate, selectBestTemplate, TEMPLATES } from './templates.js';
import { randomUUID } from 'crypto';

interface GeneratedTweets {
  tweets: string[];
}

const THREAD_WRITER_SYSTEM_PROMPT = `You are an expert Twitter thread writer with millions of followers. You know how to craft viral threads that get massive engagement.

Your threads should:
1. Start with an irresistible hook that stops the scroll
2. Deliver value in every single tweet
3. Use short paragraphs and line breaks for readability
4. Include strategic emoji use (not overdone)
5. Build anticipation throughout the thread
6. End with a clear call-to-action

Rules:
- Each tweet MUST be under 280 characters
- Use thread numbering only when necessary (X/N format)
- Make each tweet standalone valuable but connected to the thread
- Use power words: "secret", "truth", "nobody talks about", "game-changer"
- Create curiosity gaps between tweets
- Write in a conversational, authentic voice`;

export class ThreadWriter {
  /**
   * Generate a complete thread from research
   */
  async writeThread(
    research: ResearchResult,
    options?: {
      template?: ThreadTemplate;
      length?: number;
      customHook?: string;
    }
  ): Promise<Thread> {
    const template = options?.template || 
      selectBestTemplate(research.trend.category, research.trend.score);
    
    const templateConfig = getTemplate(template);
    const targetLength = options?.length || config.thread.defaultLength;
    const actualLength = Math.min(
      Math.max(targetLength, templateConfig.minTweets),
      templateConfig.maxTweets
    );

    // Select a random hook template
    const hookTemplate = options?.customHook || 
      templateConfig.hooks[Math.floor(Math.random() * templateConfig.hooks.length)];

    // Select a random CTA
    const ctaTemplate = templateConfig.callToActions[
      Math.floor(Math.random() * templateConfig.callToActions.length)
    ];

    const tweets = await this.generateTweets(
      research,
      template,
      hookTemplate,
      ctaTemplate,
      actualLength
    );

    const thread: Thread = {
      id: randomUUID(),
      trend: research.trend,
      research,
      tweets,
      hook: tweets[0]?.content || '',
      callToAction: tweets[tweets.length - 1]?.content || '',
      totalTweets: tweets.length,
      estimatedEngagement: this.estimateEngagement(research.trend.score, template),
      createdAt: new Date(),
      status: 'ready' as ThreadStatus,
    };

    return thread;
  }

  /**
   * Generate individual tweets for the thread
   */
  private async generateTweets(
    research: ResearchResult,
    template: ThreadTemplate,
    hookTemplate: string,
    ctaTemplate: string,
    targetLength: number
  ): Promise<Tweet[]> {
    const userPrompt = `Write a ${targetLength}-tweet Twitter thread about: "${research.trend.title}"

TEMPLATE: ${template}
HOOK STYLE: ${hookTemplate.replace('{topic}', research.trend.title)}
CTA STYLE: ${ctaTemplate}

RESEARCH DATA:
Summary: ${research.summary}
Key Points: ${research.keyPoints.join('\n- ')}
Context: ${research.context}
Viral Angle: ${research.viralAngle}
Target Audience: ${research.targetAudience}

${config.thread.includeEmojis ? 'Use emojis strategically (not every tweet).' : 'Minimize emoji use.'}
${config.thread.includeHashtags ? 'Include 1-2 relevant hashtags in the last tweet.' : 'No hashtags.'}

CRITICAL RULES:
- EACH tweet MUST be under 280 characters
- The first tweet is the hook - make it IRRESISTIBLE
- The last tweet is the CTA
- Every tweet should provide value
- Create curiosity to read the next tweet
- Use line breaks for readability

Return a JSON object with exactly ${targetLength} tweets:
{
  "tweets": [
    "First tweet (hook) - under 280 chars",
    "Second tweet - under 280 chars",
    ...
    "Last tweet (CTA) - under 280 chars"
  ]
}`;

    const response = await generateJSON<GeneratedTweets>(
      THREAD_WRITER_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.8 }
    );

    // Validate and format tweets
    const tweets: Tweet[] = response.tweets.map((content, index) => {
      // Truncate if over 280 (shouldn't happen but safety check)
      const truncatedContent = content.length > 280 
        ? content.substring(0, 277) + '...' 
        : content;

      return {
        content: truncatedContent,
        characterCount: truncatedContent.length,
        position: index + 1,
      };
    });

    return tweets;
  }

  /**
   * Rewrite a specific tweet in the thread
   */
  async rewriteTweet(
    thread: Thread,
    tweetPosition: number,
    instruction?: string
  ): Promise<Tweet> {
    const originalTweet = thread.tweets.find(t => t.position === tweetPosition);
    if (!originalTweet) {
      throw new Error(`Tweet at position ${tweetPosition} not found`);
    }

    const context = thread.tweets
      .filter(t => Math.abs(t.position - tweetPosition) <= 1)
      .map(t => `[${t.position}] ${t.content}`)
      .join('\n\n');

    const userPrompt = `Rewrite tweet #${tweetPosition} in this thread about "${thread.trend.title}":

CURRENT TWEET:
${originalTweet.content}

CONTEXT (surrounding tweets):
${context}

${instruction ? `INSTRUCTION: ${instruction}` : 'Make it more engaging and viral-worthy.'}

Rules:
- Must be under 280 characters
- Must flow naturally with surrounding tweets
- Must be more engaging than the original

Return ONLY the new tweet text, no JSON.`;

    const newContent = await generateCompletion(
      THREAD_WRITER_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.9 }
    );

    const truncatedContent = newContent.length > 280 
      ? newContent.substring(0, 277) + '...' 
      : newContent;

    return {
      content: truncatedContent,
      characterCount: truncatedContent.length,
      position: tweetPosition,
    };
  }

  /**
   * Generate alternative hooks for A/B testing
   */
  async generateAlternativeHooks(
    research: ResearchResult,
    count: number = 3
  ): Promise<string[]> {
    const userPrompt = `Generate ${count} different hook tweets for a thread about "${research.trend.title}".

Research summary: ${research.summary}
Viral angle: ${research.viralAngle}

Each hook should:
- Be under 280 characters
- Stop the scroll immediately
- Create massive curiosity
- Use a different style (breaking news, question, bold claim, story opener, etc.)

Return JSON:
{
  "hooks": ["hook1", "hook2", "hook3"]
}`;

    const response = await generateJSON<{ hooks: string[] }>(
      THREAD_WRITER_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.9 }
    );

    return response.hooks.map(h => 
      h.length > 280 ? h.substring(0, 277) + '...' : h
    );
  }

  /**
   * Estimate engagement based on score and template
   */
  private estimateEngagement(
    score: number,
    template: ThreadTemplate
  ): 'low' | 'medium' | 'high' {
    // High-engagement templates
    const highEngagementTemplates: ThreadTemplate[] = [
      'breaking_news',
      'contrarian',
      'hot_take',
    ];

    // Medium-engagement templates
    const mediumEngagementTemplates: ThreadTemplate[] = [
      'story',
      'listicle',
      'prediction',
    ];

    let templateBonus = 0;
    if (highEngagementTemplates.includes(template)) templateBonus = 15;
    else if (mediumEngagementTemplates.includes(template)) templateBonus = 10;

    const adjustedScore = score + templateBonus;

    if (adjustedScore >= 80) return 'high';
    if (adjustedScore >= 50) return 'medium';
    return 'low';
  }

  /**
   * Format thread for display/copy
   */
  formatForDisplay(thread: Thread): string {
    const separator = '\n\n---\n\n';
    
    const header = `📝 THREAD: ${thread.trend.title}
📊 Engagement estimate: ${thread.estimatedEngagement}
🎯 Template: ${thread.tweets.length} tweets
📅 Created: ${thread.createdAt.toISOString()}`;

    const tweets = thread.tweets
      .map(t => `[${t.position}/${thread.totalTweets}] (${t.characterCount}/280)\n${t.content}`)
      .join(separator);

    return `${header}\n\n${'='.repeat(50)}\n\n${tweets}`;
  }

  /**
   * Export thread as JSON
   */
  exportAsJSON(thread: Thread): string {
    return JSON.stringify(thread, null, 2);
  }

  /**
   * Get all available templates
   */
  getAvailableTemplates(): ThreadTemplate[] {
    return Object.keys(TEMPLATES) as ThreadTemplate[];
  }
}

export const threadWriter = new ThreadWriter();
