// Main exports
export { TrendMonitor, trendMonitor } from './monitor/trend-monitor.js';
export { TrendResearcher, trendResearcher } from './researcher/trend-researcher.js';
export { ThreadWriter, threadWriter } from './writer/thread-writer.js';
export { TwitterPublisher, twitterPublisher } from './publisher/twitter-publisher.js';
export { TrendPipeline, trendPipeline } from './pipeline/trend-pipeline.js';

// Types
export * from './types/index.js';

// Config
export { config, validateConfig } from './config/index.js';

// Templates
export { TEMPLATES, getTemplate, selectBestTemplate } from './writer/templates.js';

// OpenAI utils
export { generateCompletion, generateJSON, getOpenAIClient } from './lib/openai.js';
