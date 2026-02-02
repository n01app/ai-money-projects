#!/usr/bin/env node
/**
 * Test script to verify Google Trends API is working
 * Run: npm run test-trends
 * Run: npm run test-trends -- --demo (use mock data)
 */

import chalk from 'chalk';
import ora from 'ora';
import { trendMonitor } from '../monitor/trend-monitor.js';

const isDemoMode = process.argv.includes('--demo');

async function main() {
  console.log(chalk.bold.blue('\n🔍 Testing Trend Monitor\n'));
  console.log(chalk.gray('='.repeat(50)));

  if (isDemoMode) {
    console.log(chalk.yellow('📋 Demo mode - using mock data\n'));
    trendMonitor.setMockMode(true);
  }

  // Test 1: Daily Trends (skip in demo mode)
  if (!isDemoMode) {
    const spinner1 = ora('Fetching daily trends (US)...').start();
    try {
      const dailyTrends = await trendMonitor.getDailyTrends('US');
      spinner1.succeed(`Found ${dailyTrends.length} daily trends`);
      
      if (dailyTrends.length > 0) {
        console.log(chalk.cyan('\n📊 Top 5 Daily Trends:'));
        dailyTrends.slice(0, 5).forEach((trend, i) => {
          console.log(chalk.white(`  ${i + 1}. ${trend.title}`));
          console.log(chalk.gray(`     Traffic: ${trend.traffic || 'N/A'}`));
          if (trend.relatedQueries?.length) {
            console.log(chalk.gray(`     Related: ${trend.relatedQueries.slice(0, 3).join(', ')}`));
          }
        });
      }
    } catch (error) {
      spinner1.fail('Failed to fetch daily trends');
      console.error(chalk.red(`  Error: ${error}`));
    }

    // Test 2: Realtime Trends
    const spinner2 = ora('Fetching realtime trends (US)...').start();
    try {
      const realtimeTrends = await trendMonitor.getRealtimeTrends('US');
      spinner2.succeed(`Found ${realtimeTrends.length} realtime trends`);
      
      if (realtimeTrends.length > 0) {
        console.log(chalk.cyan('\n⚡ Top 5 Realtime Trends:'));
        realtimeTrends.slice(0, 5).forEach((trend, i) => {
          console.log(chalk.white(`  ${i + 1}. ${trend.title}`));
          if (trend.articles?.length) {
            console.log(chalk.gray(`     Articles: ${trend.articles.length}`));
          }
        });
      }
    } catch (error) {
      spinner2.fail('Failed to fetch realtime trends');
      console.error(chalk.red(`  Error: ${error}`));
    }
  }

  // Test 3: Score trends (uses mock data fallback automatically)
  const spinner3 = ora('Getting scored trends...').start();
  try {
    const trends = await trendMonitor.getNewTrends();
    spinner3.succeed(`Found ${trends.length} trends ready for threads`);
    
    if (trends.length > 0) {
      console.log(chalk.cyan('\n🏆 Top Scored Trends:'));
      trends.slice(0, 5).forEach((trend, i) => {
        const scoreColor = trend.score >= 70 ? chalk.green : 
                          trend.score >= 50 ? chalk.yellow : chalk.red;
        console.log(chalk.white(`  ${i + 1}. ${trend.title}`));
        console.log(`     ${scoreColor(`Score: ${trend.score}/100`)} | Category: ${trend.category}`);
        console.log(chalk.gray(`     Velocity: ${trend.velocity.toFixed(1)}%`));
        if (trend.relatedQueries?.length) {
          console.log(chalk.gray(`     Related: ${trend.relatedQueries.slice(0, 3).join(', ')}`));
        }
      });
    }
  } catch (error) {
    spinner3.fail('Failed to get trends');
    console.error(chalk.red(`  Error: ${error}`));
  }

  console.log(chalk.gray('\n' + '='.repeat(50)));
  console.log(chalk.green('✅ Test complete!\n'));
  
  if (!isDemoMode) {
    console.log(chalk.gray('Tip: Run with --demo flag to use mock data\n'));
  }
}

main().catch(console.error);
