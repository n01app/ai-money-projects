/**
 * TTS Module Exports
 */

export {
  listVoices,
  getVoice,
  textToSpeech,
  textToSpeechStream,
  generateAudioFromScript,
  getSubscriptionInfo,
  hasEnoughCharacters,
  RECOMMENDED_VOICES,
} from './elevenlabs-client.js';

export {
  generateSubtitleEntries,
  generateSrt,
  generateVtt,
  generateSubtitles,
  generateWordByWordEntries,
} from './subtitle-generator.js';
