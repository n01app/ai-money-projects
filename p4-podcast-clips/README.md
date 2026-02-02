# 🎙️ P4: Podcast Clip Factory

Extract viral moments from podcasts automatically and format them for social media.

## Features

- **Multi-source Ingestion**: RSS feeds, YouTube videos, local audio files
- **AI Transcription**: Full episode transcription with Whisper (word-level timestamps)
- **Viral Score Algorithm**: GPT-4 powered analysis to find shareable moments
- **Auto Clip Extraction**: Intelligent 30-90 second clip selection
- **Video Assembly**: Vertical videos with animated captions for TikTok/Reels/Shorts

## Quick Start

```bash
# Install dependencies
npm install

# Setup environment
cp .env.example .env
# Add your OPENAI_API_KEY to .env

# Check dependencies
npm run pipeline -- check

# Process a YouTube podcast
npm run pipeline -- process "https://www.youtube.com/watch?v=VIDEO_ID"

# Process an RSS feed
npm run pipeline -- process "https://podcast.example.com/feed.xml"

# Process a local file
npm run pipeline -- process "./my-podcast.mp3"
```

## Requirements

- **Node.js** 18+
- **FFmpeg** (for audio/video processing)
- **yt-dlp** (for YouTube downloads, optional)
- **OpenAI API Key** (for Whisper + GPT-4)

### Installing Dependencies

```bash
# macOS
brew install ffmpeg yt-dlp

# Ubuntu/Debian
sudo apt install ffmpeg
pip install yt-dlp

# Windows
choco install ffmpeg yt-dlp
```

## CLI Commands

### Full Pipeline

```bash
# Process a podcast source
npm run pipeline -- process <source> [options]

# Options:
#   -o, --output <dir>          Output directory (default: ./output)
#   --min-duration <seconds>    Minimum clip duration (default: 30)
#   --max-duration <seconds>    Maximum clip duration (default: 90)
#   --threshold <score>         Viral score threshold 0-10 (default: 7)
#   --max-clips <count>         Max clips per episode (default: 10)
#   --language <code>           Transcription language (e.g., en, es)
#   --skip-video                Skip video assembly
```

### Individual Commands

```bash
# Ingest podcast (download audio)
npm run ingest -- <source> [-o output] [-l limit]

# Transcribe audio
npm run transcribe -- <audio> [-o output] [-l language]

# Analyze for viral moments
npm run analyze -- <transcript.json> [--threshold 7] [--quick]

# Extract audio clips
npm run clip -- <audio> -s <start> -e <end> [-o output]

# Process into video
npm run process -- <audio> [-c captions.json] [--quality medium]
```

## Pipeline Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    PODCAST CLIP FACTORY                      │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌────────┐│
│  │ INGEST   │───▶│TRANSCRIBE│───▶│ ANALYZE  │───▶│ CLIP   ││
│  │          │    │          │    │          │    │        ││
│  │ RSS      │    │ Whisper  │    │ GPT-4    │    │ FFmpeg ││
│  │ YouTube  │    │ API      │    │ Scoring  │    │        ││
│  │ Files    │    │          │    │          │    │        ││
│  └──────────┘    └──────────┘    └──────────┘    └────────┘│
│                                                       │      │
│                                                       ▼      │
│                                              ┌────────────┐  │
│                                              │  PROCESS   │  │
│                                              │            │  │
│                                              │ Video +    │  │
│                                              │ Captions   │  │
│                                              └────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Viral Score Factors

The GPT-4 analysis evaluates clips on these criteria:

| Factor | Weight | Description |
|--------|--------|-------------|
| **Hook Strength** | 20% | How attention-grabbing are the first 3 seconds? |
| **Emotion Intensity** | 15% | Strong feelings (excitement, outrage, vulnerability) |
| **Quotability** | 15% | Can this be easily quoted/shared as text? |
| **Relatability** | 15% | Universal appeal vs. niche content |
| **Controversial Statement** | 10% | Hot takes, contrarian views |
| **Personal Story** | 5% | Anecdotes, confessions |
| **Question Asked** | 5% | Thought-provoking questions |
| **Reaction Moment** | 5% | Laughs, gasps, strong reactions |
| **Unique Insight** | 5% | Novel information or perspective |
| **Call to Action** | 5% | Prompts engagement/comments |

## Output Structure

```
output/
├── downloads/           # Downloaded audio files
│   ├── ep_abc123.mp3
│   └── episodes.json
├── transcripts/         # Whisper transcriptions
│   ├── ep_abc123.json
│   ├── ep_abc123.srt
│   └── ep_abc123.vtt
├── clips/               # Extracted clips
│   └── ep_abc123/
│       ├── clip_xyz.mp3
│       ├── clip_xyz.mp4
│       ├── clip_xyz.srt
│       └── report.json
└── results.json         # Final pipeline results
```

## Programmatic Usage

```typescript
import { PodcastClipPipeline } from './src/index';

const pipeline = new PodcastClipPipeline({
  outputDir: './output',
  minClipDuration: 30,
  maxClipDuration: 90,
  viralScoreThreshold: 7.0,
  maxClipsPerEpisode: 10,
});

// Check dependencies
const status = await pipeline.checkStatus();
console.log(status);

// Process a podcast
const results = await pipeline.run('https://youtube.com/watch?v=VIDEO_ID');

// Save results
await pipeline.saveResults(results);
```

### Using Individual Components

```typescript
import {
  PodcastIngester,
  WhisperTranscriber,
  ClipCandidateFinder,
  ClipExtractor,
  VideoAssembler,
} from './src/index';

// Ingest
const ingester = new PodcastIngester();
const episodes = await ingester.ingest('https://podcast.fm/feed.xml');

// Transcribe
const transcriber = new WhisperTranscriber();
const transcript = await transcriber.transcribeEpisode(episodes[0]);

// Find viral moments
const finder = new ClipCandidateFinder({ viralThreshold: 7 });
const candidates = await finder.findCandidates(transcript);

// Extract clips
const extractor = new ClipExtractor();
const clips = await extractor.extractFromEpisode(episodes[0], transcript);

// Create videos
const assembler = new VideoAssembler();
for (const clip of clips) {
  await assembler.assembleVideo(clip);
}
```

## Configuration

### Environment Variables

```env
# Required
OPENAI_API_KEY=sk-...

# Paths
OUTPUT_DIR=./output
CLIPS_DIR=./output/clips
TRANSCRIPTS_DIR=./output/transcripts

# Clip Settings
MIN_CLIP_DURATION=30
MAX_CLIP_DURATION=90
VIRAL_SCORE_THRESHOLD=7.0

# Video Settings
VIDEO_WIDTH=1080
VIDEO_HEIGHT=1920
VIDEO_FPS=30

# Caption Settings
FONT_SIZE=48
FONT_COLOR=white
CAPTION_BACKGROUND=black@0.7
```

### Video Formats

| Platform | Resolution | Aspect Ratio |
|----------|------------|--------------|
| TikTok | 1080x1920 | 9:16 |
| Instagram Reels | 1080x1920 | 9:16 |
| YouTube Shorts | 1080x1920 | 9:16 |
| Twitter/X | 1080x1080 | 1:1 |

## Tips for Best Results

1. **Longer podcasts work better** - More content = more viral moments
2. **Conversational podcasts** - Multiple speakers create natural tension/reactions
3. **Set threshold appropriately** - Start with 6-7, increase if too many clips
4. **Review before posting** - AI scoring is helpful but not perfect
5. **Add your own captions** - Edit the generated SRT files if needed

## Cost Estimation

| Component | Cost per Hour of Audio |
|-----------|----------------------|
| Whisper API | ~$0.36 |
| GPT-4 Analysis | ~$0.50-2.00 (depends on candidates) |
| **Total** | ~$1-3 per hour of podcast |

## Troubleshooting

### FFmpeg not found
```bash
# Verify installation
ffmpeg -version

# Add to PATH if needed
export PATH="/usr/local/bin:$PATH"
```

### yt-dlp errors
```bash
# Update yt-dlp
pip install -U yt-dlp

# Or reinstall
brew reinstall yt-dlp
```

### Whisper API timeout
Large files (>25MB) may need splitting. The system will provide guidance.

### Video quality issues
Try increasing quality: `--quality high`

## License

MIT

---

Built with 🎙️ by the AI Agency Team
