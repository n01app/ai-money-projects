#!/usr/bin/env node

import { CATEGORIES, Category } from '../config/index.js';
import { getFactGenerator } from '../generator/index.js';
import { logger, logSection } from '../utils/index.js';

async function main() {
  const args = process.argv.slice(2);
  
  let category: Category = 'Science';
  let count = 5;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--category' || args[i] === '-c') {
      category = args[++i] as Category;
    } else if (args[i] === '--count' || args[i] === '-n') {
      count = parseInt(args[++i], 10);
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
Generate Facts with GPT-4

Usage: npm run generate:fact [options]

Options:
  -c, --category <name>  Category for facts (default: Science)
  -n, --count <number>   Number of facts to generate (default: 5)
  -h, --help             Show this help

Categories: ${CATEGORIES.join(', ')}
      `);
      process.exit(0);
    }
  }

  if (!CATEGORIES.includes(category)) {
    console.error(`Invalid category: ${category}`);
    console.error(`Valid categories: ${CATEGORIES.join(', ')}`);
    process.exit(1);
  }

  logSection('GENERATING FACTS WITH GPT-4');
  logger.info(`Category: ${category}`);
  logger.info(`Count: ${count}`);

  try {
    const generator = getFactGenerator();
    const facts = await generator.generateAndSave({ category, count });

    logger.info('');
    logger.info('✅ Generated Facts:');
    logger.info('');

    for (const fact of facts) {
      console.log(`📌 [${fact.difficulty}] ${fact.fact}`);
      console.log(`   Source: ${fact.source || 'N/A'}`);
      console.log(`   Tags: ${fact.tags.join(', ')}`);
      console.log('');
    }

    logger.info(`Saved ${facts.length} facts to database`);
  } catch (error) {
    logger.error('Failed to generate facts', error as Error);
    process.exit(1);
  }
}

main();
