#!/usr/bin/env node

import { getElevenLabsTTS } from '../tts/index.js';
import { VOICE_OPTIONS, VoiceId } from '../config/index.js';
import { logger, logSection } from '../utils/index.js';

async function main() {
  const args = process.argv.slice(2);
  
  let text = '';
  let voiceId: VoiceId = 'rachel';
  let outputFilename: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--text' || args[i] === '-t') {
      text = args[++i];
    } else if (args[i] === '--voice' || args[i] === '-v') {
      voiceId = args[++i] as VoiceId;
    } else if (args[i] === '--output' || args[i] === '-o') {
      outputFilename = args[++i];
    } else if (args[i] === '--list-voices') {
      console.log('\nAvailable Voices:');
      for (const [name, id] of Object.entries(VOICE_OPTIONS)) {
        console.log(`  ${name}: ${id}`);
      }
      process.exit(0);
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
Generate Audio with ElevenLabs

Usage: npm run generate:audio [options]

Options:
  -t, --text <text>      Text to convert to speech (required)
  -v, --voice <name>     Voice name or ID (default: rachel)
  -o, --output <file>    Output filename
  --list-voices          List available voices
  -h, --help             Show this help

Voices: ${Object.keys(VOICE_OPTIONS).join(', ')}

Example:
  npm run generate:audio -t "Did you know that honey never spoils?"
      `);
      process.exit(0);
    }
  }

  if (!text) {
    console.error('Error: Text is required. Use -t or --text');
    process.exit(1);
  }

  logSection('GENERATING AUDIO WITH ELEVENLABS');
  logger.info(`Voice: ${voiceId}`);
  logger.info(`Text length: ${text.length} characters`);

  try {
    const tts = getElevenLabsTTS();

    // Check available characters
    const subscription = await tts.getSubscriptionInfo();
    logger.info(`Characters remaining: ${subscription.remainingCharacters}`);

    if (text.length > subscription.remainingCharacters) {
      console.error('Error: Not enough characters in subscription');
      process.exit(1);
    }

    // Estimate cost
    const cost = tts.estimateCost(text);
    logger.info(`Estimated cost: $${cost.toFixed(4)}`);

    // Generate audio
    const outputPath = await tts.generateAndSave(text, outputFilename, {
      voiceId: VOICE_OPTIONS[voiceId] || voiceId,
      stability: 0.5,
      similarityBoost: 0.75,
    });

    logger.info('');
    logger.info('✅ Audio generated successfully!');
    logger.info(`   Output: ${outputPath}`);

  } catch (error) {
    logger.error('Failed to generate audio', error as Error);
    process.exit(1);
  }
}

main();
