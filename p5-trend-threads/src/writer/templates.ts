import { ThreadTemplate, TemplateConfig } from '../types/index.js';

export const TEMPLATES: Record<ThreadTemplate, TemplateConfig> = {
  breaking_news: {
    type: 'breaking_news',
    minTweets: 5,
    maxTweets: 10,
    hooks: [
      '🚨 BREAKING: {topic}',
      '⚡ Just in: {topic} - here\'s what we know',
      '🔴 ALERT: Major development in {topic}',
      '📢 Breaking news about {topic} that everyone needs to see',
    ],
    structure: [
      'hook',
      'what_happened',
      'key_details',
      'implications',
      'reactions',
      'what_next',
      'cta',
    ],
    callToActions: [
      '🔔 Follow for updates as this story develops',
      'RT to spread awareness 🔄',
      'What do you think? Drop your thoughts below 👇',
      'Follow for more breaking news coverage',
    ],
  },

  explainer: {
    type: 'explainer',
    minTweets: 7,
    maxTweets: 12,
    hooks: [
      'Everyone\'s talking about {topic} but nobody\'s explaining it properly.\n\nLet me break it down 🧵',
      '{topic} is trending.\n\nHere\'s everything you need to know in 2 minutes:',
      'What is {topic} and why should you care?\n\nA simple explainer 🧵👇',
      'Confused about {topic}?\n\nI spent hours researching so you don\'t have to.\n\nHere\'s the summary:',
    ],
    structure: [
      'hook',
      'definition',
      'background',
      'key_point_1',
      'key_point_2',
      'key_point_3',
      'why_it_matters',
      'future_outlook',
      'cta',
    ],
    callToActions: [
      'Found this helpful? RT the first tweet to help others understand 🙏',
      'Follow @handle for more explainers like this',
      'Save this thread for reference 🔖',
      'Questions? Ask below and I\'ll answer 👇',
    ],
  },

  contrarian: {
    type: 'contrarian',
    minTweets: 6,
    maxTweets: 10,
    hooks: [
      'Unpopular opinion about {topic}:\n\n(This might upset some people)',
      'Everyone\'s wrong about {topic}.\n\nHere\'s what they\'re missing:',
      'Hot take: The {topic} narrative is completely backwards.\n\nLet me explain 🧵',
      'I\'m going to say something controversial about {topic}.\n\nHear me out:',
    ],
    structure: [
      'hook',
      'common_belief',
      'why_its_wrong',
      'evidence_1',
      'evidence_2',
      'real_story',
      'conclusion',
      'cta',
    ],
    callToActions: [
      'Agree or disagree? Let me know 👇',
      'RT if this made you think differently',
      'Debate me in the replies 🥊',
      'Follow for more takes that challenge the mainstream',
    ],
  },

  listicle: {
    type: 'listicle',
    minTweets: 8,
    maxTweets: 15,
    hooks: [
      '{number} things about {topic} that nobody talks about:',
      'I researched {topic} for {time}.\n\nHere are {number} mind-blowing facts:',
      '{number} reasons why {topic} is {adjective}:',
      'Everything I learned about {topic} in one thread:\n\n{number} key insights 🧵',
    ],
    structure: [
      'hook',
      'item_1',
      'item_2',
      'item_3',
      'item_4',
      'item_5',
      'item_6',
      'item_7',
      'bonus_item',
      'cta',
    ],
    callToActions: [
      'Which one surprised you most? Reply with the number 👇',
      'RT + Follow for more threads like this',
      'Save this thread 🔖 and share with someone who needs to see it',
      'Add yours in the replies! What did I miss?',
    ],
  },

  story: {
    type: 'story',
    minTweets: 8,
    maxTweets: 15,
    hooks: [
      'The untold story of {topic}:\n\nThis is wild 🧵',
      'How {topic} actually happened:\n\n(It\'s not what you think)',
      'The {topic} story that nobody knows:\n\nGrab some popcorn 🍿',
      'Let me tell you about {topic}.\n\nThis story will blow your mind:',
    ],
    structure: [
      'hook',
      'setup',
      'rising_action_1',
      'rising_action_2',
      'conflict',
      'turning_point',
      'climax',
      'resolution',
      'lesson',
      'cta',
    ],
    callToActions: [
      'Wild, right? RT to share this story',
      'Follow for more incredible stories like this',
      'Know any similar stories? Share below 👇',
      'This is why I love researching. Follow for more 🔍',
    ],
  },

  prediction: {
    type: 'prediction',
    minTweets: 6,
    maxTweets: 10,
    hooks: [
      'My prediction about {topic}:\n\n(Screenshotting this for later)',
      'Here\'s what I think will happen with {topic}:\n\n🧵',
      '{topic} is going to change everything.\n\nHere\'s my prediction:',
      'Bold prediction about {topic}:\n\nRemind me in 6 months.',
    ],
    structure: [
      'hook',
      'current_state',
      'trend_analysis',
      'prediction_1',
      'prediction_2',
      'prediction_3',
      'reasoning',
      'timeline',
      'cta',
    ],
    callToActions: [
      'What\'s YOUR prediction? 👇',
      'RT so we can check back on this later',
      'Follow to see if I\'m right',
      'Bookmark this. We\'ll revisit in 6 months 📌',
    ],
  },

  analysis: {
    type: 'analysis',
    minTweets: 8,
    maxTweets: 15,
    hooks: [
      'Deep dive: {topic}\n\nI analyzed everything. Here\'s what I found 🧵',
      'I spent {time} analyzing {topic}.\n\nThe results are fascinating:',
      '{topic}: A comprehensive analysis\n\nThread 🧵👇',
      'Let\'s break down {topic} with data:\n\n(This took me forever to research)',
    ],
    structure: [
      'hook',
      'methodology',
      'finding_1',
      'finding_2',
      'finding_3',
      'finding_4',
      'patterns',
      'implications',
      'conclusions',
      'cta',
    ],
    callToActions: [
      'What patterns do you see? Share your analysis 👇',
      'RT this if you found it valuable',
      'Follow for more data-driven threads',
      'Want me to analyze something else? Suggest below 💡',
    ],
  },

  hot_take: {
    type: 'hot_take',
    minTweets: 5,
    maxTweets: 8,
    hooks: [
      'Hot take: {topic} 🔥',
      'Controversial opinion incoming:\n\n{topic}',
      'I know this will upset people but:\n\n{topic}',
      'Here\'s a take on {topic} that will make some people mad:',
    ],
    structure: [
      'hook',
      'the_take',
      'defense_1',
      'defense_2',
      'acknowledgment',
      'conclusion',
      'cta',
    ],
    callToActions: [
      '🔥 or 🗑️? Let me know',
      'Fight me in the replies',
      'RT if you agree (or hate-RT if you don\'t)',
      'Follow for more spicy takes',
    ],
  },
};

export function getTemplate(type: ThreadTemplate): TemplateConfig {
  return TEMPLATES[type];
}

export function selectBestTemplate(category: string, score: number): ThreadTemplate {
  // High-score breaking news
  if (score >= 80 && ['politics', 'tech', 'business'].includes(category)) {
    return 'breaking_news';
  }

  // Complex topics need explainers
  if (['science', 'tech', 'finance', 'crypto'].includes(category)) {
    return 'explainer';
  }

  // Entertainment works well with stories
  if (category === 'entertainment') {
    return Math.random() > 0.5 ? 'story' : 'listicle';
  }

  // Politics and controversial topics
  if (category === 'politics') {
    return Math.random() > 0.5 ? 'analysis' : 'contrarian';
  }

  // Default to listicle (most versatile)
  const versatileTemplates: ThreadTemplate[] = ['listicle', 'explainer', 'analysis'];
  return versatileTemplates[Math.floor(Math.random() * versatileTemplates.length)];
}
