/**
 * GPT-4 Script Generator
 * Transforms Reddit posts into engaging narration scripts
 */

import { v4 as uuidv4 } from 'uuid';
import { generateCompletion } from './openai-client.js';
import { logger } from '../utils/logger.js';
import { saveJson } from '../utils/file-utils.js';
import { config } from '../config/index.js';
import path from 'path';
import type { ProcessedStory, NarrationScript } from '../types/index.js';

const SYSTEM_PROMPT = `You are a professional script writer for viral Reddit story videos. Your job is to transform Reddit posts into engaging, dramatic narration scripts that captivate viewers on TikTok, YouTube Shorts, and Instagram Reels.

IMPORTANT GUIDELINES:

1. HOOK (First 3 seconds): Start with a dramatic, attention-grabbing hook that makes viewers stop scrolling. Use phrases like:
   - "This is the craziest thing I've ever heard..."
   - "Wait until you hear what happened next..."
   - "I couldn't believe what my [person] did..."

2. INTRODUCTION: Briefly set up the context and characters. Keep it concise but vivid.

3. BODY: Tell the story in a conversational, engaging way. Use:
   - Short, punchy sentences
   - Dramatic pauses (indicated by "...")
   - Emotional language
   - Second-person engagement ("You won't believe this...")
   - Build tension progressively

4. CLIMAX: The most dramatic part of the story. Really emphasize the key moment.

5. CONCLUSION: Wrap up the story with impact. Include the resolution if any.

6. CALL TO ACTION: End with engagement prompts like:
   - "What would you do in this situation?"
   - "Drop a comment if you agree!"
   - "Follow for more stories like this!"

FORMATTING RULES:
- Do NOT include any Reddit-specific references (like "AITA" acronyms)
- Remove any usernames or identifying information
- Keep the language family-friendly (no explicit content)
- Write in first person as if YOU are telling the story
- Aim for natural speech patterns, not written text
- Break long sentences into shorter ones for better pacing
- Total script should be readable in 60-180 seconds at normal pace

OUTPUT FORMAT: Return a JSON object with these exact fields:
{
  "hook": "The opening hook (1-2 sentences)",
  "introduction": "Setting up the story (2-3 sentences)",
  "body": ["Array of body paragraphs (3-6 paragraphs)"],
  "climax": "The dramatic peak (2-3 sentences)",
  "conclusion": "The resolution (1-2 sentences)",
  "callToAction": "Engagement prompt (1 sentence)"
}`;

interface ScriptResponse {
  hook: string;
  introduction: string;
  body: string[];
  climax: string;
  conclusion: string;
  callToAction: string;
}

/**
 * Generate a narration script from a processed story
 */
export async function generateScript(story: ProcessedStory): Promise<NarrationScript> {
  const { id, originalPost, cleanedText } = story;
  
  logger.info(`Generating script for story: ${id}`);
  
  const userPrompt = `Transform this Reddit story into an engaging narration script:

SUBREDDIT: r/${originalPost.subreddit}
TITLE: ${originalPost.title}

STORY:
${cleanedText}

Remember to:
- Make it dramatic and engaging
- Use natural speech patterns
- Keep it between 60-180 seconds when read aloud
- Include all required sections (hook, introduction, body, climax, conclusion, callToAction)`;

  try {
    const response = await generateCompletion(SYSTEM_PROMPT, userPrompt, {
      temperature: 0.7,
      responseFormat: 'json',
    });

    const parsed = JSON.parse(response) as ScriptResponse;
    
    // Validate response structure
    if (!parsed.hook || !parsed.introduction || !parsed.body || !parsed.climax || !parsed.conclusion) {
      throw new Error('Invalid script response structure');
    }

    // Build full script
    const fullScript = buildFullScript(parsed);
    const estimatedDuration = estimateScriptDuration(fullScript);

    const script: NarrationScript = {
      id: uuidv4(),
      storyId: id,
      hook: parsed.hook,
      introduction: parsed.introduction,
      body: Array.isArray(parsed.body) ? parsed.body : [parsed.body],
      climax: parsed.climax,
      conclusion: parsed.conclusion,
      callToAction: parsed.callToAction || "What do you think? Drop a comment below!",
      fullScript,
      estimatedDuration,
    };

    // Save script to file
    const scriptPath = path.join(config.paths.output, 'scripts', `${id}_script.json`);
    await saveJson(scriptPath, script);
    
    logger.info(`Script generated: ${script.id} (${estimatedDuration}s estimated)`);
    return script;

  } catch (error) {
    logger.error(`Failed to generate script for ${id}:`, error);
    throw error;
  }
}

/**
 * Build the full script from components
 */
function buildFullScript(parsed: ScriptResponse): string {
  const parts = [
    parsed.hook,
    '',
    parsed.introduction,
    '',
    ...parsed.body.map(p => p + '\n'),
    parsed.climax,
    '',
    parsed.conclusion,
    '',
    parsed.callToAction,
  ];

  return parts.join('\n').trim();
}

/**
 * Estimate speaking duration (150 words per minute)
 */
function estimateScriptDuration(script: string): number {
  const wordCount = script.split(/\s+/).filter(w => w.length > 0).length;
  const pauseCount = (script.match(/\.\.\./g) || []).length;
  const paragraphCount = (script.match(/\n\n/g) || []).length;
  
  // Base duration from word count
  const baseDuration = (wordCount / 150) * 60;
  
  // Add time for pauses (0.5s each)
  const pauseDuration = pauseCount * 0.5;
  
  // Add time for paragraph breaks (0.3s each)
  const breakDuration = paragraphCount * 0.3;
  
  return Math.ceil(baseDuration + pauseDuration + breakDuration);
}

/**
 * Enhance an existing script for better engagement
 */
export async function enhanceScript(script: NarrationScript): Promise<NarrationScript> {
  logger.info(`Enhancing script: ${script.id}`);
  
  const enhancePrompt = `Improve this narration script for maximum engagement. Make it more dramatic, add better pacing, and ensure the hook is irresistible:

CURRENT SCRIPT:
${script.fullScript}

Return the enhanced version in the same JSON format.`;

  try {
    const response = await generateCompletion(SYSTEM_PROMPT, enhancePrompt, {
      temperature: 0.8,
      responseFormat: 'json',
    });

    const parsed = JSON.parse(response) as ScriptResponse;
    const fullScript = buildFullScript(parsed);

    return {
      ...script,
      hook: parsed.hook,
      introduction: parsed.introduction,
      body: parsed.body,
      climax: parsed.climax,
      conclusion: parsed.conclusion,
      callToAction: parsed.callToAction,
      fullScript,
      estimatedDuration: estimateScriptDuration(fullScript),
    };
  } catch (error) {
    logger.error(`Failed to enhance script ${script.id}:`, error);
    return script; // Return original on failure
  }
}

/**
 * Generate a short-form version of the script (under 60s)
 */
export async function generateShortVersion(script: NarrationScript): Promise<NarrationScript> {
  logger.info(`Generating short version for: ${script.id}`);
  
  const shortPrompt = `Create a shorter version of this story (under 60 seconds when read aloud). Keep the most dramatic parts and the hook:

ORIGINAL SCRIPT:
${script.fullScript}

Return the shortened version in the same JSON format.`;

  try {
    const response = await generateCompletion(SYSTEM_PROMPT, shortPrompt, {
      temperature: 0.7,
      responseFormat: 'json',
    });

    const parsed = JSON.parse(response) as ScriptResponse;
    const fullScript = buildFullScript(parsed);

    return {
      ...script,
      id: `${script.id}_short`,
      hook: parsed.hook,
      introduction: parsed.introduction,
      body: parsed.body,
      climax: parsed.climax,
      conclusion: parsed.conclusion,
      callToAction: parsed.callToAction,
      fullScript,
      estimatedDuration: estimateScriptDuration(fullScript),
    };
  } catch (error) {
    logger.error(`Failed to generate short version for ${script.id}:`, error);
    throw error;
  }
}

/**
 * Batch generate scripts for multiple stories
 */
export async function generateScriptsBatch(
  stories: ProcessedStory[],
  concurrency: number = 2
): Promise<NarrationScript[]> {
  const scripts: NarrationScript[] = [];
  
  // Process in batches to respect rate limits
  for (let i = 0; i < stories.length; i += concurrency) {
    const batch = stories.slice(i, i + concurrency);
    const batchPromises = batch.map(story => generateScript(story));
    
    const results = await Promise.allSettled(batchPromises);
    
    for (const result of results) {
      if (result.status === 'fulfilled') {
        scripts.push(result.value);
      } else {
        logger.error('Script generation failed in batch:', result.reason);
      }
    }
    
    // Delay between batches
    if (i + concurrency < stories.length) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  
  return scripts;
}
