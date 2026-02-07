/**
 * Video Uploader Module
 * Real implementations for YouTube, TikTok, and Instagram
 * 
 * Uses credentials from master .env:
 * - YouTube: OAuth 2.0 (client_id + client_secret + refresh_token)
 * - TikTok: Content Posting API (client_key + access_token)
 * - Instagram: Graph API (access_token + business_account_id)
 */

import { createReadStream, statSync } from 'fs';
import { logger } from '../utils/logger.js';
import { config, getAvailablePlatforms } from '../../../../shared/config/index.js';
import type { GeneratedVideo, UploadResult } from '../types/index.js';

// ─── YouTube Upload (googleapis OAuth 2.0) ──────────────────

/**
 * Upload video to YouTube Shorts via YouTube Data API v3.
 * Uses OAuth 2.0 with refresh_token for unattended uploads.
 */
export async function uploadToYouTube(
  video: GeneratedVideo,
  metadata: {
    title: string;
    description: string;
    tags: string[];
    categoryId?: string;
    privacyStatus?: 'private' | 'unlisted' | 'public';
  }
): Promise<UploadResult> {
  const { clientId, clientSecret, refreshToken } = config.youtube;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('YouTube credentials missing. Set YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN in .env');
  }

  logger.info(`Uploading to YouTube: ${metadata.title}`);

  // Dynamic import googleapis (heavy dependency)
  const { google } = await import('googleapis');

  // Create OAuth2 client with refresh token
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  // Refresh access token
  const { credentials } = await oauth2Client.refreshAccessToken();
  oauth2Client.setCredentials(credentials);

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });

  const fileSize = statSync(video.filePath).size;
  logger.info(`File size: ${(fileSize / 1024 / 1024).toFixed(1)} MB`);

  // Upload with resumable upload
  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: metadata.title.slice(0, 100),
        description: metadata.description.slice(0, 5000),
        tags: metadata.tags.slice(0, 30),
        categoryId: metadata.categoryId || '22', // People & Blogs
        defaultLanguage: 'en',
      },
      status: {
        privacyStatus: metadata.privacyStatus || 'private', // Start private, go public manually
        selfDeclaredMadeForKids: false,
        embeddable: true,
      },
    },
    media: {
      body: createReadStream(video.filePath),
    },
  });

  const videoId = res.data.id!;
  const url = `https://youtube.com/shorts/${videoId}`;

  logger.info(`✅ YouTube upload complete: ${url}`);

  return {
    platform: 'youtube',
    videoId,
    url,
    uploadedAt: new Date(),
    status: 'processing', // YouTube processes after upload
  };
}

// ─── TikTok Upload (Content Posting API) ──────────────────

/**
 * Upload video to TikTok via Content Posting API.
 * Uses direct post (FILE_UPLOAD) method.
 * 
 * Flow: 
 * 1. Initialize upload → get upload_url
 * 2. Upload video file to upload_url
 * 3. TikTok processes and publishes
 */
export async function uploadToTikTok(
  video: GeneratedVideo,
  metadata: {
    title: string;
    description: string;
  }
): Promise<UploadResult> {
  const { accessToken, openId } = config.tiktok;

  if (!accessToken) {
    throw new Error('TikTok credentials missing. Set TIKTOK_ACCESS_TOKEN in .env');
  }

  logger.info(`Uploading to TikTok: ${metadata.title}`);

  const fileSize = statSync(video.filePath).size;
  const caption = `${metadata.title}\n\n${metadata.description}`.slice(0, 2200);

  // Step 1: Initialize upload
  const initRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      post_info: {
        title: caption,
        privacy_level: 'SELF_ONLY', // Start private, change manually
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
        video_cover_timestamp_ms: 1000,
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: fileSize,
        chunk_size: fileSize, // Single chunk for files < 64MB
        total_chunk_count: 1,
      },
    }),
  });

  if (!initRes.ok) {
    const err = await initRes.text();
    throw new Error(`TikTok init failed (${initRes.status}): ${err}`);
  }

  const initData = await initRes.json() as {
    data?: { publish_id: string; upload_url: string };
    error?: { code: string; message: string };
  };

  if (initData.error?.code && initData.error.code !== 'ok') {
    throw new Error(`TikTok init error: ${initData.error.message}`);
  }

  const uploadUrl = initData.data!.upload_url;
  const publishId = initData.data!.publish_id;

  // Step 2: Upload the video file
  const { readFileSync } = await import('fs');
  const videoBuffer = readFileSync(video.filePath);

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(fileSize),
      'Content-Range': `bytes 0-${fileSize - 1}/${fileSize}`,
    },
    body: videoBuffer,
  });

  if (!uploadRes.ok) {
    throw new Error(`TikTok upload failed (${uploadRes.status}): ${await uploadRes.text()}`);
  }

  logger.info(`✅ TikTok upload complete, publish_id: ${publishId}`);

  return {
    platform: 'tiktok',
    videoId: publishId,
    url: `https://www.tiktok.com/@${openId}/video/${publishId}`,
    uploadedAt: new Date(),
    status: 'processing',
  };
}

/**
 * Refresh TikTok access token using refresh_token
 */
export async function refreshTikTokToken(): Promise<string> {
  const { clientKey, clientSecret, refreshToken } = config.tiktok;

  const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });

  const data = await res.json() as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
  };

  if (!data.access_token) {
    throw new Error(`TikTok token refresh failed: ${data.error || 'unknown'}`);
  }

  logger.info('✅ TikTok access token refreshed');
  return data.access_token;
}

// ─── Instagram Reels Upload (Graph API) ──────────────────

/**
 * Upload video as Instagram Reel via Instagram Graph API.
 * 
 * Flow:
 * 1. Create media container with video URL
 * 2. Wait for processing
 * 3. Publish the container
 * 
 * Note: Instagram Graph API requires the video to be accessible via URL.
 * For local files, you need to either:
 * - Host it temporarily (S3, public server)
 * - Use the /media endpoint with a public URL
 */
export async function uploadToInstagram(
  video: GeneratedVideo,
  metadata: {
    caption: string;
    videoUrl?: string; // Public URL required by Graph API
  }
): Promise<UploadResult> {
  const { accessToken, businessAccountId } = config.instagram;

  if (!accessToken || !businessAccountId) {
    throw new Error('Instagram credentials missing. Set INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_BUSINESS_ACCOUNT_ID in .env');
  }

  if (!metadata.videoUrl) {
    throw new Error('Instagram Graph API requires a public video URL. Upload to S3/CDN first, or set videoUrl in metadata.');
  }

  logger.info(`Uploading to Instagram Reels: ${metadata.caption.slice(0, 50)}...`);

  // Step 1: Create media container (Reel)
  const containerRes = await fetch(
    `https://graph.facebook.com/v19.0/${businessAccountId}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'REELS',
        video_url: metadata.videoUrl,
        caption: metadata.caption.slice(0, 2200),
        share_to_feed: true,
        access_token: accessToken,
      }),
    }
  );

  const containerData = await containerRes.json() as { id?: string; error?: { message: string } };

  if (!containerData.id) {
    throw new Error(`Instagram container creation failed: ${containerData.error?.message || 'unknown'}`);
  }

  const containerId = containerData.id;
  logger.info(`Container created: ${containerId}, waiting for processing...`);

  // Step 2: Wait for processing (poll status)
  let status = 'IN_PROGRESS';
  let attempts = 0;

  while (status === 'IN_PROGRESS' && attempts < 30) {
    await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5s
    attempts++;

    const statusRes = await fetch(
      `https://graph.facebook.com/v19.0/${containerId}?fields=status_code&access_token=${accessToken}`
    );
    const statusData = await statusRes.json() as { status_code?: string };
    status = statusData.status_code || 'ERROR';

    logger.info(`Processing attempt ${attempts}/30: ${status}`);
  }

  if (status !== 'FINISHED') {
    throw new Error(`Instagram processing failed with status: ${status}`);
  }

  // Step 3: Publish
  const publishRes = await fetch(
    `https://graph.facebook.com/v19.0/${businessAccountId}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creation_id: containerId,
        access_token: accessToken,
      }),
    }
  );

  const publishData = await publishRes.json() as { id?: string; error?: { message: string } };

  if (!publishData.id) {
    throw new Error(`Instagram publish failed: ${publishData.error?.message || 'unknown'}`);
  }

  logger.info(`✅ Instagram Reel published: ${publishData.id}`);

  return {
    platform: 'instagram',
    videoId: publishData.id,
    url: `https://www.instagram.com/reel/${publishData.id}/`,
    uploadedAt: new Date(),
    status: 'published',
  };
}

// ─── Multi-Platform Upload ──────────────────────────────

/**
 * Upload to all configured platforms.
 * Skips platforms without credentials, logs results.
 */
export async function uploadToAllPlatforms(
  video: GeneratedVideo,
  metadata: {
    title: string;
    description: string;
    tags: string[];
    videoUrl?: string; // For Instagram (public URL)
  }
): Promise<UploadResult[]> {
  const results: UploadResult[] = [];
  const available = getAvailablePlatforms();

  logger.info(`Available platforms: ${available.join(', ') || 'none configured'}`);

  // YouTube
  if (available.includes('youtube')) {
    try {
      const result = await uploadToYouTube(video, {
        title: metadata.title,
        description: metadata.description,
        tags: metadata.tags,
        privacyStatus: 'private',
      });
      results.push(result);
    } catch (error) {
      logger.error(`YouTube upload failed: ${(error as Error).message}`);
    }
  }

  // TikTok
  if (available.includes('tiktok')) {
    try {
      const result = await uploadToTikTok(video, {
        title: metadata.title,
        description: `${metadata.tags.map(t => `#${t}`).join(' ')}`,
      });
      results.push(result);
    } catch (error) {
      logger.error(`TikTok upload failed: ${(error as Error).message}`);
    }
  }

  // Instagram
  if (available.includes('instagram') && metadata.videoUrl) {
    try {
      const result = await uploadToInstagram(video, {
        caption: `${metadata.title}\n\n${metadata.tags.map(t => `#${t}`).join(' ')}`,
        videoUrl: metadata.videoUrl,
      });
      results.push(result);
    } catch (error) {
      logger.error(`Instagram upload failed: ${(error as Error).message}`);
    }
  }

  logger.info(`Upload complete: ${results.length}/${available.length} platforms succeeded`);
  return results;
}

/**
 * Generate optimized metadata for each platform
 */
export function generatePlatformMetadata(
  storyTitle: string,
  subreddit: string
): {
  youtube: { title: string; description: string; tags: string[] };
  tiktok: { title: string; description: string };
  instagram: { caption: string };
} {
  const hashtags = [
    '#reddit',
    '#redditstories',
    '#storytime',
    `#${subreddit.toLowerCase()}`,
    '#viral',
    '#fyp',
    '#foryou',
  ];

  return {
    youtube: {
      title: `${storyTitle.slice(0, 80)}... | Reddit Stories`,
      description: `
🔔 Subscribe for more Reddit stories!

Original story from r/${subreddit}

${hashtags.join(' ')}

---
This video was created using AI narration.
      `.trim(),
      tags: ['reddit', 'stories', 'storytime', subreddit, 'reddit stories', 'aita'],
    },
    tiktok: {
      title: storyTitle.slice(0, 100),
      description: `${hashtags.slice(0, 5).join(' ')} Part 1`,
    },
    instagram: {
      caption: `${storyTitle.slice(0, 150)}...\n\n${hashtags.join(' ')}\n\n🎧 Follow for more!`,
    },
  };
}
