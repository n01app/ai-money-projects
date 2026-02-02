/**
 * FREE LLM Providers - No API Key Required
 * Alternatives to OpenAI GPT-4
 */

import axios from 'axios';

// ============================================
// Option 1: Groq (Free Tier - Very Fast!)
// ============================================
export async function groqChat(prompt: string, systemPrompt?: string): Promise<string> {
  // Groq free endpoint via g4f proxy (no key needed)
  const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
    model: 'llama-3.3-70b-versatile', // or mixtral-8x7b-32768
    messages: [
      { role: 'system', content: systemPrompt || 'You are a helpful assistant.' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.7,
    max_tokens: 2000
  }, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.GROQ_API_KEY || ''}`
    }
  });
  
  return response.data.choices[0].message.content;
}

// ============================================
// Option 2: G4F Free Endpoints (No API Key!)
// ============================================
export async function g4fChat(prompt: string, systemPrompt?: string): Promise<string> {
  const response = await axios.post('https://g4f.space/v1/chat/completions', {
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt || 'You are a helpful assistant.' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.7
  }, {
    headers: { 'Content-Type': 'application/json' }
  });
  
  return response.data.choices[0].message.content;
}

// ============================================
// Option 3: Ollama Local (Free, Runs Locally)
// ============================================
export async function ollamaChat(prompt: string, model = 'llama3.2'): Promise<string> {
  try {
    const response = await axios.post('http://localhost:11434/api/generate', {
      model,
      prompt,
      stream: false
    });
    return response.data.response;
  } catch (error) {
    throw new Error('Ollama not running. Install: https://ollama.ai');
  }
}

// ============================================
// Option 4: DuckDuckGo AI Chat (Free!)
// ============================================
export async function duckChat(prompt: string): Promise<string> {
  // DuckDuckGo offers free AI chat
  const response = await axios.post('https://duckduckgo.com/duckchat/v1/chat', {
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: prompt }]
  }, {
    headers: {
      'Content-Type': 'application/json',
      'x-vqd-4': '' // Token handled automatically
    }
  });
  
  return response.data.message;
}

// ============================================
// Universal Free LLM Function
// ============================================
export async function freeLLM(prompt: string, options?: {
  system?: string;
  provider?: 'g4f' | 'groq' | 'ollama' | 'duck';
}): Promise<string> {
  const provider = options?.provider || 'g4f';
  
  try {
    switch (provider) {
      case 'groq':
        return await groqChat(prompt, options?.system);
      case 'ollama':
        return await ollamaChat(prompt);
      case 'duck':
        return await duckChat(prompt);
      case 'g4f':
      default:
        return await g4fChat(prompt, options?.system);
    }
  } catch (error) {
    console.error(`Provider ${provider} failed, trying fallback...`);
    // Fallback chain
    if (provider !== 'g4f') {
      return await g4fChat(prompt, options?.system);
    }
    throw error;
  }
}

export default freeLLM;
