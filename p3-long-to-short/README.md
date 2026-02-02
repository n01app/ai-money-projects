# 🎬 P3: Long-to-Short Video Converter

Transform long-form videos (podcasts, interviews, vlogs) into **10+ viral short-form clips** optimized for each platform.

## ✨ Features

- **🎥 Video Ingestion**: YouTube download or local file processing
- **🎙️ AI Transcription**: OpenAI Whisper for accurate transcription
- **🔍 Viral Clip Detection**: GPT-4 analyzes transcript to find the most engaging moments
- **✂️ Smart Clipping**: FFmpeg-powered precise video cutting
- **📝 Auto Captions**: SRT/ASS subtitle generation with trendy styles
- **📤 Multi-Platform Export**: Optimized for YouTube Shorts, TikTok, Instagram Reels, LinkedIn

## 📊 Platform Specifications

| Platform | Aspect Ratio | Max Duration | Resolution |
|----------|-------------|--------------|------------|
| YouTube Shorts | 9:16 | 60s | 1080x1920 |
| TikTok | 9:16 | 180s | 1080x1920 |
| Instagram Reels | 9:16 | 90s | 1080x1920 |
| LinkedIn | 1:1 | 60s | 1080x1080 |

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- FFmpeg installed (`brew install ffmpeg`)
- yt-dlp installed (`brew install yt-dlp`)
- OpenAI API key

### Installation

```bash
cd p3-long-to-short
npm install
cp .env.example .env
# Edit .env with your OpenAI API key
```

### Usage

#### Full Pipeline (Recommended)

Process a video through the complete pipeline:

```bash
# From YouTube
npm run full-pipeline -- "https://youtube.com/watch?v=YOUR_VIDEO_ID"

# From local file
npm run full-pipeline -- ./my-podcast.mp4

# With options
npm run full-pipeline -- "https://youtube.com/watch?v=xxx" \
  --max-clips 5 \
  --platforms youtube_shorts,tiktok \
  --language en
```

#### Step-by-Step Processing

```bash
# 1. Download/Ingest video
npm run ingest -- "https://youtube.com/watch?v=xxx"
# Returns: Video ID (e.g., "abc123xyz")

# 2. Transcribe with Whisper
npm run transcribe -- abc123xyz

# 3. Analyze for viral clips
npm run analyze -- abc123xyz --max-clips 10

# 4. Create video clips
npm run clip -- abc123xyz

# 5. Export to platforms
npm run export -- abc123xyz --platforms youtube_shorts,tiktok
```

### Programmatic Usage

```typescript
import { pipelineOrchestrator } from './src/index.js';

const result = await pipelineOrchestrator.run(
  'https://youtube.com/watch?v=xxx',
  {
    maxClips: 10,
    minClipDuration: 15,
    maxClipDuration: 60,
    platforms: ['youtube_shorts', 'tiktok', 'instagram_reels'],
    generateCaptions: true,
    captionFormat: 'ass',
    language: 'en',
  }
);

console.log(`Created ${result.clips?.length} clips`);
console.log(`Exported ${result.exports?.length} videos`);
```

## 📁 Output Structure

```
output/
└── {video-id}/
    ├── pipeline-state.json      # Full pipeline state
    ├── clips/
    │   ├── clip1_title.mp4      # Raw clips
    │   ├── clip1_title.ass      # Captions
    │   └── ...
    └── exports/
        ├── youtube_shorts/
        │   └── clip1_title.mp4
        ├── tiktok/
        │   └── clip1_title.mp4
        ├── instagram_reels/
        │   └── clip1_title.mp4
        └── linkedin/
            └── clip1_title.mp4
```

## 🔧 Configuration

### Environment Variables

```env
# OpenAI
OPENAI_API_KEY=sk-your-key

# Tools (optional if in PATH)
YTDLP_PATH=/usr/local/bin/yt-dlp
FFMPEG_PATH=/usr/local/bin/ffmpeg

# Defaults
DEFAULT_MAX_CLIPS=10
MIN_CLIP_DURATION=15
MAX_CLIP_DURATION=60
WHISPER_MODEL=whisper-1
GPT_MODEL=gpt-4-turbo-preview
```

### Caption Styles

Built-in presets: `default`, `tiktok`, `youtube`, `minimal`, `bold`, `highlight`

```typescript
import { captionGenerator, CAPTION_PRESETS } from './src/index.js';

// Use preset
const style = CAPTION_PRESETS.tiktok;

// Or customize
const customStyle = {
  fontName: 'Montserrat Bold',
  fontSize: 60,
  primaryColor: '&HFFFFFF',
  outlineColor: '&H000000',
  outlineWidth: 4,
  alignment: 5, // center
  marginV: 50,
};
```

## 🏗️ Architecture

```
src/
├── ingestion/        # Video download/processing
│   ├── youtube-downloader.ts
│   └── local-ingester.ts
├── transcriber/      # Whisper API integration
│   └── whisper-client.ts
├── analyzer/         # GPT-4 clip analysis
│   └── clip-finder.ts
├── clipper/          # FFmpeg video clipping
│   └── video-clipper.ts
├── captions/         # Subtitle generation
│   └── caption-generator.ts
├── exporter/         # Multi-platform export
│   └── multi-format-exporter.ts
├── pipeline/         # Orchestration
│   └── orchestrator.ts
├── cli/              # Command-line tools
└── types/            # TypeScript types
```

## 🎯 How It Works

1. **Ingestion**: Download from YouTube using yt-dlp or process local file
2. **Audio Extraction**: Extract audio track for transcription
3. **Transcription**: Send to OpenAI Whisper API (handles files >25MB by chunking)
4. **Analysis**: GPT-4 analyzes transcript to find:
   - Strong hooks (first 3 seconds)
   - Complete story arcs
   - Emotional peaks
   - Educational nuggets
   - Quotable moments
5. **Clipping**: FFmpeg extracts clips at precise timestamps
6. **Captions**: Generate SRT/ASS subtitles with word-level timing
7. **Export**: Resize/crop for each platform, burn in captions

## 📈 Viral Score Factors

The AI considers these when scoring clips:
- Hook strength (first 3 seconds)
- Emotional content
- Surprise/controversy
- Educational value
- Quotability
- Story completion
- Platform relevance

## 🛠️ API Reference

### VideoIngestionService

```typescript
const video = await videoIngestionService.ingest({
  type: 'youtube',
  url: 'https://youtube.com/watch?v=xxx'
});
```

### WhisperTranscriber

```typescript
const transcription = await whisperTranscriber.transcribe(video, 'en');
```

### ClipFinder

```typescript
const analysis = await clipFinder.findClips(transcription, {
  maxClips: 10,
  minClipDuration: 15,
  maxClipDuration: 60,
});
```

### VideoClipper

```typescript
const clips = await videoClipper.createClips(video, analysis);
```

### CaptionGenerator

```typescript
const captions = await captionGenerator.generateCaptionsForClips(
  clips, transcription, analysis.clips, 'ass'
);
```

### MultiFormatExporter

```typescript
const exports = await multiFormatExporter.exportAllClips(
  clips, analysis.clips, captions,
  { platforms: ['youtube_shorts', 'tiktok'], burnCaptions: true }
);
```

## 📜 License

MIT

## 🤝 Contributing

1. Fork the repo
2. Create your feature branch
3. Commit changes
4. Push to branch
5. Open a Pull Request
