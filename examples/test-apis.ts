/**
 * Test OpenAI & ElevenLabs APIs
 */

import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

// Load env from root
dotenv.config({ path: '/Volumes/500GB-BK/cursor-ai/.env' });

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;

console.log('═'.repeat(60));
console.log('🔑 API KEY TEST');
console.log('═'.repeat(60));
console.log();

// Test OpenAI
async function testOpenAI() {
  console.log('🤖 Testing OpenAI API...');
  
  if (!OPENAI_API_KEY) {
    console.log('   ❌ OPENAI_API_KEY not found in .env');
    return false;
  }
  
  console.log(`   Key: ${OPENAI_API_KEY.substring(0, 20)}...`);
  
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Say "Hello, AI Money Projects!" in exactly those words.' }],
        max_tokens: 50
      })
    });
    
    const data = await response.json();
    
    if (data.error) {
      console.log(`   ❌ Error: ${data.error.message}`);
      return false;
    }
    
    const message = data.choices?.[0]?.message?.content;
    console.log(`   ✅ OpenAI Response: "${message}"`);
    return true;
  } catch (error: any) {
    console.log(`   ❌ Error: ${error.message}`);
    return false;
  }
}

// Test ElevenLabs
async function testElevenLabs() {
  console.log();
  console.log('🎤 Testing ElevenLabs API...');
  
  if (!ELEVENLABS_API_KEY) {
    console.log('   ❌ ELEVENLABS_API_KEY not found in .env');
    return false;
  }
  
  console.log(`   Key: ${ELEVENLABS_API_KEY.substring(0, 20)}...`);
  
  try {
    // First, get available voices
    const voicesResponse = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: {
        'xi-api-key': ELEVENLABS_API_KEY
      }
    });
    
    const voicesData = await voicesResponse.json();
    
    if (voicesData.detail) {
      console.log(`   ❌ Error: ${voicesData.detail.message || voicesData.detail}`);
      return false;
    }
    
    const voices = voicesData.voices?.slice(0, 3) || [];
    console.log(`   ✅ Found ${voicesData.voices?.length || 0} voices`);
    console.log(`   📋 Sample voices: ${voices.map((v: any) => v.name).join(', ')}`);
    
    // Generate a short audio sample
    console.log('   🔊 Generating test audio...');
    
    const voiceId = 'EXAVITQu4vr4xnSDxMaL'; // Sarah voice
    const ttsResponse = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': ELEVENLABS_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: 'Hello! Welcome to AI Money Projects. Let\'s make some content!',
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75
        }
      })
    });
    
    if (!ttsResponse.ok) {
      const errorData = await ttsResponse.json();
      console.log(`   ❌ TTS Error: ${errorData.detail?.message || JSON.stringify(errorData)}`);
      return false;
    }
    
    // Save audio file
    const audioBuffer = await ttsResponse.arrayBuffer();
    const outputPath = '/Volumes/500GB-BK/cursor-ai/ai-money-projects/examples/output/elevenlabs-test.mp3';
    
    fs.writeFileSync(outputPath, Buffer.from(audioBuffer));
    
    const stats = fs.statSync(outputPath);
    console.log(`   ✅ Audio generated: ${outputPath}`);
    console.log(`   📊 Size: ${(stats.size / 1024).toFixed(1)} KB`);
    
    return true;
  } catch (error: any) {
    console.log(`   ❌ Error: ${error.message}`);
    return false;
  }
}

// Run tests
async function main() {
  const openaiOk = await testOpenAI();
  const elevenlabsOk = await testElevenLabs();
  
  console.log();
  console.log('═'.repeat(60));
  console.log('📊 RESULTS');
  console.log('═'.repeat(60));
  console.log(`   OpenAI:     ${openaiOk ? '✅ WORKING' : '❌ FAILED'}`);
  console.log(`   ElevenLabs: ${elevenlabsOk ? '✅ WORKING' : '❌ FAILED'}`);
  console.log('═'.repeat(60));
  
  if (openaiOk && elevenlabsOk) {
    console.log();
    console.log('🎉 All APIs working! You can now generate content with:');
    console.log('   • GPT-4 for scripts and analysis');
    console.log('   • ElevenLabs for premium voice generation');
  }
}

main().catch(console.error);
