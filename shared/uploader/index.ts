/**
 * Shared Multi-Platform Video Uploader
 * 
 * Centralized upload logic for all 6 projects.
 * Import from here instead of duplicating in each project.
 * 
 * Supported platforms:
 * - YouTube Shorts (OAuth 2.0 + YouTube Data API v3)
 * - TikTok (Content Posting API)
 * - Instagram Reels (Graph API -- requires public video URL)
 */

import { createReadStream, statSync, readFileSync } from 'fs';
import { config, getAvailablePlatforms } from '../config/index.js';

// ─── Types ──────────────────────────────────────────────

export interface UploadMetadata {
  title: string;
  description: string;
  tags: string[];
  privacyStatus?: 'private' | 'unlisted' | 'public';
  videoUrl?: string;    // Public URL for Instagram Graph API
  categoryId?: string;  // YouTube category
}

export interface UploadResult {
  platform: 'youtube' | 'tiktok' | 'instagram';
  videoId: string;
  url: string;
  uploadedAt: Date;
  status: 'pending' | 'processing' | 'published' | 'failed';
  error?: string;
}

// ─── YouTube ────────────────────────────────────────────

export async function uploadToYouTube(
  filePath: string,
  metadata: UploadMetadata
): Promise<UploadResult> {
  const { clientId, clientSecret, refreshToken } = config.youtube;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('YouTube: Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN');
  }

  console.log(`[YouTube] Uploading: ${metadata.title}`);

  const { google } = await import('googleapis');

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const { credentials } = await oauth2Client.refreshAccessToken();
  oauth2Client.setCredentials(credentials);

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });

  const fileSize = statSync(filePath).size;
  console.log(`[YouTube] File: ${(fileSize / 1024 / 1024).toFixed(1)} MB`);

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: metadata.title.slice(0, 100),
        description: metadata.description.slice(0, 5000),
        tags: metadata.tags.slice(0, 30),
        categoryId: metadata.categoryId || '22',
        defaultLanguage: 'en',
      },
      status: {
        privacyStatus: metadata.privacyStatus || 'private',
        selfDeclaredMadeForKids: false,
        embeddable: true,
      },
    },
    media: {
      body: createReadStream(filePath),
    },
  });

  const videoId = res.data.id!;
  const url = `https://youtube.com/shorts/${videoId}`;
  console.log(`[YouTube] ✅ Uploaded: ${url}`);

  return {
    platform: 'youtube',
    videoId,
    url,
    uploadedAt: new Date(),
    status: 'processing',
  };
}

// ─── TikTok ─────────────────────────────────────────────

export async function uploadToTikTok(
  filePath: string,
  metadata: UploadMetadata
): Promise<UploadResult> {
  let { accessToken } = config.tiktok;
  const { openId } = config.tiktok;

  if (!accessToken) {
    throw new Error('TikTok: Missing TIKTOK_ACCESS_TOKEN');
  }

  console.log(`[TikTok] Uploading: ${metadata.title}`);

  const fileSize = statSync(filePath).size;
  const caption = `${metadata.title}\n\n${metadata.description}`.slice(0, 2200);

  // Step 1: Init upload
  const initRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      post_info: {
        title: caption,
        privacy_level: 'SELF_ONLY',
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
        video_cover_timestamp_ms: 1000,
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: fileSize,
        chunk_size: fileSize,
        total_chunk_count: 1,
      },
    }),
  });

  if (!initRes.ok) {
    // Try refreshing token
    console.log('[TikTok] Init failed, trying token refresh...');
    accessToken = await refreshTikTokToken();

    const retryRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        post_info: {
          title: caption,
          privacy_level: 'SELF_ONLY',
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: fileSize,
          chunk_size: fileSize,
          total_chunk_count: 1,
        },
      }),
    });

    if (!retryRes.ok) {
      throw new Error(`TikTok init failed after refresh: ${await retryRes.text()}`);
    }
  }

  const initData = await initRes.json() as any;

  if (initData.error?.code && initData.error.code !== 'ok') {
    throw new Error(`TikTok: ${initData.error.message}`);
  }

  const uploadUrl = initData.data.upload_url;
  const publishId = initData.data.publish_id;

  // Step 2: Upload file
  const videoBuffer = readFileSync(filePath);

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
    throw new Error(`TikTok upload failed: ${await uploadRes.text()}`);
  }

  console.log(`[TikTok] ✅ Uploaded, publish_id: ${publishId}`);

  return {
    platform: 'tiktok',
    videoId: publishId,
    url: `https://www.tiktok.com/@user/video/${publishId}`,
    uploadedAt: new Date(),
    status: 'processing',
  };
}

async function refreshTikTokToken(): Promise<string> {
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

  const data = await res.json() as any;
  if (!data.access_token) {
    throw new Error(`TikTok token refresh failed: ${data.error || JSON.stringify(data)}`);
  }

  console.log('[TikTok] ✅ Token refreshed');
  return data.access_token;
}

// ─── Instagram ──────────────────────────────────────────

export async function uploadToInstagram(
  filePath: string,
  metadata: UploadMetadata
): Promise<UploadResult> {
  const { accessToken, businessAccountId } = config.instagram;

  if (!accessToken || !businessAccountId) {
    throw new Error('Instagram: Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_BUSINESS_ACCOUNT_ID');
  }

  if (!metadata.videoUrl) {
    throw new Error('Instagram Graph API requires a public video URL (videoUrl in metadata)');
  }

  console.log(`[Instagram] Uploading Reel: ${metadata.title.slice(0, 50)}...`);

  const caption = `${metadata.title}\n\n${metadata.tags.map(t => `#${t}`).join(' ')}`.slice(0, 2200);

  // Step 1: Create container
  const containerRes = await fetch(
    `https://graph.facebook.com/v19.0/${businessAccountId}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'REELS',
        video_url: metadata.videoUrl,
        caption,
        share_to_feed: true,
        access_token: accessToken,
      }),
    }
  );

  const containerData = await containerRes.json() as any;
  if (!containerData.id) {
    throw new Error(`Instagram container failed: ${containerData.error?.message || JSON.stringify(containerData)}`);
  }

  const containerId = containerData.id;

  // Step 2: Poll for processing
  let status = 'IN_PROGRESS';
  let attempts = 0;

  while (status === 'IN_PROGRESS' && attempts < 30) {
    await new Promise(r => setTimeout(r, 5000));
    attempts++;

    const statusRes = await fetch(
      `https://graph.facebook.com/v19.0/${containerId}?fields=status_code&access_token=${accessToken}`
    );
    const statusData = await statusRes.json() as any;
    status = statusData.status_code || 'ERROR';
    console.log(`[Instagram] Processing ${attempts}/30: ${status}`);
  }

  if (status !== 'FINISHED') {
    throw new Error(`Instagram processing failed: ${status}`);
  }

  // Step 3: Publish
  const publishRes = await fetch(
    `https://graph.facebook.com/v19.0/${businessAccountId}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creation_id: containerId, access_token: accessToken }),
    }
  );

  const publishData = await publishRes.json() as any;
  if (!publishData.id) {
    throw new Error(`Instagram publish failed: ${publishData.error?.message || JSON.stringify(publishData)}`);
  }

  console.log(`[Instagram] ✅ Reel published: ${publishData.id}`);

  return {
    platform: 'instagram',
    videoId: publishData.id,
    url: `https://www.instagram.com/reel/${publishData.id}/`,
    uploadedAt: new Date(),
    status: 'published',
  };
}

// ─── Multi-Platform ─────────────────────────────────────

/**
 * Upload to all platforms that have credentials configured.
 * Returns results for each attempted platform.
 */
export async function uploadToAll(
  filePath: string,
  metadata: UploadMetadata
): Promise<UploadResult[]> {
  const available = getAvailablePlatforms();
  console.log(`\n📤 Uploading to: ${available.join(', ') || 'NO PLATFORMS CONFIGURED'}\n`);

  const results: UploadResult[] = [];

  if (available.includes('youtube')) {
    try {
      results.push(await uploadToYouTube(filePath, metadata));
    } catch (e) {
      console.error(`[YouTube] ❌ ${(e as Error).message}`);
      results.push({ platform: 'youtube', videoId: '', url: '', uploadedAt: new Date(), status: 'failed', error: (e as Error).message });
    }
  }

  if (available.includes('tiktok')) {
    try {
      results.push(await uploadToTikTok(filePath, metadata));
    } catch (e) {
      console.error(`[TikTok] ❌ ${(e as Error).message}`);
      results.push({ platform: 'tiktok', videoId: '', url: '', uploadedAt: new Date(), status: 'failed', error: (e as Error).message });
    }
  }

  if (available.includes('instagram') && metadata.videoUrl) {
    try {
      results.push(await uploadToInstagram(filePath, metadata));
    } catch (e) {
      console.error(`[Instagram] ❌ ${(e as Error).message}`);
      results.push({ platform: 'instagram', videoId: '', url: '', uploadedAt: new Date(), status: 'failed', error: (e as Error).message });
    }
  }

  console.log(`\n📊 Results: ${results.filter(r => r.status !== 'failed').length}/${results.length} succeeded\n`);
  return results;
}

/**
 * Check which platforms are ready for uploads
 */
export function checkPlatformStatus(): void {
  const available = getAvailablePlatforms();

  console.log('\n📋 Platform Status:');
  console.log(`  YouTube:   ${config.youtube.clientId && config.youtube.refreshToken ? '✅ Ready' : '❌ Missing credentials'}`);
  console.log(`  TikTok:    ${config.tiktok.clientKey && config.tiktok.accessToken ? '✅ Ready' : '❌ Missing credentials'}`);
  console.log(`  Instagram: ${config.instagram.accessToken && config.instagram.businessAccountId ? '✅ Ready' : '⚠️  Needs INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_BUSINESS_ACCOUNT_ID'}`);
  console.log(`  Twitter:   ${config.twitter.apiKey && config.twitter.accessToken ? '✅ Ready' : '❌ Missing credentials'}`);
  console.log(`\n  Available: ${available.join(', ') || 'none'}\n`);
}
