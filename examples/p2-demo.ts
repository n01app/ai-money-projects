/**
 * P2: Trivia & Facts Demo
 * Funcționează FĂRĂ API keys - folosește database local!
 */

import * as fs from 'fs';
import * as path from 'path';

// Load facts from database
const factsDbPath = '/Volumes/500GB-BK/cursor-ai/ai-money-projects/p2-trivia-facts/src/database/facts.json';
let facts: any[] = [];

try {
  const data = fs.readFileSync(factsDbPath, 'utf-8');
  const parsed = JSON.parse(data);
  facts = parsed.facts || parsed; // Handle nested structure
} catch {
  // Fallback facts if file doesn't exist
  facts = [
    { id: 1, category: 'Science', fact: 'Honey never spoils. Archaeologists found 3000-year-old honey in Egyptian tombs that was still edible.', source: 'National Geographic' },
    { id: 2, category: 'Space', fact: 'A day on Venus is longer than its year. Venus takes 243 Earth days to rotate but only 225 days to orbit the Sun.', source: 'NASA' },
    { id: 3, category: 'Animals', fact: 'Octopuses have three hearts and blue blood.', source: 'Marine Biology Journal' },
    { id: 4, category: 'History', fact: 'Cleopatra lived closer in time to the Moon landing than to the construction of the Great Pyramid.', source: 'History.com' },
    { id: 5, category: 'Technology', fact: 'The first computer virus was created in 1983 and was called "Elk Cloner".', source: 'Computer History Museum' },
    { id: 6, category: 'Human Body', fact: 'Your brain uses about 20% of your total oxygen and energy.', source: 'Scientific American' },
  ];
}

// Script templates for TTS
const SCRIPT_TEMPLATES = {
  casual: (fact: string) => `Did you know? ${fact} Pretty wild, right?`,
  educational: (fact: string) => `Here's an interesting fact: ${fact} This is why science is amazing!`,
  dramatic: (fact: string) => `What I'm about to tell you will blow your mind. ${fact} Let that sink in.`
};

// Get random fact by category
function getRandomFact(category?: string): typeof facts[0] {
  const filtered = category 
    ? facts.filter(f => f.category?.toLowerCase() === category.toLowerCase())
    : facts;
  return filtered[Math.floor(Math.random() * filtered.length)];
}

// Generate video script
function generateScript(fact: typeof facts[0], style: 'casual' | 'educational' | 'dramatic' = 'casual'): string {
  const factText = fact.fact || fact.content || String(fact);
  return SCRIPT_TEMPLATES[style](factText);
}

// Main demo
console.log('═'.repeat(60));
console.log('🧠 P2: TRIVIA & FACTS CHANNELS - DEMO');
console.log('═'.repeat(60));
console.log();

console.log(`📚 Database loaded: ${facts.length} facts`);
console.log();

// Get categories
const categories = [...new Set(facts.map(f => f.category).filter(Boolean))];
console.log('📂 Categories:', categories.join(', '));
console.log();

console.log('─'.repeat(60));
console.log('🎲 Random Facts Demo:');
console.log('─'.repeat(60));
console.log();

// Show 3 random facts with scripts
for (let i = 0; i < 3; i++) {
  const fact = getRandomFact();
  const style = ['casual', 'educational', 'dramatic'][i] as any;
  const script = generateScript(fact, style);
  
  console.log(`${i + 1}. [${fact.category || 'General'}] - ${style.toUpperCase()} style`);
  console.log(`   Fact: ${fact.fact || fact.content}`);
  console.log(`   Script: "${script}"`);
  console.log();
}

console.log('─'.repeat(60));
console.log();

// Show what TTS command would be
console.log('🔊 TTS Command (edge-tts - FREE):');
console.log('─'.repeat(60));
const sampleScript = generateScript(getRandomFact(), 'dramatic');
console.log(`edge-tts --voice "en-US-ChristopherNeural" --text "${sampleScript.substring(0, 50)}..." --write-media output.mp3`);
console.log('─'.repeat(60));
console.log();

console.log('═'.repeat(60));
console.log('✅ Demo complete! The full pipeline would:');
console.log('   • Pick random facts from database');
console.log('   • Generate engaging scripts (3 styles)');
console.log('   • Convert to speech with edge-tts (FREE!)');
console.log('   • Fetch images from Pexels (FREE!)');
console.log('   • Assemble video with FFmpeg');
console.log('   • Output: YouTube Shorts, TikTok, Reels');
console.log('═'.repeat(60));
