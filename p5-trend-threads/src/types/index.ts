import { z } from 'zod';

// ============================================
// TREND TYPES
// ============================================

export const TrendSchema = z.object({
  title: z.string(),
  traffic: z.string().optional(),
  trafficNumber: z.number().optional(),
  relatedQueries: z.array(z.string()).optional(),
  articles: z.array(z.object({
    title: z.string(),
    url: z.string(),
    source: z.string().optional(),
    snippet: z.string().optional(),
  })).optional(),
  image: z.string().optional(),
  timestamp: z.date(),
});

export type Trend = z.infer<typeof TrendSchema>;

export interface TrendWithScore extends Trend {
  score: number; // 0-100, higher = more viral potential
  category: TrendCategory;
  velocity: number; // how fast it's growing
}

export type TrendCategory = 
  | 'tech'
  | 'business'
  | 'entertainment'
  | 'politics'
  | 'sports'
  | 'science'
  | 'health'
  | 'finance'
  | 'crypto'
  | 'other';

// ============================================
// RESEARCH TYPES
// ============================================

export interface ResearchResult {
  trend: TrendWithScore;
  summary: string;
  keyPoints: string[];
  context: string;
  opinions: {
    forArguments: string[];
    againstArguments: string[];
  };
  relatedTopics: string[];
  sources: string[];
  viralAngle: string;
  targetAudience: string;
  timestamp: Date;
}

// ============================================
// THREAD TYPES
// ============================================

export interface Tweet {
  content: string;
  characterCount: number;
  position: number; // 1-indexed position in thread
  hasMedia?: boolean;
  mediaUrl?: string;
}

export interface Thread {
  id: string;
  trend: TrendWithScore;
  research: ResearchResult;
  tweets: Tweet[];
  hook: string; // First tweet that catches attention
  callToAction: string; // Last tweet
  totalTweets: number;
  estimatedEngagement: 'low' | 'medium' | 'high';
  createdAt: Date;
  publishedAt?: Date;
  status: ThreadStatus;
}

export type ThreadStatus = 
  | 'draft'
  | 'ready'
  | 'scheduled'
  | 'published'
  | 'failed';

// ============================================
// TEMPLATE TYPES
// ============================================

export type ThreadTemplate = 
  | 'breaking_news'      // 🚨 Breaking: [Topic]
  | 'explainer'          // Let me explain [Topic] in simple terms
  | 'contrarian'         // Unpopular opinion about [Topic]
  | 'listicle'           // X things you didn't know about [Topic]
  | 'story'              // The untold story of [Topic]
  | 'prediction'         // My prediction about [Topic]
  | 'analysis'           // Deep dive into [Topic]
  | 'hot_take';          // Hot take: [Topic]

export interface TemplateConfig {
  type: ThreadTemplate;
  minTweets: number;
  maxTweets: number;
  hooks: string[];
  structure: string[];
  callToActions: string[];
}

// ============================================
// PUBLISHER TYPES
// ============================================

export interface PublishResult {
  success: boolean;
  threadId?: string;
  tweetIds?: string[];
  error?: string;
  publishedAt?: Date;
}

export interface TwitterCredentials {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessSecret: string;
  bearerToken: string;
}

// ============================================
// CONFIG TYPES
// ============================================

export interface AppConfig {
  openai: {
    apiKey: string;
    model: string;
    maxTokens: number;
  };
  twitter: TwitterCredentials;
  monitoring: {
    checkIntervalMs: number;
    minTrendScore: number;
    maxThreadsPerDay: number;
    regions: string[];
  };
  thread: {
    defaultLength: number;
    maxLength: number;
    includeEmojis: boolean;
    includeHashtags: boolean;
  };
}

// ============================================
// PIPELINE TYPES
// ============================================

export interface PipelineResult {
  trend: TrendWithScore;
  research: ResearchResult;
  thread: Thread;
  publishResult?: PublishResult;
  executionTimeMs: number;
}

export interface PipelineOptions {
  autoPublish: boolean;
  template?: ThreadTemplate;
  customPrompt?: string;
  threadLength?: number;
}
