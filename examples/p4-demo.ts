/**
 * P4: Podcast Clip Factory Demo
 * Funcționează FĂRĂ API keys - demonstrează viral scoring!
 */

// Mock podcast episode data
const mockPodcastEpisode = {
  title: "The Future of AI with Sam Altman",
  podcast: "Tech Talk Daily",
  duration: 3720, // 62 minutes
  publishedAt: new Date().toISOString()
};

// Mock transcript segments with sentiment/emotion data
const mockSegments = [
  {
    start: 120,
    end: 180,
    text: "You know what really surprises me? Most people still think AI is just about chatbots. But here's the thing - we're building something that could fundamentally change how humans work, create, and even think.",
    emotion: 'passionate',
    hasQuestion: true,
    sentiment: 0.8
  },
  {
    start: 450,
    end: 510,
    text: "Let me tell you a story that happened last week. An artist used our tools to create something that made me cry. Actual tears. And I thought - this is why we do what we do.",
    emotion: 'emotional',
    hasPersonalStory: true,
    sentiment: 0.9
  },
  {
    start: 890,
    end: 940,
    text: "Here's my controversial take: I think in five years, the idea of a traditional 9-to-5 job will seem as outdated as a fax machine. AI won't take your job - it'll transform what 'job' even means.",
    emotion: 'confident',
    isControversial: true,
    sentiment: 0.7
  },
  {
    start: 1200,
    end: 1250,
    text: "Ha! That's hilarious. You know, people always ask me about AGI timelines, and I always give the same answer - I genuinely don't know, and anyone who claims to know is lying.",
    emotion: 'humorous',
    hasLaugh: true,
    sentiment: 0.6
  },
  {
    start: 1800,
    end: 1860,
    text: "The one thing I want everyone watching this to understand is: the future isn't something that happens TO you. It's something you help CREATE. Start learning AI tools today. Not tomorrow. Today.",
    emotion: 'motivational',
    hasCTA: true,
    sentiment: 0.85
  }
];

// Viral Score Algorithm
function calculateViralScore(segment: typeof mockSegments[0]): {
  score: number;
  breakdown: Record<string, number>;
} {
  const breakdown: Record<string, number> = {};
  
  // Hook strength (first few words engagement)
  const hookWords = ['You know', 'Let me tell you', 'Here\'s', 'The one thing'];
  const hasHook = hookWords.some(hw => segment.text.startsWith(hw));
  breakdown['hook'] = hasHook ? 20 : 5;
  
  // Emotion intensity
  const emotionScores: Record<string, number> = {
    'passionate': 18, 'emotional': 20, 'confident': 15, 'humorous': 16, 'motivational': 17
  };
  breakdown['emotion'] = emotionScores[segment.emotion] || 10;
  
  // Content factors
  breakdown['question'] = segment.hasQuestion ? 15 : 0;
  breakdown['story'] = segment.hasPersonalStory ? 18 : 0;
  breakdown['controversial'] = segment.isControversial ? 20 : 0;
  breakdown['laugh'] = segment.hasLaugh ? 12 : 0;
  breakdown['cta'] = segment.hasCTA ? 10 : 0;
  
  // Length bonus (30-60s optimal)
  const duration = segment.end - segment.start;
  breakdown['length'] = (duration >= 30 && duration <= 70) ? 10 : 0;
  
  // Sentiment strength
  breakdown['sentiment'] = Math.round(segment.sentiment * 10);
  
  const score = Math.min(100, Object.values(breakdown).reduce((a, b) => a + b, 0));
  
  return { score, breakdown };
}

// Main demo
console.log('═'.repeat(60));
console.log('🎙️ P4: PODCAST CLIP FACTORY - DEMO');
console.log('═'.repeat(60));
console.log();

console.log(`📻 Podcast: "${mockPodcastEpisode.podcast}"`);
console.log(`📝 Episode: "${mockPodcastEpisode.title}"`);
console.log(`⏱️ Duration: ${Math.round(mockPodcastEpisode.duration / 60)} minutes`);
console.log();

console.log('─'.repeat(60));
console.log('🎯 Viral Clip Analysis:');
console.log('─'.repeat(60));

// Analyze and sort segments
const analyzedClips = mockSegments
  .map(segment => ({
    ...segment,
    ...calculateViralScore(segment)
  }))
  .sort((a, b) => b.score - a.score);

analyzedClips.forEach((clip, i) => {
  console.log();
  console.log(`${i + 1}. CLIP [${formatTime(clip.start)} - ${formatTime(clip.end)}]`);
  console.log(`   🏆 VIRAL SCORE: ${clip.score}/100`);
  console.log(`   💭 Emotion: ${clip.emotion}`);
  console.log(`   📊 Breakdown:`);
  Object.entries(clip.breakdown).forEach(([key, value]) => {
    if (value > 0) {
      console.log(`      • ${key}: +${value}`);
    }
  });
  console.log(`   📜 "${clip.text.substring(0, 70)}..."`);
});

console.log();
console.log('─'.repeat(60));
console.log('🎬 Top Clip for Export:');
console.log('─'.repeat(60));

const topClip = analyzedClips[0];
console.log();
console.log(`"${topClip.text}"`);
console.log();
console.log(`Score: ${topClip.score}/100 | Duration: ${topClip.end - topClip.start}s`);
console.log(`Perfect for: TikTok, Instagram Reels, YouTube Shorts`);

console.log();
console.log('═'.repeat(60));
console.log('✅ Demo complete! The full pipeline would:');
console.log('   • Ingest podcasts via RSS feed or YouTube');
console.log('   • Transcribe with Whisper (word-level timestamps)');
console.log('   • Analyze each segment with viral scoring');
console.log('   • Extract top clips automatically');
console.log('   • Add animated captions');
console.log('   • Export video with speaker visualization');
console.log('═'.repeat(60));

// Helper function
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
