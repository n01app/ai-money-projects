# P6: Satisfying Content Generator

Automated system for curating satisfying content from Reddit and processing it for TikTok, Instagram Reels, and YouTube Shorts.

## Features

- **Reddit Curation**: Automatically fetch top posts from satisfying subreddits
- **Video Download**: Download videos using yt-dlp and direct download
- **Video Processing**: Convert to vertical 9:16 format using FFmpeg
- **Multi-Platform Export**: Optimized exports for TikTok, Instagram, YouTube Shorts
- **Music Library**: Add background music to videos
- **Scheduled Runs**: Automated content pipeline with cron scheduling

## Supported Subreddits

- r/oddlysatisfying
- r/powerwashingporn
- r/organizationporn
- r/PenmanshipPorn
- r/mechanical_gifs
- r/LaserCleaningPorn

## Prerequisites

```bash
# Install FFmpeg
brew install ffmpeg

# Install yt-dlp
brew install yt-dlp

# Node.js 18+
node --version
```

## Installation

```bash
cd p6-satisfying-content
npm install
```

## Configuration

1. Copy the environment template:
```bash
cp .env.example .env
```

2. Get Reddit API credentials:
   - Go to https://www.reddit.com/prefs/apps
   - Create a new "script" application
   - Copy the client ID and secret to `.env`

3. Configure your `.env`:
```env
REDDIT_CLIENT_ID=your_client_id
REDDIT_CLIENT_SECRET=your_client_secret
REDDIT_USERNAME=your_username
REDDIT_PASSWORD=your_password
```

## Usage

### Individual Commands

```bash
# Curate content from Reddit (view only)
npm run curate

# Download curated videos
npm run download

# Process downloaded videos to 9:16 format
npm run process

# Run full pipeline (curate → download → process → export)
npm run pipeline
```

### Scheduled Mode

```bash
# Start scheduler (runs every 6 hours by default)
npm run dev -- --schedule

# Run once then exit
npm run dev -- --run-once
```

### Programmatic Usage

```typescript
import { 
  redditCurator, 
  videoDownloader, 
  videoProcessor,
  contentScheduler 
} from './src';

// Curate posts
const content = await redditCurator.curatePosts(10);

// Download a video
const downloadResult = await videoDownloader.download(content[0]);

// Process to vertical format
const processResult = await videoProcessor.process(
  downloadResult.outputPath!,
  content[0].id
);

// Export for all platforms
const exports = await videoProcessor.exportForAllPlatforms(
  processResult.outputPath!,
  content[0].id
);
```

## Output Structure

```
output/
├── downloads/          # Raw downloaded videos
├── processed/          # Processed 9:16 videos
├── exports/
│   ├── tiktok/        # TikTok optimized (1080x1920, 60s max)
│   ├── instagram/     # Instagram Reels (1080x1920, 90s max)
│   └── youtube-shorts/ # YouTube Shorts (1080x1920, 60s max)
├── logs/              # Application logs
└── processed_ids.json # Track processed posts
```

## Platform Specifications

| Platform | Resolution | Max Duration | FPS | Video Bitrate |
|----------|------------|--------------|-----|---------------|
| TikTok | 1080x1920 | 60s | 30 | 8 Mbps |
| Instagram | 1080x1920 | 90s | 30 | 6 Mbps |
| YouTube Shorts | 1080x1920 | 60s | 30 | 10 Mbps |

## Adding Background Music

1. Create music folder:
```bash
mkdir -p assets/music
```

2. Add royalty-free music files (MP3, WAV, M4A)

3. Run pipeline with music:
```typescript
await contentScheduler.runPipeline({
  addMusic: true,
});
```

### Recommended Music Sources

- [Pixabay Music](https://pixabay.com/music/) - Free, no attribution
- [Mixkit](https://mixkit.co/free-stock-music/) - Free license
- [YouTube Audio Library](https://studio.youtube.com/) - Free for YouTube

## Architecture

```
src/
├── config/           # Environment and settings
├── types/            # TypeScript interfaces
├── curator/          # Reddit API integration
│   └── reddit-curator.ts
├── downloader/       # Video download (yt-dlp, direct)
│   └── video-downloader.ts
├── processor/        # FFmpeg video processing
│   ├── video-processor.ts
│   └── music-library.ts
├── scheduler/        # Pipeline orchestration
│   └── content-scheduler.ts
├── scripts/          # CLI commands
│   ├── curate.ts
│   ├── download.ts
│   ├── process.ts
│   └── pipeline.ts
├── utils/            # Logging utilities
└── index.ts          # Main entry point
```

## Filtering Criteria

Videos are filtered based on:
- Minimum upvotes (default: 1000)
- NSFW content excluded
- Video format only (no images/gifs)
- Duration within platform limits

## Legal Considerations

- Always credit original creators
- Check subreddit rules for content reuse
- Use royalty-free music only
- Consider fair use implications
- Some content may be copyrighted

## Troubleshooting

### FFmpeg not found
```bash
brew install ffmpeg
# or
sudo apt install ffmpeg
```

### yt-dlp errors
```bash
brew upgrade yt-dlp
# or
pip install -U yt-dlp
```

### Reddit API rate limits
- Default: 60 requests per minute
- Solution: Increase delay in config

### No videos found
- Check subreddit names
- Lower minimum upvotes threshold
- Try different time filters (day, week, month)

## Development

```bash
# Run in development mode
npm run dev

# Build for production
npm run build

# Run tests
npm test
```

## License

MIT
