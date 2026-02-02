# P5: Trend-to-Thread Pipeline

Sistem automatizat pentru monitorizarea Google Trends și generarea de thread-uri Twitter virale în primele ore ale unui trend.

## Caracteristici

- **Trend Monitor**: Detectează trenduri în creștere din Google Trends (daily + realtime)
- **Trend Scorer**: Calculează scorul viral (0-100) bazat pe traffic, velocity și engagement
- **GPT-4 Researcher**: Analizează trendurile și extrage insights pentru conținut viral
- **Thread Writer**: Generează thread-uri Twitter cu 8 template-uri diferite
- **Twitter Publisher**: Publică automat sau generează format pentru posting manual

## Instalare

```bash
cd ai-money-projects/p5-trend-threads
npm install
```

## Configurare

1. Copiază fișierul de configurare:
```bash
cp .env.example .env
```

2. Editează `.env` cu API keys:
```env
# Required
OPENAI_API_KEY=sk-your-openai-api-key

# Optional - pentru auto-publish
TWITTER_API_KEY=your-twitter-api-key
TWITTER_API_SECRET=your-twitter-api-secret
TWITTER_ACCESS_TOKEN=your-twitter-access-token
TWITTER_ACCESS_SECRET=your-twitter-access-secret
```

## Utilizare

### Testare Google Trends API

```bash
npm run test-trends
```

Output:
- Top 5 daily trends
- Top 5 realtime trends
- Scored trends cu viral potential

### Generare Thread

```bash
# Din topic custom
npm run generate -- --topic "AI replacing jobs" --template explainer

# Din top trend
npm run generate -- --trending

# Cu opțiuni complete
npm run generate -- --topic "Bitcoin halving" --template analysis --length 10 --manual
```

Opțiuni:
- `--topic <text>` - Generează despre un topic specific
- `--trending` - Folosește top trend-ul curent
- `--template <name>` - Template specific (vezi mai jos)
- `--length <n>` - Număr de tweets (default: 7)
- `--publish` - Auto-publish pe Twitter
- `--manual` - Output formatat pentru posting manual

### Mod Monitorizare Continuă

```bash
npm run monitor

# Cu opțiuni
npm run monitor -- --save --output ./threads
npm run monitor -- --publish
```

Opțiuni:
- `--save` - Salvează thread-urile generate
- `--output <dir>` - Director pentru output
- `--publish` - Auto-publish pe Twitter

## Template-uri Disponibile

| Template | Descriere | Best For |
|----------|-----------|----------|
| `breaking_news` | 🚨 Breaking news format | High-score trends, politics, tech |
| `explainer` | Educational breakdown | Complex topics, tech, finance |
| `contrarian` | Unpopular opinion | Controversial topics |
| `listicle` | X things about Y | Entertainment, general |
| `story` | Narrative format | Entertainment, history |
| `prediction` | Future predictions | Tech, finance, crypto |
| `analysis` | Deep dive analysis | Data-heavy topics |
| `hot_take` | Spicy opinion | Engagement bait |

## Arhitectură

```
src/
├── monitor/         # Trend detection din Google Trends
│   └── trend-monitor.ts
├── researcher/      # GPT-4 research & analysis
│   └── trend-researcher.ts
├── writer/          # Thread generation
│   ├── thread-writer.ts
│   └── templates.ts
├── publisher/       # Twitter publishing
│   └── twitter-publisher.ts
├── pipeline/        # Orchestration
│   └── trend-pipeline.ts
├── types/           # TypeScript types
├── config/          # Configuration
├── lib/             # Utilities (OpenAI client)
└── cli/             # Command line tools
```

## Workflow Pipeline

```
Google Trends → Trend Monitor → Scorer → Researcher (GPT-4) → Writer → Publisher
     ↓              ↓             ↓            ↓              ↓         ↓
  Raw data    Filter by     Score 0-100   Key points,    Thread    Twitter
              threshold      + category   viral angle    tweets    or manual
```

## API Programatică

```typescript
import { trendPipeline, trendMonitor, threadWriter } from './src/index.js';

// Process top trend
const result = await trendPipeline.processTopTrend({
  autoPublish: false,
  template: 'explainer',
});

console.log(threadWriter.formatForDisplay(result.thread));

// Generate from custom topic
const customResult = await trendPipeline.generateFromTopic('AI safety', {
  template: 'analysis',
  length: 10,
});
```

## Scoring Algorithm

Scorul viral (0-100) se calculează din:
- **Traffic** (0-40 pts): Volumul de căutări
- **Related Queries** (0-15 pts): Număr de căutări asociate
- **Articles** (0-20 pts): Coverage media
- **Velocity** (0-25 pts): Rata de creștere

## Rate Limiting

- Google Trends: ~100 requests/day (unofficial API)
- OpenAI: Standard rate limits
- Twitter: 50 tweets/15 min, 2400/day

## Output Exemple

### Formatted Display
```
📝 THREAD: AI in Healthcare
📊 Engagement estimate: high
🎯 Template: 7 tweets
📅 Created: 2024-01-15T10:30:00.000Z

==================================================

[1/7] (278/280)
Everyone's talking about AI in healthcare but nobody's explaining it properly.

Let me break it down 🧵

---

[2/7] (245/280)
First, what is AI in healthcare?

It's using machine learning to:
- Diagnose diseases faster
- Personalize treatments
- Predict patient outcomes
...
```

### Manual Posting Format
```
📋 MANUAL POSTING INSTRUCTIONS
==================================================

Thread: AI in Healthcare
Total tweets: 7
Estimated engagement: high

INSTRUCTIONS:
1. Copy each tweet below
2. Post them as replies to create a thread
3. Wait ~30 seconds between tweets
...

📝 TWEET 1/7 (278/280 chars)
----------------------------------------

Everyone's talking about AI in healthcare but nobody's explaining it properly.

Let me break it down 🧵
```

## Development

```bash
# Build
npm run build

# Watch mode
npm run dev
```

## Troubleshooting

### "No trends found"
- Google Trends API poate fi temporar indisponibil
- Încearcă din nou în câteva minute
- Verifică conexiunea la internet

### "OpenAI error"
- Verifică API key în `.env`
- Verifică creditul disponibil

### "Twitter publish failed"
- Verifică toate cele 4 credentials
- Asigură-te că app-ul are Write permissions
- Verifică rate limits

## License

MIT
