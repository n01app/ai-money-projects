import { trendMonitor } from '../monitor/trend-monitor.js';
import { trendResearcher } from '../researcher/trend-researcher.js';
import { threadWriter } from '../writer/thread-writer.js';
import { twitterPublisher } from '../publisher/twitter-publisher.js';
import { config } from '../config/index.js';
import {
  TrendWithScore,
  ResearchResult,
  Thread,
  PipelineResult,
  PipelineOptions,
  ThreadTemplate,
} from '../types/index.js';

export class TrendPipeline {
  private threadsGeneratedToday: number = 0;
  private lastResetDate: string = '';

  constructor() {
    this.resetDailyCounter();
  }

  /**
   * Reset daily counter if it's a new day
   */
  private resetDailyCounter(): void {
    const today = new Date().toISOString().split('T')[0];
    if (today !== this.lastResetDate) {
      this.threadsGeneratedToday = 0;
      this.lastResetDate = today;
    }
  }

  /**
   * Check if we can generate more threads today
   */
  canGenerateMore(): boolean {
    this.resetDailyCounter();
    return this.threadsGeneratedToday < config.monitoring.maxThreadsPerDay;
  }

  /**
   * Run the complete pipeline for a single trend
   */
  async processTrend(
    trend: TrendWithScore,
    options: PipelineOptions = { autoPublish: false }
  ): Promise<PipelineResult> {
    const startTime = Date.now();

    console.log(`\n🔄 Processing trend: "${trend.title}"`);
    console.log(`   Score: ${trend.score}/100 | Category: ${trend.category}`);

    // Step 1: Research
    console.log('\n📚 Researching trend...');
    const research = await trendResearcher.researchTrend(trend);
    console.log(`   ✓ Research complete: ${research.keyPoints.length} key points`);

    // Step 2: Write thread
    console.log('\n✍️  Writing thread...');
    const thread = await threadWriter.writeThread(research, {
      template: options.template,
      length: options.threadLength,
    });
    console.log(`   ✓ Thread written: ${thread.totalTweets} tweets`);

    // Step 3: Publish (if enabled)
    let publishResult;
    if (options.autoPublish && twitterPublisher.isReady()) {
      console.log('\n📤 Publishing to Twitter...');
      publishResult = await twitterPublisher.publishThread(thread);
      
      if (publishResult.success) {
        console.log(`   ✓ Published! Thread ID: ${publishResult.threadId}`);
        thread.status = 'published';
        thread.publishedAt = publishResult.publishedAt;
      } else {
        console.log(`   ✗ Failed: ${publishResult.error}`);
        thread.status = 'failed';
      }
    }

    const executionTimeMs = Date.now() - startTime;
    this.threadsGeneratedToday++;

    console.log(`\n✅ Pipeline complete in ${(executionTimeMs / 1000).toFixed(2)}s`);

    return {
      trend,
      research,
      thread,
      publishResult,
      executionTimeMs,
    };
  }

  /**
   * Find and process the best trending topic
   */
  async processTopTrend(
    options: PipelineOptions = { autoPublish: false }
  ): Promise<PipelineResult | null> {
    if (!this.canGenerateMore()) {
      console.log(`⚠️ Daily limit reached (${config.monitoring.maxThreadsPerDay} threads)`);
      return null;
    }

    console.log('🔍 Fetching trending topics...');
    const trends = await trendMonitor.getNewTrends();

    if (trends.length === 0) {
      console.log('   No new trends found above threshold');
      return null;
    }

    console.log(`   Found ${trends.length} trends above threshold`);
    
    // Process the top trend
    const topTrend = trends[0];
    return this.processTrend(topTrend, options);
  }

  /**
   * Process multiple trends
   */
  async processMultipleTrends(
    count: number = 3,
    options: PipelineOptions = { autoPublish: false }
  ): Promise<PipelineResult[]> {
    const results: PipelineResult[] = [];

    console.log('🔍 Fetching trending topics...');
    const trends = await trendMonitor.getNewTrends();

    if (trends.length === 0) {
      console.log('   No new trends found');
      return results;
    }

    const trendsToProcess = trends.slice(0, Math.min(count, trends.length));
    console.log(`   Processing ${trendsToProcess.length} trends...\n`);

    for (const trend of trendsToProcess) {
      if (!this.canGenerateMore()) {
        console.log('⚠️ Daily limit reached');
        break;
      }

      try {
        const result = await this.processTrend(trend, options);
        results.push(result);
      } catch (error) {
        console.error(`Error processing "${trend.title}":`, error);
      }

      // Add delay between trends
      if (trendsToProcess.indexOf(trend) < trendsToProcess.length - 1) {
        console.log('\n⏳ Waiting 5 seconds before next trend...\n');
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }

    return results;
  }

  /**
   * Preview a thread without publishing
   */
  async previewThread(
    trend: TrendWithScore,
    template?: ThreadTemplate
  ): Promise<{ research: ResearchResult; thread: Thread; formatted: string }> {
    const research = await trendResearcher.researchTrend(trend);
    const thread = await threadWriter.writeThread(research, { template });
    const formatted = threadWriter.formatForDisplay(thread);

    return { research, thread, formatted };
  }

  /**
   * Generate thread from custom topic (not from trends)
   */
  async generateFromTopic(
    topic: string,
    options?: {
      template?: ThreadTemplate;
      length?: number;
    }
  ): Promise<PipelineResult> {
    const startTime = Date.now();

    // Create a mock trend
    const mockTrend: TrendWithScore = {
      title: topic,
      timestamp: new Date(),
      score: 70,
      category: 'other',
      velocity: 0,
    };

    console.log(`\n🔄 Generating thread for custom topic: "${topic}"`);

    // Quick research
    const research = await trendResearcher.quickResearch(mockTrend);
    
    // Write thread
    const thread = await threadWriter.writeThread(research, {
      template: options?.template,
      length: options?.length,
    });

    return {
      trend: mockTrend,
      research,
      thread,
      executionTimeMs: Date.now() - startTime,
    };
  }

  /**
   * Start continuous monitoring mode
   */
  async startMonitoring(
    options: PipelineOptions = { autoPublish: false },
    onNewThread?: (result: PipelineResult) => void
  ): Promise<void> {
    console.log('🚀 Starting trend monitoring...');
    console.log(`   Check interval: ${config.monitoring.checkIntervalMs / 1000}s`);
    console.log(`   Min score: ${config.monitoring.minTrendScore}`);
    console.log(`   Max threads/day: ${config.monitoring.maxThreadsPerDay}`);
    console.log(`   Regions: ${config.monitoring.regions.join(', ')}`);
    console.log('\nPress Ctrl+C to stop\n');

    const runCheck = async () => {
      console.log(`\n⏰ [${new Date().toISOString()}] Running trend check...`);
      
      try {
        const result = await this.processTopTrend(options);
        
        if (result && onNewThread) {
          onNewThread(result);
        }
      } catch (error) {
        console.error('Error during trend check:', error);
      }
    };

    // Initial check
    await runCheck();

    // Schedule recurring checks
    setInterval(runCheck, config.monitoring.checkIntervalMs);
  }

  /**
   * Get pipeline stats
   */
  getStats(): {
    threadsToday: number;
    maxThreadsPerDay: number;
    canGenerateMore: boolean;
  } {
    this.resetDailyCounter();
    return {
      threadsToday: this.threadsGeneratedToday,
      maxThreadsPerDay: config.monitoring.maxThreadsPerDay,
      canGenerateMore: this.canGenerateMore(),
    };
  }
}

export const trendPipeline = new TrendPipeline();
