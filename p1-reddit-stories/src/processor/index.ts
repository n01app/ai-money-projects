/**
 * Processor Module Exports
 */

export { getOpenAIClient, generateCompletion } from './openai-client.js';
export {
  generateScript,
  enhanceScript,
  generateShortVersion,
  generateScriptsBatch,
} from './script-generator.js';
