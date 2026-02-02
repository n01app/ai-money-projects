/**
 * P1: Reddit Story Channels
 * Main Entry Point
 * 
 * Transforms Reddit posts into narrated videos with AI voice and gameplay background.
 */

// Export all modules
export * from './types/index.js';
export * from './config/index.js';
export * from './utils/index.js';
export * from './scraper/index.js';
export * from './processor/index.js';
export * from './tts/index.js';
export * from './video/index.js';
export * from './pipeline/index.js';

// Default export: run full pipeline
import { runFullPipeline, testPipeline } from './pipeline/index.js';

export default {
  runFullPipeline,
  testPipeline,
};

// CLI entry point
if (process.argv[1]?.includes('index')) {
  console.log(`
╔═══════════════════════════════════════════════════════╗
║     P1: Reddit Story Channels                         ║
║     Transform Reddit posts into viral videos          ║
╠═══════════════════════════════════════════════════════╣
║                                                       ║
║  Commands:                                            ║
║    npm run scrape      - Scrape Reddit stories        ║
║    npm run generate    - Generate narration script    ║
║    npm run process     - Process single story         ║
║    npm run pipeline    - Run full pipeline            ║
║                                                       ║
║  Quick Start:                                         ║
║    1. Copy .env.example to .env                       ║
║    2. Add API keys (Reddit, OpenAI, ElevenLabs)       ║
║    3. Add background videos to assets/backgrounds/   ║
║    4. Run: npm run pipeline -- --test                 ║
║                                                       ║
╚═══════════════════════════════════════════════════════╝
  `);
}
