import { generateJSON } from '../lib/openai.js';
import { TrendWithScore, ResearchResult } from '../types/index.js';

interface ResearchResponse {
  summary: string;
  keyPoints: string[];
  context: string;
  forArguments: string[];
  againstArguments: string[];
  relatedTopics: string[];
  viralAngle: string;
  targetAudience: string;
}

const RESEARCH_SYSTEM_PROMPT = `You are an expert researcher and content strategist specializing in viral Twitter threads. Your job is to analyze trending topics and extract the most engaging, shareable insights.

When researching a trend, you should:
1. Identify the core story or news
2. Find unique angles that aren't being widely discussed
3. Extract facts that will surprise or intrigue people
4. Consider multiple perspectives (for and against)
5. Identify the emotional hook that makes this trend viral
6. Determine who would be most interested in this content

Always prioritize:
- Accuracy and factual information
- Unique insights over common knowledge
- Emotional resonance (curiosity, surprise, controversy)
- Practical value for the reader`;

export class TrendResearcher {
  /**
   * Research a trend and generate comprehensive analysis
   */
  async researchTrend(trend: TrendWithScore): Promise<ResearchResult> {
    const articleContext = trend.articles
      ?.map(a => `- ${a.title}${a.snippet ? `: ${a.snippet}` : ''}`)
      .join('\n') || 'No articles available';

    const relatedContext = trend.relatedQueries?.join(', ') || 'None';

    const userPrompt = `Research this trending topic for a viral Twitter thread:

TREND: ${trend.title}
CATEGORY: ${trend.category}
TRAFFIC: ${trend.traffic || 'Unknown'}
VELOCITY SCORE: ${trend.velocity.toFixed(1)}% growth
VIRAL SCORE: ${trend.score}/100

RELATED QUERIES:
${relatedContext}

RECENT ARTICLES:
${articleContext}

Provide a comprehensive research analysis in JSON format with these fields:
{
  "summary": "A 2-3 sentence summary of what this trend is about",
  "keyPoints": ["5-7 key facts or insights about this trend"],
  "context": "Background context that helps understand why this is trending",
  "forArguments": ["3-5 arguments or positive aspects"],
  "againstArguments": ["3-5 counter-arguments or criticisms"],
  "relatedTopics": ["5 related topics people might also be interested in"],
  "viralAngle": "The specific angle that makes this most shareable on Twitter",
  "targetAudience": "Who would be most interested in a thread about this"
}`;

    const research = await generateJSON<ResearchResponse>(
      RESEARCH_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.7 }
    );

    return {
      trend,
      summary: research.summary,
      keyPoints: research.keyPoints,
      context: research.context,
      opinions: {
        forArguments: research.forArguments,
        againstArguments: research.againstArguments,
      },
      relatedTopics: research.relatedTopics,
      sources: trend.articles?.map(a => a.url) || [],
      viralAngle: research.viralAngle,
      targetAudience: research.targetAudience,
      timestamp: new Date(),
    };
  }

  /**
   * Quick research for fast-moving trends
   */
  async quickResearch(trend: TrendWithScore): Promise<ResearchResult> {
    const userPrompt = `Quick research on trending topic: "${trend.title}"

Category: ${trend.category}
Related searches: ${trend.relatedQueries?.slice(0, 5).join(', ') || 'None'}

Provide a brief analysis in JSON format:
{
  "summary": "1-2 sentence summary",
  "keyPoints": ["3-4 quick facts"],
  "context": "Brief context",
  "forArguments": ["2-3 positive points"],
  "againstArguments": ["2-3 negative points"],
  "relatedTopics": ["3 related topics"],
  "viralAngle": "Best angle for Twitter",
  "targetAudience": "Target audience"
}`;

    const research = await generateJSON<ResearchResponse>(
      RESEARCH_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.8, maxTokens: 1500 }
    );

    return {
      trend,
      summary: research.summary,
      keyPoints: research.keyPoints,
      context: research.context,
      opinions: {
        forArguments: research.forArguments,
        againstArguments: research.againstArguments,
      },
      relatedTopics: research.relatedTopics,
      sources: trend.articles?.map(a => a.url) || [],
      viralAngle: research.viralAngle,
      targetAudience: research.targetAudience,
      timestamp: new Date(),
    };
  }

  /**
   * Deep dive research for complex topics
   */
  async deepResearch(trend: TrendWithScore): Promise<ResearchResult> {
    const articleContext = trend.articles
      ?.map(a => `Title: ${a.title}\nSource: ${a.source || 'Unknown'}\nSummary: ${a.snippet || 'No summary'}\nURL: ${a.url}`)
      .join('\n\n') || 'No articles available';

    const userPrompt = `Perform a deep-dive research on this trending topic for a comprehensive Twitter thread:

TREND: ${trend.title}
CATEGORY: ${trend.category}
TRAFFIC: ${trend.traffic || 'Unknown'}
VIRAL SCORE: ${trend.score}/100

RELATED SEARCHES:
${trend.relatedQueries?.join('\n') || 'None'}

NEWS COVERAGE:
${articleContext}

Provide an in-depth analysis in JSON format:
{
  "summary": "Comprehensive 3-4 sentence summary capturing the full picture",
  "keyPoints": ["8-10 detailed insights, facts, and analysis points"],
  "context": "Detailed background including historical context, key players, and why this matters now",
  "forArguments": ["5-7 well-researched supporting arguments"],
  "againstArguments": ["5-7 well-researched opposing viewpoints"],
  "relatedTopics": ["7-10 related topics for potential follow-up threads"],
  "viralAngle": "The most compelling angle that will drive engagement and shares",
  "targetAudience": "Detailed description of ideal audience demographics and interests"
}`;

    const research = await generateJSON<ResearchResponse>(
      RESEARCH_SYSTEM_PROMPT,
      userPrompt,
      { temperature: 0.6, maxTokens: 3000 }
    );

    return {
      trend,
      summary: research.summary,
      keyPoints: research.keyPoints,
      context: research.context,
      opinions: {
        forArguments: research.forArguments,
        againstArguments: research.againstArguments,
      },
      relatedTopics: research.relatedTopics,
      sources: trend.articles?.map(a => a.url) || [],
      viralAngle: research.viralAngle,
      targetAudience: research.targetAudience,
      timestamp: new Date(),
    };
  }

  /**
   * Generate a contrarian angle for the trend
   */
  async findContrarianAngle(trend: TrendWithScore): Promise<string> {
    const userPrompt = `For the trending topic "${trend.title}", provide a contrarian or unexpected perspective that would spark debate on Twitter.

The angle should be:
- Intellectually defensible (not just controversial for clicks)
- Thought-provoking
- Something most people haven't considered

Respond with ONLY the contrarian angle in 1-2 sentences, no JSON.`;

    const { generateCompletion } = await import('../lib/openai.js');
    return generateCompletion(
      'You are a contrarian thinker who finds unique perspectives on trending topics.',
      userPrompt,
      { temperature: 0.9 }
    );
  }
}

export const trendResearcher = new TrendResearcher();
