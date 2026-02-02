/**
 * P1: Reddit Stories Demo
 * Funcționează FĂRĂ API keys - folosește mock data + TTS real!
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';

const execAsync = promisify(exec);

// Mock Reddit stories (simulează r/AmItheAsshole, r/tifu)
const mockStories = [
  {
    id: 'abc123',
    subreddit: 'AmItheAsshole',
    title: 'AITA for telling my roommate their cooking smells bad?',
    selftext: `So I (25M) have been living with my roommate (27F) for about 6 months. She's generally a great roommate, but there's one issue - her cooking.

Every night, she makes these elaborate dishes that honestly smell terrible to me. I've tried to be polite about it, but last night I finally snapped and told her that her cooking makes the whole apartment smell awful.

She got really upset and hasn't spoken to me since. My other friends are split - some say I was too harsh, others say I had a right to voice my concerns.

Reddit, AITA?`,
    score: 12453,
    num_comments: 892,
    created_utc: Date.now() / 1000
  },
  {
    id: 'def456',
    subreddit: 'tifu',
    title: 'TIFU by accidentally sending a meme to my boss',
    selftext: `This happened today and I'm still cringing.

I was texting my friend about our terrible Monday meeting, and I sent them a meme making fun of corporate culture. Except... I didn't send it to my friend. I sent it to my boss.

The meme was about how pointless meetings are, and we had JUST finished a 2-hour meeting that my boss organized.

My boss hasn't responded yet, but I saw them look at their phone and then look directly at me. I'm updating my LinkedIn as we speak.

TL;DR: Sent anti-meeting meme to the person who called the meeting.`,
    score: 28901,
    num_comments: 1523,
    created_utc: Date.now() / 1000
  }
];

// Transform story to narration script
function storyToScript(story: typeof mockStories[0]): string {
  const intro = `This story comes from the ${story.subreddit} subreddit, titled: "${story.title}".\n\n`;
  
  // Clean and format the story
  let content = story.selftext
    .replace(/\n{3,}/g, '\n\n')  // Remove excessive newlines
    .replace(/TL;DR/g, 'Too long, didn\'t read')  // Expand TL;DR
    .replace(/AITA/g, 'Am I the asshole')
    .replace(/TIFU/g, 'Today I messed up')
    .replace(/\((\d+[MF])\)/g, '')  // Remove age/gender markers
    .trim();
  
  const outro = `\n\nSo Reddit, what do you think? Let me know in the comments. And don't forget to like and subscribe for more stories like this!`;
  
  return intro + content + outro;
}

// Main demo
async function main() {
  console.log('═'.repeat(60));
  console.log('📖 P1: REDDIT STORY CHANNELS - DEMO');
  console.log('═'.repeat(60));
  console.log();

  console.log('📥 Fetched Stories (Mock Data):');
  console.log('─'.repeat(60));
  mockStories.forEach((story, i) => {
    console.log(`${i + 1}. r/${story.subreddit}: "${story.title}"`);
    console.log(`   ⬆️ ${story.score.toLocaleString()} upvotes | 💬 ${story.num_comments} comments`);
    console.log();
  });

  // Process first story
  const story = mockStories[0];
  const script = storyToScript(story);

  console.log('─'.repeat(60));
  console.log('📝 Generated Narration Script:');
  console.log('─'.repeat(60));
  console.log(script.substring(0, 500) + '...');
  console.log();

  // Try to generate actual TTS!
  console.log('─'.repeat(60));
  console.log('🔊 Generating TTS with edge-tts (FREE!):');
  console.log('─'.repeat(60));

  const outputDir = '/Volumes/500GB-BK/cursor-ai/ai-money-projects/examples/output';
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const audioPath = `${outputDir}/p1-demo-audio.mp3`;
  const shortScript = script.substring(0, 300); // Shorter for demo

  try {
    const escapedScript = shortScript.replace(/"/g, '\\"').replace(/\n/g, ' ');
    await execAsync(
      `export PATH="$PATH:/Users/clawmvp/.local/bin" && edge-tts --voice "en-US-ChristopherNeural" --text "${escapedScript}" --write-media "${audioPath}"`,
      { maxBuffer: 10 * 1024 * 1024 }
    );
    
    console.log(`✅ Audio generated: ${audioPath}`);
    
    // Get file info
    const stats = fs.statSync(audioPath);
    console.log(`   Size: ${(stats.size / 1024).toFixed(1)} KB`);
  } catch (error: any) {
    console.log(`⚠️ TTS failed: ${error.message}`);
    console.log('   (This is expected if edge-tts path is not in PATH)');
  }

  console.log();
  console.log('═'.repeat(60));
  console.log('✅ Demo complete! The full pipeline would:');
  console.log('   • Scrape top stories from Reddit');
  console.log('   • Transform to engaging narration scripts');
  console.log('   • Generate voiceover with edge-tts (FREE!)');
  console.log('   • Overlay on gameplay/background video');
  console.log('   • Add subtitles automatically');
  console.log('   • Export for YouTube, TikTok, Instagram');
  console.log('═'.repeat(60));
}

main().catch(console.error);
