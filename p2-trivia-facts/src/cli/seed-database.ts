#!/usr/bin/env node

import { getDatabase } from '../database/index.js';
import { logger, logSection } from '../utils/index.js';

async function main() {
  logSection('DATABASE INFO');

  try {
    const db = await getDatabase();
    const stats = db.getStats();

    logger.info('');
    logger.info('📊 DATABASE STATISTICS');
    logger.info('═'.repeat(40));
    logger.info(`Total Facts: ${stats.totalFacts}`);
    logger.info(`Used Facts: ${stats.usedFacts}`);
    logger.info(`Available: ${stats.totalFacts - stats.usedFacts}`);
    logger.info('');
    
    logger.info('📁 BY CATEGORY:');
    for (const [category, count] of Object.entries(stats.byCategory)) {
      const bar = '█'.repeat(Math.ceil(count / 5));
      console.log(`   ${category.padEnd(15)} ${count.toString().padStart(3)} ${bar}`);
    }
    logger.info('');

    logger.info('📈 BY DIFFICULTY:');
    for (const [difficulty, count] of Object.entries(stats.byDifficulty)) {
      const bar = '█'.repeat(Math.ceil(count / 5));
      console.log(`   ${difficulty.padEnd(10)} ${count.toString().padStart(3)} ${bar}`);
    }
    logger.info('');

    // Show some sample facts
    logger.info('📌 SAMPLE FACTS:');
    const allFacts = db.getAllFacts();
    const samples = allFacts.slice(0, 5);

    for (const fact of samples) {
      console.log(`   [${fact.category}] ${fact.fact.substring(0, 70)}...`);
    }

    logger.info('');
    logger.info('═'.repeat(40));

    // Parse args for reset
    if (process.argv.includes('--reset-usage')) {
      logger.info('Resetting usage statistics...');
      await db.resetUsage();
      logger.info('✅ Usage statistics reset');
    }

    if (process.argv.includes('--help') || process.argv.includes('-h')) {
      console.log(`
Database Management

Usage: npm run db:seed [options]

Options:
  --reset-usage    Reset all usage statistics
  -h, --help       Show this help

The facts database is pre-seeded with 100+ facts across categories:
- Science, History, Animals, Space, Technology, Human Body
      `);
    }

  } catch (error) {
    logger.error('Failed to access database', error as Error);
    process.exit(1);
  }
}

main();
