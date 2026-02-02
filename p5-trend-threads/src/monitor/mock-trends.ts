/**
 * Mock trends data for testing and fallback
 * Used when Google Trends API is unavailable or rate-limited
 */

import { Trend, TrendWithScore } from '../types/index.js';

export const MOCK_TRENDS: Trend[] = [
  {
    title: 'OpenAI GPT-5',
    traffic: '500K+',
    trafficNumber: 500000,
    relatedQueries: ['GPT-5 release date', 'GPT-5 features', 'ChatGPT update', 'AI breakthrough'],
    articles: [
      {
        title: 'OpenAI Announces GPT-5 Development',
        url: 'https://example.com/gpt5-announcement',
        source: 'TechCrunch',
        snippet: 'OpenAI confirms work on next-generation model with significant improvements',
      },
      {
        title: 'What to Expect from GPT-5',
        url: 'https://example.com/gpt5-expectations',
        source: 'The Verge',
        snippet: 'Experts weigh in on potential capabilities of upcoming AI model',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Bitcoin ETF',
    traffic: '200K+',
    trafficNumber: 200000,
    relatedQueries: ['Bitcoin ETF approval', 'Bitcoin price', 'Crypto ETF', 'SEC Bitcoin'],
    articles: [
      {
        title: 'Bitcoin ETF Sees Record Inflows',
        url: 'https://example.com/btc-etf-inflows',
        source: 'Bloomberg',
        snippet: 'Spot Bitcoin ETFs attract billions in new investments',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Apple Vision Pro',
    traffic: '300K+',
    trafficNumber: 300000,
    relatedQueries: ['Vision Pro review', 'Vision Pro apps', 'AR headset', 'Apple VR'],
    articles: [
      {
        title: 'Apple Vision Pro: First Look',
        url: 'https://example.com/vision-pro-review',
        source: 'CNET',
        snippet: 'Our comprehensive review of Apple\'s spatial computing device',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Climate Summit 2024',
    traffic: '150K+',
    trafficNumber: 150000,
    relatedQueries: ['COP summit', 'Climate change news', 'Carbon emissions', 'Green energy'],
    articles: [
      {
        title: 'World Leaders Announce Climate Pledge',
        url: 'https://example.com/climate-summit',
        source: 'Reuters',
        snippet: 'Historic agreement reached at international climate conference',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Taylor Swift Tour',
    traffic: '1M+',
    trafficNumber: 1000000,
    relatedQueries: ['Taylor Swift tickets', 'Eras Tour', 'Taylor Swift songs', 'Concert dates'],
    articles: [
      {
        title: 'Taylor Swift Eras Tour Breaks Records',
        url: 'https://example.com/swift-tour',
        source: 'Billboard',
        snippet: 'The Eras Tour becomes highest-grossing concert tour in history',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'SpaceX Starship Launch',
    traffic: '250K+',
    trafficNumber: 250000,
    relatedQueries: ['Starship test flight', 'SpaceX news', 'Elon Musk', 'Mars mission'],
    articles: [
      {
        title: 'SpaceX Starship Completes Successful Test',
        url: 'https://example.com/starship-launch',
        source: 'Space.com',
        snippet: 'Starship achieves major milestones in latest test flight',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Fed Interest Rate Decision',
    traffic: '180K+',
    trafficNumber: 180000,
    relatedQueries: ['Interest rate cut', 'Federal Reserve', 'Economy news', 'Inflation'],
    articles: [
      {
        title: 'Federal Reserve Signals Rate Decision',
        url: 'https://example.com/fed-rates',
        source: 'WSJ',
        snippet: 'Markets react to Fed\'s latest policy announcement',
      },
    ],
    timestamp: new Date(),
  },
  {
    title: 'Netflix New Show',
    traffic: '400K+',
    trafficNumber: 400000,
    relatedQueries: ['Netflix series', 'Streaming shows', 'Best Netflix 2024', 'Binge watch'],
    articles: [
      {
        title: 'Netflix\'s New Hit Show Dominates Streaming',
        url: 'https://example.com/netflix-hit',
        source: 'Variety',
        snippet: 'New series breaks streaming records in first week',
      },
    ],
    timestamp: new Date(),
  },
];

export function getMockTrends(): Trend[] {
  // Randomize order slightly to simulate real-time changes
  return [...MOCK_TRENDS].sort(() => Math.random() - 0.5);
}

export function getMockTrendsWithScore(): TrendWithScore[] {
  return getMockTrends().map((trend, index) => ({
    ...trend,
    score: Math.min(100, Math.max(50, 95 - (index * 5) + Math.floor(Math.random() * 10))),
    category: categorize(trend.title),
    velocity: 10 + Math.floor(Math.random() * 40),
  }));
}

function categorize(title: string): TrendWithScore['category'] {
  const lowerTitle = title.toLowerCase();
  
  if (lowerTitle.includes('ai') || lowerTitle.includes('gpt') || lowerTitle.includes('apple') || lowerTitle.includes('spacex')) {
    return 'tech';
  }
  if (lowerTitle.includes('bitcoin') || lowerTitle.includes('crypto') || lowerTitle.includes('etf')) {
    return 'crypto';
  }
  if (lowerTitle.includes('fed') || lowerTitle.includes('rate') || lowerTitle.includes('economy')) {
    return 'finance';
  }
  if (lowerTitle.includes('climate') || lowerTitle.includes('space')) {
    return 'science';
  }
  if (lowerTitle.includes('swift') || lowerTitle.includes('netflix') || lowerTitle.includes('show')) {
    return 'entertainment';
  }
  
  return 'other';
}
