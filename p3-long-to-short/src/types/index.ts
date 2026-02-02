import { z } from 'zod';

// Platform configurations
export const PlatformSchema = z.enum([
  'youtube_shorts',
  'tiktok',
  'instagram_reels',
  'linkedin',
]);

export type Platform = z.infer<typeof PlatformSchema>;

export const PlatformConfigSchema = z.object({
  name: z.string(),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']),
  maxDuration: z.number(), // in seconds
  width: z.number(),
  height: z.number(),
  format: z.string(),
  codec: z.string(),
  audioBitrate: z.string(),
  videoBitrate: z.string(),
});

export type PlatformConfig = z.infer<typeof PlatformConfigSchema>;

export const PLATFORM_CONFIGS: Record<Platform, PlatformConfig> = {
  youtube_shorts: {
    name: 'YouTube Shorts',
    aspectRatio: '9:16',
    maxDuration: 60,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  tiktok: {
    name: 'TikTok',
    aspectRatio: '9:16',
    maxDuration: 180,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  instagram_reels: {
    name: 'Instagram Reels',
    aspectRatio: '9:16',
    maxDuration: 90,
    width: 1080,
    height: 1920,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '8M',
  },
  linkedin: {
    name: 'LinkedIn',
    aspectRatio: '1:1',
    maxDuration: 60,
    width: 1080,
    height: 1080,
    format: 'mp4',
    codec: 'libx264',
    audioBitrate: '192k',
    videoBitrate: '6M',
  },
};

// Video source types
export const VideoSourceSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('youtube'),
    url: z.string().url(),
    videoId: z.string().optional(),
  }),
  z.object({
    type: z.literal('local'),
    path: z.string(),
  }),
]);

export type VideoSource = z.infer<typeof VideoSourceSchema>;

// Ingested video metadata
export const IngestedVideoSchema = z.object({
  id: z.string(),
  source: VideoSourceSchema,
  title: z.string(),
  description: z.string().optional(),
  duration: z.number(), // in seconds
  localPath: z.string(),
  audioPath: z.string().optional(),
  thumbnailPath: z.string().optional(),
  metadata: z.record(z.any()).optional(),
  createdAt: z.string().datetime(),
});

export type IngestedVideo = z.infer<typeof IngestedVideoSchema>;

// Transcription types
export const TranscriptSegmentSchema = z.object({
  id: z.number(),
  start: z.number(), // seconds
  end: z.number(), // seconds
  text: z.string(),
  confidence: z.number().optional(),
  words: z
    .array(
      z.object({
        word: z.string(),
        start: z.number(),
        end: z.number(),
        confidence: z.number().optional(),
      })
    )
    .optional(),
});

export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

export const TranscriptionSchema = z.object({
  videoId: z.string(),
  language: z.string(),
  segments: z.array(TranscriptSegmentSchema),
  fullText: z.string(),
  duration: z.number(),
  createdAt: z.string().datetime(),
});

export type Transcription = z.infer<typeof TranscriptionSchema>;

// Clip analysis types
export const ClipSuggestionSchema = z.object({
  id: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number(),
  title: z.string(),
  hook: z.string(), // First 3 seconds hook
  transcript: z.string(),
  viralScore: z.number().min(0).max(100),
  engagementFactors: z.array(z.string()),
  suggestedPlatforms: z.array(PlatformSchema),
  hashtags: z.array(z.string()),
  category: z.string(),
});

export type ClipSuggestion = z.infer<typeof ClipSuggestionSchema>;

export const AnalysisResultSchema = z.object({
  videoId: z.string(),
  clips: z.array(ClipSuggestionSchema),
  totalClipsFound: z.number(),
  processingTime: z.number(),
  model: z.string(),
  createdAt: z.string().datetime(),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

// Clipped video
export const ClippedVideoSchema = z.object({
  id: z.string(),
  sourceVideoId: z.string(),
  clipSuggestionId: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number(),
  outputPath: z.string(),
  title: z.string(),
  createdAt: z.string().datetime(),
});

export type ClippedVideo = z.infer<typeof ClippedVideoSchema>;

// Caption types
export const CaptionStyleSchema = z.object({
  fontName: z.string().default('Arial'),
  fontSize: z.number().default(48),
  primaryColor: z.string().default('&HFFFFFF'), // ASS format: &HBBGGRR
  outlineColor: z.string().default('&H000000'),
  outlineWidth: z.number().default(2),
  shadowColor: z.string().default('&H000000'),
  shadowDepth: z.number().default(1),
  bold: z.boolean().default(true),
  italic: z.boolean().default(false),
  alignment: z.number().default(2), // 2 = bottom center
  marginV: z.number().default(50),
  marginL: z.number().default(20),
  marginR: z.number().default(20),
});

export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const CaptionSchema = z.object({
  clipId: z.string(),
  format: z.enum(['srt', 'ass']),
  outputPath: z.string(),
  segments: z.array(TranscriptSegmentSchema),
  style: CaptionStyleSchema.optional(),
  createdAt: z.string().datetime(),
});

export type Caption = z.infer<typeof CaptionSchema>;

// Export types
export const ExportedVideoSchema = z.object({
  id: z.string(),
  clipId: z.string(),
  platform: PlatformSchema,
  outputPath: z.string(),
  width: z.number(),
  height: z.number(),
  duration: z.number(),
  fileSize: z.number(),
  hasCaptions: z.boolean(),
  metadata: z.object({
    title: z.string(),
    description: z.string().optional(),
    hashtags: z.array(z.string()),
  }),
  createdAt: z.string().datetime(),
});

export type ExportedVideo = z.infer<typeof ExportedVideoSchema>;

// Pipeline state
export const PipelineStateSchema = z.object({
  id: z.string(),
  status: z.enum([
    'pending',
    'ingesting',
    'transcribing',
    'analyzing',
    'clipping',
    'captioning',
    'exporting',
    'completed',
    'failed',
  ]),
  source: VideoSourceSchema,
  ingestedVideo: IngestedVideoSchema.optional(),
  transcription: TranscriptionSchema.optional(),
  analysis: AnalysisResultSchema.optional(),
  clips: z.array(ClippedVideoSchema).optional(),
  captions: z.array(CaptionSchema).optional(),
  exports: z.array(ExportedVideoSchema).optional(),
  error: z.string().optional(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});

export type PipelineState = z.infer<typeof PipelineStateSchema>;

// Processing options
export const ProcessingOptionsSchema = z.object({
  maxClips: z.number().default(10),
  minClipDuration: z.number().default(15),
  maxClipDuration: z.number().default(60),
  platforms: z.array(PlatformSchema).default(['youtube_shorts', 'tiktok']),
  generateCaptions: z.boolean().default(true),
  captionFormat: z.enum(['srt', 'ass']).default('ass'),
  captionStyle: CaptionStyleSchema.optional(),
  language: z.string().default('en'),
  outputDir: z.string().optional(),
});

export type ProcessingOptions = z.infer<typeof ProcessingOptionsSchema>;
