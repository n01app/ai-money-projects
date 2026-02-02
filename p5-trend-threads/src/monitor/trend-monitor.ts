import googleTrends from 'google-trends-api';
import { Trend, TrendWithScore, TrendCategory } from '../types/index.js';
import { config } from '../config/index.js';
import { getMockTrends, getMockTrendsWithScore } from './mock-trends.js';

interface GoogleTrendResult {
  title: { query: string };
  formattedTraffic: string;
  relatedQueries: Array<{ query: string }>;
  articles: Array<{
    title: string;
    url: string;
    source: string;
    snippet: string;
  }>;
  image?: { imageUrl: string };
}

interface DailyTrendsResponse {
  default: {
    trendingSearchesDays: Array<{
      date: string;
      trendingSearches: GoogleTrendResult[];
    }>;
  };
}

interface RealtimeTrendsResponse {
  storySummaries: {
    trendingStories: Array<{
      title: string;
      entityNames: string[];
      articles: Array<{
        articleTitle: string;
        url: string;
        source: string;
        snippet: string;
      }>;
    }>;
  };
}

export class TrendMonitor {
  private processedTrends: Set<string> = new Set();
  private lastCheckTime: Date = new Date(0);
  private useMockData: boolean = false;
  private apiFailureCount: number = 0;
  private readonly MAX_API_FAILURES = 3;

  /**
   * Enable or disable mock data mode
   */
  setMockMode(enabled: boolean): void {
    this.useMockData = enabled;
    if (enabled) {
      console.log('📋 Mock mode enabled - using sample trends data');
    }
  }

  /**
   * Get daily trending searches from Google Trends
   */
  async getDailyTrends(geo: string = 'US'): Promise<Trend[]> {
    try {
      const result = await googleTrends.dailyTrends({
        geo,
        trendDate: new Date(),
      });

      const data: DailyTrendsResponse = JSON.parse(result);
      const trends: Trend[] = [];

      for (const day of data.default.trendingSearchesDays) {
        for (const trend of day.trendingSearches) {
          trends.push({
            title: trend.title.query,
            traffic: trend.formattedTraffic,
            trafficNumber: this.parseTraffic(trend.formattedTraffic),
            relatedQueries: trend.relatedQueries?.map(q => q.query) || [],
            articles: trend.articles?.map(a => ({
              title: a.title,
              url: a.url,
              source: a.source,
              snippet: a.snippet,
            })) || [],
            image: trend.image?.imageUrl,
            timestamp: new Date(),
          });
        }
      }

      return trends;
    } catch (error) {
      console.error('Error fetching daily trends:', error);
      return [];
    }
  }

  /**
   * Get realtime trending stories
   */
  async getRealtimeTrends(geo: string = 'US', category: string = 'all'): Promise<Trend[]> {
    try {
      const result = await googleTrends.realTimeTrends({
        geo,
        category,
      });

      const data: RealtimeTrendsResponse = JSON.parse(result);
      const trends: Trend[] = [];

      if (data.storySummaries?.trendingStories) {
        for (const story of data.storySummaries.trendingStories) {
          trends.push({
            title: story.title,
            relatedQueries: story.entityNames || [],
            articles: story.articles?.map(a => ({
              title: a.articleTitle,
              url: a.url,
              source: a.source,
              snippet: a.snippet,
            })) || [],
            timestamp: new Date(),
          });
        }
      }

      return trends;
    } catch (error) {
      console.error('Error fetching realtime trends:', error);
      return [];
    }
  }

  /**
   * Get interest over time for a specific keyword
   */
  async getInterestOverTime(keyword: string, geo: string = 'US'): Promise<number[]> {
    try {
      const result = await googleTrends.interestOverTime({
        keyword,
        geo,
        startTime: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
      });

      const data = JSON.parse(result);
      if (!data.default?.timelineData) {
        return [];
      }

      return data.default.timelineData.map((d: { value: number[] }) => d.value[0]);
    } catch (error) {
      console.error(`Error fetching interest for "${keyword}":`, error);
      return [];
    }
  }

  /**
   * Calculate velocity (growth rate) of a trend
   */
  calculateVelocity(interestData: number[]): number {
    if (interestData.length < 2) return 0;

    const recentHalf = interestData.slice(Math.floor(interestData.length / 2));
    const earlierHalf = interestData.slice(0, Math.floor(interestData.length / 2));

    const recentAvg = recentHalf.reduce((a, b) => a + b, 0) / recentHalf.length;
    const earlierAvg = earlierHalf.reduce((a, b) => a + b, 0) / earlierHalf.length;

    if (earlierAvg === 0) return recentAvg > 0 ? 100 : 0;
    return ((recentAvg - earlierAvg) / earlierAvg) * 100;
  }

  /**
   * Categorize a trend based on keywords
   */
  categorizeTrend(trend: Trend): TrendCategory {
    const text = `${trend.title} ${trend.relatedQueries?.join(' ') || ''}`.toLowerCase();

    const categoryKeywords: Record<TrendCategory, string[]> = {
      tech: ['ai', 'tech', 'apple', 'google', 'microsoft', 'software', 'app', 'iphone', 'android', 'startup'],
      business: ['ceo', 'company', 'stock', 'market', 'business', 'economy', 'trade', 'deal'],
      entertainment: ['movie', 'film', 'actor', 'actress', 'music', 'celebrity', 'album', 'concert', 'netflix', 'show'],
      politics: ['president', 'election', 'congress', 'senate', 'vote', 'political', 'government', 'law'],
      sports: ['game', 'nfl', 'nba', 'football', 'basketball', 'soccer', 'player', 'team', 'championship'],
      science: ['nasa', 'space', 'research', 'study', 'science', 'discovery', 'planet', 'climate'],
      health: ['health', 'covid', 'vaccine', 'medical', 'doctor', 'hospital', 'disease', 'treatment'],
      finance: ['bank', 'fed', 'interest rate', 'inflation', 'investment', 'money', 'financial'],
      crypto: ['bitcoin', 'crypto', 'ethereum', 'nft', 'blockchain', 'token', 'web3'],
      other: [],
    };

    for (const [category, keywords] of Object.entries(categoryKeywords)) {
      if (keywords.some(kw => text.includes(kw))) {
        return category as TrendCategory;
      }
    }

    return 'other';
  }

  /**
   * Score a trend based on viral potential
   */
  async scoreTrend(trend: Trend): Promise<TrendWithScore> {
    let score = 0;

    // Traffic score (0-40 points)
    if (trend.trafficNumber) {
      if (trend.trafficNumber >= 1000000) score += 40;
      else if (trend.trafficNumber >= 500000) score += 35;
      else if (trend.trafficNumber >= 200000) score += 30;
      else if (trend.trafficNumber >= 100000) score += 25;
      else if (trend.trafficNumber >= 50000) score += 20;
      else if (trend.trafficNumber >= 20000) score += 15;
      else score += 10;
    } else {
      score += 15; // Default if no traffic data
    }

    // Related queries bonus (0-15 points)
    const queryCount = trend.relatedQueries?.length || 0;
    score += Math.min(queryCount * 3, 15);

    // Articles bonus (0-20 points)
    const articleCount = trend.articles?.length || 0;
    score += Math.min(articleCount * 4, 20);

    // Velocity calculation (0-25 points)
    let velocity = 0;
    try {
      const interestData = await this.getInterestOverTime(trend.title);
      velocity = this.calculateVelocity(interestData);
      if (velocity > 50) score += 25;
      else if (velocity > 30) score += 20;
      else if (velocity > 15) score += 15;
      else if (velocity > 0) score += 10;
    } catch {
      velocity = 0;
    }

    const category = this.categorizeTrend(trend);

    return {
      ...trend,
      score: Math.min(score, 100),
      category,
      velocity,
    };
  }

  /**
   * Parse traffic string to number
   */
  private parseTraffic(traffic: string): number {
    if (!traffic) return 0;
    
    const cleaned = traffic.replace(/[^0-9KMB+]/gi, '').toUpperCase();
    let multiplier = 1;

    if (cleaned.includes('K')) multiplier = 1000;
    else if (cleaned.includes('M')) multiplier = 1000000;
    else if (cleaned.includes('B')) multiplier = 1000000000;

    const num = parseFloat(cleaned.replace(/[KMB+]/gi, ''));
    return isNaN(num) ? 0 : num * multiplier;
  }

  /**
   * Get new trends (not previously processed)
   */
  async getNewTrends(): Promise<TrendWithScore[]> {
    // If too many API failures, switch to mock mode
    if (this.apiFailureCount >= this.MAX_API_FAILURES && !this.useMockData) {
      console.log('⚠️ Too many API failures, switching to mock data');
      this.useMockData = true;
    }

    // Use mock data if enabled
    if (this.useMockData) {
      return this.getMockNewTrends();
    }

    const trends: TrendWithScore[] = [];

    // Fetch from all configured regions
    for (const region of config.monitoring.regions) {
      const dailyTrends = await this.getDailyTrends(region);
      const realtimeTrends = await this.getRealtimeTrends(region);

      // Track API failures
      if (dailyTrends.length === 0 && realtimeTrends.length === 0) {
        this.apiFailureCount++;
      } else {
        this.apiFailureCount = 0; // Reset on success
      }

      const allTrends = [...dailyTrends, ...realtimeTrends];

      for (const trend of allTrends) {
        const trendKey = `${trend.title.toLowerCase()}-${region}`;
        
        if (!this.processedTrends.has(trendKey)) {
          this.processedTrends.add(trendKey);
          const scoredTrend = await this.scoreTrend(trend);
          
          if (scoredTrend.score >= config.monitoring.minTrendScore) {
            trends.push(scoredTrend);
          }
        }
      }
    }

    // Fallback to mock if no trends found
    if (trends.length === 0) {
      console.log('📋 No live trends found, using mock data for demo');
      return this.getMockNewTrends();
    }

    this.lastCheckTime = new Date();

    // Sort by score descending
    return trends.sort((a, b) => b.score - a.score);
  }

  /**
   * Get mock trends (for testing/demo)
   */
  private getMockNewTrends(): TrendWithScore[] {
    const mockTrends = getMockTrendsWithScore();
    const newTrends: TrendWithScore[] = [];

    for (const trend of mockTrends) {
      const trendKey = `${trend.title.toLowerCase()}-mock`;
      
      if (!this.processedTrends.has(trendKey)) {
        this.processedTrends.add(trendKey);
        if (trend.score >= config.monitoring.minTrendScore) {
          newTrends.push(trend);
        }
      }
    }

    this.lastCheckTime = new Date();
    return newTrends.sort((a, b) => b.score - a.score);
  }

  /**
   * Clear processed trends cache (useful for daily reset)
   */
  clearCache(): void {
    this.processedTrends.clear();
  }

  /**
   * Get related queries for a topic
   */
  async getRelatedQueries(keyword: string, geo: string = 'US'): Promise<string[]> {
    try {
      const result = await googleTrends.relatedQueries({
        keyword,
        geo,
      });

      const data = JSON.parse(result);
      const queries: string[] = [];

      if (data.default?.rankedList) {
        for (const list of data.default.rankedList) {
          if (list.rankedKeyword) {
            queries.push(...list.rankedKeyword.map((k: { query: string }) => k.query));
          }
        }
      }

      return queries.slice(0, 10);
    } catch (error) {
      console.error(`Error fetching related queries for "${keyword}":`, error);
      return [];
    }
  }
}

export const trendMonitor = new TrendMonitor();
