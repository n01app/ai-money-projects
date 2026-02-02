import Snoowrap from 'snoowrap';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { 
  RedditPost, 
  CuratedContent, 
  SubredditConfig, 
  DEFAULT_SUBREDDITS 
} from '../types';
import { logger, logCuration, logError } from '../utils/logger';

export class RedditCurator {
  private client: Snoowrap;
  private subreddits: SubredditConfig[];

  constructor(subreddits?: SubredditConfig[]) {
    this.subreddits = subreddits || DEFAULT_SUBREDDITS;
    
    this.client = new Snoowrap({
      userAgent: config.reddit.userAgent,
      clientId: config.reddit.clientId,
      clientSecret: config.reddit.clientSecret,
      username: config.reddit.username,
      password: config.reddit.password,
    });

    // Configure rate limiting
    this.client.config({
      requestDelay: 1000, // 1 second between requests
      continueAfterRatelimitError: true,
      retryErrorCodes: [502, 503, 504, 522],
      maxRetryAttempts: 3,
    });
  }

  /**
   * Fetch posts from all configured subreddits
   */
  async curatePosts(limit?: number): Promise<CuratedContent[]> {
    const maxPosts = limit || config.content.maxPostsPerRun;
    const allContent: CuratedContent[] = [];

    logCuration('Starting curation', { 
      subreddits: this.subreddits.filter(s => s.enabled).map(s => s.name),
      maxPosts 
    });

    for (const subreddit of this.subreddits.filter(s => s.enabled)) {
      try {
        const posts = await this.fetchSubredditPosts(subreddit);
        const content = posts.map(post => this.createCuratedContent(post, subreddit));
        allContent.push(...content);

        logCuration('Fetched from subreddit', {
          subreddit: subreddit.name,
          postsFound: posts.length,
        });
      } catch (error) {
        logError('Curator', error as Error, { subreddit: subreddit.name });
      }
    }

    // Sort by score and limit
    const sortedContent = allContent
      .sort((a, b) => b.redditPost.score - a.redditPost.score)
      .slice(0, maxPosts);

    logCuration('Curation complete', {
      totalCurated: sortedContent.length,
      topScore: sortedContent[0]?.redditPost.score,
    });

    return sortedContent;
  }

  /**
   * Fetch posts from a single subreddit
   */
  private async fetchSubredditPosts(subredditConfig: SubredditConfig): Promise<RedditPost[]> {
    const { name, sortBy, timeFilter, minUpvotes } = subredditConfig;
    const subreddit = this.client.getSubreddit(name);
    
    let submissions: Snoowrap.Listing<Snoowrap.Submission>;
    
    const fetchOptions = { 
      limit: config.content.postsPerSubreddit,
      time: timeFilter,
    };

    switch (sortBy) {
      case 'hot':
        submissions = await subreddit.getHot(fetchOptions);
        break;
      case 'new':
        submissions = await subreddit.getNew(fetchOptions);
        break;
      case 'top':
        submissions = await subreddit.getTop(fetchOptions);
        break;
      case 'rising':
        submissions = await subreddit.getRising(fetchOptions);
        break;
      default:
        submissions = await subreddit.getHot(fetchOptions);
    }

    const posts: RedditPost[] = [];

    for (const submission of submissions) {
      // Filter by upvotes
      if (submission.score < minUpvotes) continue;
      
      // Skip NSFW content
      if (submission.over_18) continue;
      
      // Only include video content
      if (!this.isVideoPost(submission)) continue;

      const post = await this.parseSubmission(submission);
      if (post) {
        posts.push(post);
      }
    }

    return posts;
  }

  /**
   * Check if a submission contains video content
   */
  private isVideoPost(submission: Snoowrap.Submission): boolean {
    // Reddit-hosted video
    if (submission.is_video) return true;
    
    // Check URL for video platforms
    const url = submission.url.toLowerCase();
    const videoHosts = [
      'v.redd.it',
      'gfycat.com',
      'imgur.com/a/',
      'redgifs.com',
      'streamable.com',
      'giphy.com',
    ];
    
    return videoHosts.some(host => url.includes(host));
  }

  /**
   * Parse a Reddit submission into our RedditPost format
   */
  private async parseSubmission(submission: Snoowrap.Submission): Promise<RedditPost | null> {
    try {
      // Get video URL for Reddit-hosted videos
      let videoUrl: string | undefined;
      let audioUrl: string | undefined;
      let duration: number | undefined;

      if (submission.is_video && submission.media?.reddit_video) {
        const redditVideo = submission.media.reddit_video;
        videoUrl = redditVideo.fallback_url;
        duration = redditVideo.duration;
        
        // Reddit stores audio separately
        // Audio URL follows pattern: [fallback_url_base]/DASH_audio.mp4
        const audioBase = redditVideo.fallback_url.replace(/DASH_\d+\.mp4/, '');
        audioUrl = `${audioBase}DASH_audio.mp4`;
      }

      return {
        id: submission.id,
        title: submission.title,
        subreddit: submission.subreddit.display_name,
        url: submission.url,
        permalink: `https://reddit.com${submission.permalink}`,
        score: submission.score,
        upvoteRatio: submission.upvote_ratio,
        numComments: submission.num_comments,
        isVideo: submission.is_video,
        videoUrl,
        audioUrl,
        thumbnailUrl: submission.thumbnail !== 'self' ? submission.thumbnail : undefined,
        duration,
        createdUtc: submission.created_utc,
        author: submission.author.name,
        nsfw: submission.over_18,
      };
    } catch (error) {
      logError('Curator', error as Error, { postId: submission.id });
      return null;
    }
  }

  /**
   * Create a CuratedContent object from a RedditPost
   */
  private createCuratedContent(post: RedditPost, subredditConfig: SubredditConfig): CuratedContent {
    return {
      id: uuidv4(),
      redditPost: post,
      status: 'curated',
      curatedAt: new Date(),
      metadata: {
        originalDuration: post.duration,
        hashtags: [
          ...subredditConfig.hashtags,
          post.subreddit.toLowerCase(),
        ],
        caption: this.generateCaption(post, subredditConfig),
      },
    };
  }

  /**
   * Generate a caption for the content
   */
  private generateCaption(post: RedditPost, subredditConfig: SubredditConfig): string {
    const hashtags = [
      ...subredditConfig.hashtags,
      'viral',
      'fyp',
      'foryou',
    ].map(tag => `#${tag}`).join(' ');

    // Clean and truncate title
    const cleanTitle = post.title
      .replace(/\[.*?\]/g, '') // Remove brackets
      .replace(/\(.*?\)/g, '') // Remove parentheses
      .trim()
      .slice(0, 100);

    return `${cleanTitle}\n\n${hashtags}`;
  }

  /**
   * Get posts that are suitable for a specific platform
   */
  async curateForPlatform(
    platform: 'tiktok' | 'instagram' | 'youtube-shorts',
    limit?: number
  ): Promise<CuratedContent[]> {
    const content = await this.curatePosts(limit);

    // Filter by duration based on platform limits
    const maxDuration = {
      tiktok: 60,
      instagram: 90,
      'youtube-shorts': 60,
    }[platform];

    return content.filter(item => {
      const duration = item.redditPost.duration || 0;
      return duration > 0 && duration <= maxDuration;
    });
  }

  /**
   * Add or update subreddit configurations
   */
  updateSubreddits(subreddits: SubredditConfig[]) {
    this.subreddits = subreddits;
    logCuration('Subreddits updated', { count: subreddits.length });
  }

  /**
   * Get current subreddit configurations
   */
  getSubreddits(): SubredditConfig[] {
    return this.subreddits;
  }
}

// Export singleton instance
export const redditCurator = new RedditCurator();
