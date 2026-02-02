#!/usr/bin/env node

import { getDatabase } from '../database/index.js';
import { getScriptWriter } from '../generator/index.js';
import { logger, logSection } from '../utils/index.js';
import { Category, CATEGORIES } from '../config/index.js';

async function main() {
  const args = process.argv.slice(2);
  
  let factId: string | undefined;
  let category: Category = 'Science';
  let style: 'casual' | 'educational' | 'dramatic' = 'casual';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--fact-id' || args[i] === '-f') {
      factId = args[++i];
    } else if (args[i] === '--category' || args[i] === '-c') {
      category = args[++i] as Category;
    } else if (args[i] === '--style' || args[i] === '-s') {
      style = args[++i] as typeof style;
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
Generate Script from Fact

Usage: npm run generate:script [options]

Options:
  -f, --fact-id <id>     Specific fact ID to use
  -c, --category <name>  Get random fact from category (default: Science)
  -s, --style <style>    Script style: casual, educational, dramatic (default: casual)
  -h, --help             Show this help

Categories: ${CATEGORIES.join(', ')}
      `);
      process.exit(0);
    }
  }

  logSection('GENERATING SCRIPT');

  try {
    const db = await getDatabase();
    
    let fact;
    if (factId) {
      fact = db.getFactById(factId);
      if (!fact) {
        console.error(`Fact not found: ${factId}`);
        process.exit(1);
      }
    } else {
      const facts = db.getRandomUnusedFacts(1, category);
      if (facts.length === 0) {
        console.error(`No facts available for category: ${category}`);
        process.exit(1);
      }
      fact = facts[0];
    }

    logger.info(`Fact: "${fact.fact.substring(0, 80)}..."`);
    logger.info(`Style: ${style}`);

    const writer = getScriptWriter();
    const script = await writer.generateScript(fact, {
      style,
      includeCallToAction: true,
      targetDuration: 30,
    });

    logger.info('');
    logger.info('📝 GENERATED SCRIPT');
    logger.info('═'.repeat(50));
    logger.info('');
    logger.info('🎣 HOOK:');
    console.log(script.hook);
    logger.info('');
    logger.info('📖 BODY:');
    console.log(script.body);
    logger.info('');
    if (script.callToAction) {
      logger.info('📣 CALL TO ACTION:');
      console.log(script.callToAction);
      logger.info('');
    }
    logger.info('═'.repeat(50));
    logger.info(`Words: ${script.wordCount} | Duration: ~${Math.round(script.duration)}s`);

    // Generate hashtags
    const hashtags = await writer.generateHashtags(fact, script, 'tiktok');
    logger.info('');
    logger.info('🏷️  HASHTAGS:');
    console.log(hashtags.join(' '));

    // Generate title
    const title = await writer.generateTitle(fact, script);
    logger.info('');
    logger.info('📌 SUGGESTED TITLE:');
    console.log(title);

  } catch (error) {
    logger.error('Failed to generate script', error as Error);
    process.exit(1);
  }
}

main();
