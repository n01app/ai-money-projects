import { TwitterApi, TwitterApiReadWrite } from 'twitter-api-v2';
import { config } from '../config/index.js';
import { Thread, Tweet, PublishResult } from '../types/index.js';

export class TwitterPublisher {
  private client: TwitterApiReadWrite | null = null;

  constructor() {
    this.initializeClient();
  }

  /**
   * Initialize Twitter API client
   */
  private initializeClient(): void {
    const { apiKey, apiSecret, accessToken, accessSecret } = config.twitter;

    if (!apiKey || !apiSecret || !accessToken || !accessSecret) {
      console.warn('Twitter credentials not configured. Publishing disabled.');
      return;
    }

    try {
      const userClient = new TwitterApi({
        appKey: apiKey,
        appSecret: apiSecret,
        accessToken: accessToken,
        accessSecret: accessSecret,
      });

      this.client = userClient.readWrite;
    } catch (error) {
      console.error('Failed to initialize Twitter client:', error);
    }
  }

  /**
   * Check if publisher is ready
   */
  isReady(): boolean {
    return this.client !== null;
  }

  /**
   * Publish a single tweet
   */
  async publishTweet(
    content: string,
    replyToId?: string
  ): Promise<{ id: string; text: string } | null> {
    if (!this.client) {
      throw new Error('Twitter client not initialized');
    }

    try {
      const params: { text: string; reply?: { in_reply_to_tweet_id: string } } = {
        text: content,
      };

      if (replyToId) {
        params.reply = { in_reply_to_tweet_id: replyToId };
      }

      const response = await this.client.v2.tweet(params);
      
      return {
        id: response.data.id,
        text: response.data.text,
      };
    } catch (error) {
      console.error('Failed to publish tweet:', error);
      throw error;
    }
  }

  /**
   * Publish a complete thread
   */
  async publishThread(thread: Thread): Promise<PublishResult> {
    if (!this.client) {
      return {
        success: false,
        error: 'Twitter client not initialized. Check your credentials.',
      };
    }

    const tweetIds: string[] = [];
    let lastTweetId: string | undefined;

    try {
      for (const tweet of thread.tweets) {
        // Add delay between tweets to avoid rate limiting
        if (lastTweetId) {
          await this.delay(2000); // 2 second delay between tweets
        }

        const published = await this.publishTweet(tweet.content, lastTweetId);
        
        if (!published) {
          throw new Error(`Failed to publish tweet ${tweet.position}`);
        }

        tweetIds.push(published.id);
        lastTweetId = published.id;

        console.log(`✓ Published tweet ${tweet.position}/${thread.totalTweets}`);
      }

      return {
        success: true,
        threadId: tweetIds[0],
        tweetIds,
        publishedAt: new Date(),
      };
    } catch (error) {
      return {
        success: false,
        tweetIds,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Delete a tweet (for cleanup)
   */
  async deleteTweet(tweetId: string): Promise<boolean> {
    if (!this.client) {
      throw new Error('Twitter client not initialized');
    }

    try {
      await this.client.v2.deleteTweet(tweetId);
      return true;
    } catch (error) {
      console.error('Failed to delete tweet:', error);
      return false;
    }
  }

  /**
   * Get current user info
   */
  async getMe(): Promise<{ id: string; name: string; username: string } | null> {
    if (!this.client) {
      return null;
    }

    try {
      const me = await this.client.v2.me();
      return {
        id: me.data.id,
        name: me.data.name,
        username: me.data.username,
      };
    } catch (error) {
      console.error('Failed to get user info:', error);
      return null;
    }
  }

  /**
   * Verify credentials
   */
  async verifyCredentials(): Promise<boolean> {
    const me = await this.getMe();
    return me !== null;
  }

  /**
   * Schedule a thread for later (stores locally, needs external scheduler)
   */
  scheduleThread(
    thread: Thread,
    publishAt: Date
  ): { threadId: string; scheduledFor: Date } {
    // In a production system, this would integrate with a job queue
    // For now, we just return the scheduled info
    console.log(`Thread ${thread.id} scheduled for ${publishAt.toISOString()}`);
    
    return {
      threadId: thread.id,
      scheduledFor: publishAt,
    };
  }

  /**
   * Format thread for manual posting
   */
  formatForManualPosting(thread: Thread): string {
    const instructions = `
📋 MANUAL POSTING INSTRUCTIONS
${'='.repeat(50)}

Thread: ${thread.trend.title}
Total tweets: ${thread.totalTweets}
Estimated engagement: ${thread.estimatedEngagement}

INSTRUCTIONS:
1. Copy each tweet below
2. Post them as replies to create a thread
3. Wait ~30 seconds between tweets
4. Consider the best time to post (usually 9-11 AM or 7-9 PM)

${'='.repeat(50)}
`;

    const tweets = thread.tweets
      .map((t, i) => {
        const header = `\n📝 TWEET ${t.position}/${thread.totalTweets} (${t.characterCount}/280 chars)`;
        const separator = '-'.repeat(40);
        return `${header}\n${separator}\n\n${t.content}\n`;
      })
      .join('\n');

    const footer = `
${'='.repeat(50)}
✅ CHECKLIST:
[ ] Posted all ${thread.totalTweets} tweets
[ ] All tweets connected as thread
[ ] Engaged with early replies
[ ] Shared thread link
${'='.repeat(50)}
`;

    return instructions + tweets + footer;
  }

  /**
   * Get thread URL after publishing
   */
  getThreadUrl(username: string, firstTweetId: string): string {
    return `https://twitter.com/${username}/status/${firstTweetId}`;
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const twitterPublisher = new TwitterPublisher();
