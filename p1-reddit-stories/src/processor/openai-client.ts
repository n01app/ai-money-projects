/**
 * OpenAI API Client
 */

import OpenAI from 'openai';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

let openaiClient: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (openaiClient) {
    return openaiClient;
  }

  if (!config.openai.apiKey) {
    throw new Error('OpenAI API key not configured. Set OPENAI_API_KEY in .env');
  }

  openaiClient = new OpenAI({
    apiKey: config.openai.apiKey,
  });

  logger.info('OpenAI client initialized');
  return openaiClient;
}

export async function generateCompletion(
  systemPrompt: string,
  userPrompt: string,
  options: {
    temperature?: number;
    maxTokens?: number;
    responseFormat?: 'text' | 'json';
  } = {}
): Promise<string> {
  const client = getOpenAIClient();
  
  const response = await client.chat.completions.create({
    model: config.openai.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: options.temperature ?? config.openai.temperature,
    max_tokens: options.maxTokens ?? config.openai.maxTokens,
    response_format: options.responseFormat === 'json' 
      ? { type: 'json_object' } 
      : undefined,
  });

  const content = response.choices[0]?.message?.content;
  
  if (!content) {
    throw new Error('No content in OpenAI response');
  }

  logger.debug(`OpenAI tokens used: ${response.usage?.total_tokens}`);
  return content;
}
