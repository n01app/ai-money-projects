# P2: Trivia & Facts Video Generator

> 🎬 AI-powered system for generating "Did You Know" facts videos with AI voice and visuals

## Overview

This project automatically generates engaging trivia/facts short-form videos for TikTok, YouTube Shorts, and Instagram Reels. It combines:

- **GPT-4** for fact generation and script writing
- **ElevenLabs** for natural AI voiceover
- **Pexels** for stock visuals
- **FFmpeg** for video creation

## Features

- 📚 **100+ pre-seeded facts** across 6 categories
- 🤖 **AI fact generation** with GPT-4 for unlimited content
- ✍️ **Script writing** with multiple styles (casual, educational, dramatic)
- 🎙️ **Natural TTS** with ElevenLabs voices
- 🖼️ **Auto visual fetching** from Pexels
- 🎬 **Video generation** with text overlays
- 📤 **Publishing workflow** with metadata export

## Categories

- 🔬 Science
- 📜 History
- 🐾 Animals
- 🚀 Space
- 💻 Technology
- 🫀 Human Body

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your API keys:

```env
OPENAI_API_KEY=sk-your-openai-key
ELEVENLABS_API_KEY=your-elevenlabs-key
PEXELS_API_KEY=your-pexels-key
```

### 3. Generate a Video

```bash
# Full pipeline - generates fact, script, audio, video
npm run generate:full

# With specific category
npm run generate:full -- --category Space

# Generate new fact instead of using existing
npm run generate:full -- --category Animals --new
```

## CLI Commands

### Generate Full Video Pipeline

```bash
npm run generate:full [options]

Options:
  -c, --category <name>  Category (Science, History, Animals, Space, Technology, Human Body)
  --new                  Generate new fact with GPT-4
  --skip-video           Skip video creation
  --skip-publish         Skip publish preparation
```

### Generate Facts Only

```bash
npm run generate:fact -- --category Space --count 10
```

### Generate Script Only

```bash
npm run generate:script -- --category Science --style dramatic
```

### Generate Audio Only

```bash
npm run generate:audio -- --text "Did you know that honey never spoils?" --voice rachel
```

### Generate Video Only

```bash
npm run generate:video -- --category Space
```

### Database Info

```bash
npm run db:seed                # Show database stats
npm run db:seed -- --reset-usage  # Reset usage tracking
```

## Project Structure

```
p2-trivia-facts/
├── src/
│   ├── cli/              # Command-line tools
│   │   ├── generate-full.ts
│   │   ├── generate-fact.ts
│   │   ├── generate-script.ts
│   │   ├── generate-audio.ts
│   │   ├── generate-video.ts
│   │   └── seed-database.ts
│   ├── config/           # Configuration & constants
│   ├── database/         # Facts database management
│   │   ├── facts.json    # 100+ pre-seeded facts
│   │   └── index.ts      # Database CRUD operations
│   ├── generator/        # AI content generation
│   │   ├── fact-generator.ts   # GPT-4 fact generation
│   │   └── script-writer.ts    # Script creation
│   ├── tts/              # Text-to-speech
│   │   └── elevenlabs.ts # ElevenLabs integration
│   ├── visuals/          # Visual content
│   │   ├── pexels.ts     # Pexels API client
│   │   └── video-generator.ts  # FFmpeg video creation
│   ├── publisher/        # Publishing workflow
│   ├── types/            # TypeScript types
│   └── utils/            # Utilities & helpers
├── output/               # Generated content (gitignored)
│   ├── audio/
│   ├── videos/
│   ├── visuals/
│   └── ready-to-publish/
└── temp/                 # Temporary files (gitignored)
```

## API Reference

### Programmatic Usage

```typescript
import { 
  getDatabase, 
  getFactGenerator, 
  getScriptWriter,
  getElevenLabsTTS,
  getPexelsClient,
  getVideoGenerator,
  getPublisher
} from './src/index.js';

// Get a random fact
const db = await getDatabase();
const [fact] = db.getRandomUnusedFacts(1, 'Science');

// Generate script
const scriptWriter = getScriptWriter();
const script = await scriptWriter.generateScript(fact, {
  style: 'casual',
  includeCallToAction: true,
  targetDuration: 30,
});

// Generate audio
const tts = getElevenLabsTTS();
const audio = await tts.generateForScript(script);

// Get visuals
const pexels = getPexelsClient();
const [visual] = await pexels.getVisualsForCategory(fact.category, 1);

// Create video
const videoGen = getVideoGenerator();
const project = await videoGen.createTriviaVideo(fact, script, audio, visual);

// Prepare for publishing
const publisher = getPublisher();
const published = await publisher.prepareForPublishing(project, fact, script);

console.log('Video ready:', project.outputPath);
```

## Video Specifications

- **Resolution**: 1080x1920 (9:16 portrait)
- **FPS**: 30
- **Format**: MP4 (H.264)
- **Audio**: AAC 192kbps
- **Target Duration**: 15-60 seconds

## API Keys Required

| Service | Purpose | Get API Key |
|---------|---------|-------------|
| OpenAI | Fact & script generation | [platform.openai.com](https://platform.openai.com) |
| ElevenLabs | AI voice synthesis | [elevenlabs.io](https://elevenlabs.io) |
| Pexels | Stock images/videos | [pexels.com/api](https://www.pexels.com/api/) |

## Cost Estimation

Per video (approximate):
- **OpenAI GPT-4**: ~$0.01-0.03
- **ElevenLabs**: ~$0.01-0.02 (depends on script length)
- **Pexels**: Free

**Total**: ~$0.02-0.05 per video

## Tips for Viral Content

1. **Hook in 3 seconds** - Use surprising statements
2. **Keep it under 30s** - Shorter videos perform better
3. **Add text overlays** - 85% watch without sound
4. **Use trending hashtags** - Auto-generated by the system
5. **Post consistently** - 2-3 videos per day

## Roadmap

- [ ] Batch video generation
- [ ] YouTube upload integration
- [ ] TikTok upload integration
- [ ] A/B testing framework
- [ ] Analytics dashboard
- [ ] Background music library
- [ ] Custom templates

## License

MIT

---

Built with ❤️ for content creators
