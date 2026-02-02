// ============================================
// P4: Podcast Clip Factory - Type Definitions
// ============================================

export interface PodcastSource {
  type: 'rss' | 'youtube' | 'file';
  url?: string;
  filePath?: string;
  title?: string;
}

export interface PodcastEpisode {
  id: string;
  title: string;
  description?: string;
  publishDate?: Date;
  duration?: number;
  audioUrl?: string;
  localPath?: string;
  source: PodcastSource;
}

export interface TranscriptWord {
  word: string;
  start: number;  // seconds
  end: number;    // seconds
  confidence?: number;
}

export interface TranscriptSegment {
  id: number;
  text: string;
  start: number;  // seconds
  end: number;    // seconds
  words?: TranscriptWord[];
  speaker?: string;
}

export interface Transcript {
  episodeId: string;
  language: string;
  duration: number;
  segments: TranscriptSegment[];
  fullText: string;
}

export interface ViralFactors {
  emotionIntensity: number;      // 0-10: Strong emotions detected
  questionAsked: boolean;        // Did someone ask a compelling question?
  controversialStatement: boolean; // Is this a hot take?
  personalStory: boolean;        // Is this a personal anecdote?
  reactionMoment: boolean;       // Laugh, shock, or strong reaction?
  hookStrength: number;          // 0-10: How strong is the first 3 seconds?
  quotability: number;           // 0-10: Can this be quoted/shared?
  relatability: number;          // 0-10: How relatable to general audience?
  uniqueInsight: boolean;        // Novel perspective or information?
  callToAction: boolean;         // Does it prompt engagement?
}

export interface ViralScore {
  overall: number;               // 0-10: Combined viral potential
  factors: ViralFactors;
  reasoning: string;             // GPT-4 explanation
  suggestedCaption?: string;     // Social media caption
  suggestedHashtags?: string[];  // Relevant hashtags
}

export interface ClipCandidate {
  id: string;
  episodeId: string;
  startTime: number;             // seconds
  endTime: number;               // seconds
  duration: number;              // seconds
  segments: TranscriptSegment[];
  text: string;
  viralScore?: ViralScore;
}

export interface ProcessedClip {
  id: string;
  candidate: ClipCandidate;
  audioPath: string;
  videoPath?: string;
  captionsPath?: string;
  thumbnailPath?: string;
  metadata: ClipMetadata;
}

export interface ClipMetadata {
  title: string;
  description: string;
  caption: string;
  hashtags: string[];
  viralScore: number;
  duration: number;
  createdAt: Date;
}

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number;
  fontColor: string;
  backgroundColor: string;
  position: 'top' | 'center' | 'bottom';
  animation: 'none' | 'fade' | 'pop' | 'highlight';
}

export interface VideoConfig {
  width: number;
  height: number;
  fps: number;
  backgroundType: 'solid' | 'gradient' | 'video' | 'image';
  backgroundColor?: string;
  backgroundMedia?: string;
  captionStyle: CaptionStyle;
}

export interface PipelineConfig {
  minClipDuration: number;
  maxClipDuration: number;
  viralScoreThreshold: number;
  maxClipsPerEpisode: number;
  outputDir: string;
  videoConfig: VideoConfig;
}

export interface ProcessingResult {
  episodeId: string;
  episodeTitle: string;
  totalCandidates: number;
  processedClips: ProcessedClip[];
  errors: string[];
}

// RSS Feed Types
export interface RSSFeedItem {
  title: string;
  link?: string;
  pubDate?: string;
  enclosure?: {
    url: string;
    type?: string;
    length?: string;
  };
  itunes?: {
    duration?: string;
    summary?: string;
    episode?: string;
    season?: string;
  };
  guid?: string;
  content?: string;
}

export interface RSSFeed {
  title: string;
  description?: string;
  link?: string;
  items: RSSFeedItem[];
}
