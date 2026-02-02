# P1: Reddit Story Channels

Transform Reddit posts into viral narrated videos with AI voice and gameplay/stock footage background.

## Status: 🟢 READY

## Pipeline Overview

```
Reddit Post → GPT-4 Script → ElevenLabs TTS → Video Assembly → Upload
```

## Features

- **Reddit Scraper**: Fetch top stories from AITA, TIFU, and more
- **GPT-4 Script Generator**: Transform posts into engaging narration scripts
- **ElevenLabs TTS**: Professional AI voice narration
- **Video Assembler**: Combine audio, background, and animated subtitles
- **Multi-format**: Generate both Shorts (9:16) and Standard (16:9) videos

## Quick Start

### 1. Install Dependencies

```bash
# Node.js dependencies
npm install

# Python dependencies (for video processing)
pip install -r requirements.txt

# Required system tools
# macOS:
brew install ffmpeg imagemagick

# Ubuntu:
sudo apt install ffmpeg imagemagick
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your API keys:
- `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` - [Reddit App](https://www.reddit.com/prefs/apps)
- `OPENAI_API_KEY` - [OpenAI Platform](https://platform.openai.com/api-keys)
- `ELEVENLABS_API_KEY` - [ElevenLabs](https://elevenlabs.io/)

### 3. Add Assets

Place background videos and music in:
```
assets/
├── backgrounds/    # Gameplay footage (Minecraft, GTA, etc.)
├── music/          # Lo-fi or ambient background music
└── fonts/          # Custom fonts (optional)
```

### 4. Run Pipeline

```bash
# Test with single story
npm run pipeline -- --test

# Process multiple stories
npm run pipeline -- -n 5 --format shorts

# Step by step
npm run scrape       # Fetch stories
npm run generate     # Create scripts
npm run process      # Full single story pipeline
```

## Project Structure

```
p1-reddit-stories/
├── src/
│   ├── scraper/        # Reddit API integration
│   │   ├── reddit-client.ts
│   │   └── scraper.ts
│   ├── processor/      # GPT-4 script generation
│   │   ├── openai-client.ts
│   │   └── script-generator.ts
│   ├── tts/            # Text-to-speech
│   │   ├── elevenlabs-client.ts
│   │   └── subtitle-generator.ts
│   ├── video/          # Video assembly
│   │   ├── video-renderer.ts
│   │   └── python/
│   │       ├── video_assembler.py
│   │       └── effects.py
│   ├── pipeline/       # Main orchestration
│   │   └── orchestrator.ts
│   ├── uploader/       # Platform uploads (stub)
│   ├── cli/            # Command line tools
│   ├── config/         # Configuration
│   ├── types/          # TypeScript types
│   └── utils/          # Utilities
├── assets/
│   ├── backgrounds/    # Background footage
│   ├── music/          # Background music
│   └── fonts/          # Subtitle fonts
├── output/             # Generated content
│   ├── audio/
│   ├── video/
│   ├── scripts/
│   └── subtitles/
├── package.json
├── requirements.txt
└── tsconfig.json
```

## CLI Commands

### Scrape Stories
```bash
npm run scrape -- -s AmItheAsshole -n 10
npm run scrape -- --all
```

### Generate Scripts
```bash
npm run generate -- -s tifu
npm run generate -- -i output/scraped_stories.json --enhance
```

### Process Story
```bash
npm run process -- -s AmItheAsshole --format shorts
npm run process -- -i story.json -b assets/backgrounds/minecraft.mp4
```

### Full Pipeline
```bash
npm run pipeline -- -n 5 --format shorts
npm run pipeline -- --test -s confessions
```

## Configuration

### Target Subreddits (in `src/config/index.ts`)

| Subreddit | Min Score | Description |
|-----------|-----------|-------------|
| r/AmItheAsshole | 1000 | Judgment stories |
| r/tifu | 2000 | "Today I F'd Up" |
| r/relationship_advice | 500 | Relationship drama |
| r/confessions | 300 | Personal confessions |
| r/MaliciousCompliance | 1000 | Revenge stories |

### Video Settings

**Shorts (9:16)**
- Resolution: 1080x1920
- Duration: 60-180s
- Subtitles: Center, large

**Standard (16:9)**
- Resolution: 1920x1080
- Duration: 60-180s
- Subtitles: Bottom

### ElevenLabs Voices

| Voice | ID | Style |
|-------|-----|-------|
| Sarah | EXAVITQu4vr4xnSDxMaL | Warm, storytelling |
| Charlie | 7p1Ofn3A0lTJ2a7vXPSn | Casual |
| Adam | pNInz6obpgDQGcFmaJgB | Deep, authoritative |
| Domi | AZnzlk1XvdvUeBnXmlld | Intense |

## Tech Stack

- **Node.js + TypeScript**: Main orchestration
- **Python + MoviePy**: Video processing
- **OpenAI GPT-4**: Script generation
- **ElevenLabs**: Text-to-speech
- **FFmpeg**: Video encoding
- **snoowrap**: Reddit API

## Output

Each processed story generates:
- `{id}_script.json` - Narration script
- `{id}_narration.mp3` - Audio file
- `{id}.srt` / `{id}.vtt` - Subtitles
- `{id}_shorts.mp4` - Vertical video
- `{id}_standard.mp4` - Horizontal video

## Tips for Viral Content

1. **Hook in first 3 seconds** - "Wait until you hear what happened..."
2. **Emotional stories** - Drama, conflict, resolution
3. **Good pacing** - Short sentences, dramatic pauses
4. **Clean audio** - Professional AI voice
5. **Engaging subtitles** - Animated, easy to read
6. **Satisfying gameplay** - Minecraft parkour, GTA driving

## Costs Estimate

| Service | Cost | Notes |
|---------|------|-------|
| OpenAI GPT-4 | ~$0.03/script | ~1000 tokens |
| ElevenLabs | ~$0.30/video | ~1000 characters |
| **Total** | ~$0.35/video | |

## License

MIT - Use responsibly and respect Reddit's ToS.
