/**
 * FREE TTS Providers - No API Key Required
 * Alternatives to ElevenLabs
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

// ============================================
// Option 1: Edge TTS (Microsoft, Free!)
// ============================================
export async function edgeTTS(
  text: string, 
  outputPath: string,
  voice = 'en-US-ChristopherNeural' // Great male voice
): Promise<string> {
  // Using edge-tts Python package (most reliable)
  const escapedText = text.replace(/"/g, '\\"').replace(/\n/g, ' ');
  
  await execAsync(
    `edge-tts --voice "${voice}" --text "${escapedText}" --write-media "${outputPath}"`,
    { maxBuffer: 10 * 1024 * 1024 }
  );
  
  return outputPath;
}

// Available voices for edge-tts
export const EDGE_VOICES = {
  // English - US
  'en-us-male': 'en-US-ChristopherNeural',
  'en-us-female': 'en-US-JennyNeural',
  'en-us-narrator': 'en-US-GuyNeural',
  
  // English - UK
  'en-gb-male': 'en-GB-RyanNeural',
  'en-gb-female': 'en-GB-SoniaNeural',
  
  // Romanian
  'ro-male': 'ro-RO-EmilNeural',
  'ro-female': 'ro-RO-AlinaNeural',
  
  // Spanish
  'es-male': 'es-ES-AlvaroNeural',
  'es-female': 'es-ES-ElviraNeural',
  
  // German
  'de-male': 'de-DE-ConradNeural',
  'de-female': 'de-DE-KatjaNeural',
  
  // French
  'fr-male': 'fr-FR-HenriNeural',
  'fr-female': 'fr-FR-DeniseNeural',
};

// ============================================
// Option 2: gTTS (Google TTS, Free!)
// ============================================
export async function googleTTS(
  text: string,
  outputPath: string,
  lang = 'en'
): Promise<string> {
  // Using gtts Python package
  const escapedText = text.replace(/"/g, '\\"').replace(/\n/g, ' ');
  
  await execAsync(
    `gtts-cli "${escapedText}" --lang ${lang} --output "${outputPath}"`,
    { maxBuffer: 10 * 1024 * 1024 }
  );
  
  return outputPath;
}

// ============================================
// Option 3: Piper TTS (Offline, High Quality)
// ============================================
export async function piperTTS(
  text: string,
  outputPath: string,
  model = 'en_US-amy-medium'
): Promise<string> {
  // Piper is a fast local TTS
  const escapedText = text.replace(/"/g, '\\"');
  
  await execAsync(
    `echo "${escapedText}" | piper --model ${model} --output_file "${outputPath}"`,
    { maxBuffer: 10 * 1024 * 1024 }
  );
  
  return outputPath;
}

// ============================================
// Option 4: macOS Say (Built-in, Free!)
// ============================================
export async function macSay(
  text: string,
  outputPath: string,
  voice = 'Samantha' // or Daniel, Alex, etc.
): Promise<string> {
  const escapedText = text.replace(/"/g, '\\"').replace(/\n/g, ' ');
  const aiffPath = outputPath.replace('.mp3', '.aiff');
  
  // Generate with say command
  await execAsync(`say -v "${voice}" -o "${aiffPath}" "${escapedText}"`);
  
  // Convert to MP3
  await execAsync(`ffmpeg -y -i "${aiffPath}" -acodec libmp3lame -q:a 2 "${outputPath}"`);
  
  // Cleanup
  fs.unlinkSync(aiffPath);
  
  return outputPath;
}

// ============================================
// Universal Free TTS Function
// ============================================
export async function freeTTS(
  text: string,
  outputPath: string,
  options?: {
    provider?: 'edge' | 'gtts' | 'piper' | 'mac';
    voice?: string;
    lang?: string;
  }
): Promise<string> {
  const provider = options?.provider || 'edge';
  
  // Ensure output directory exists
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  try {
    switch (provider) {
      case 'gtts':
        return await googleTTS(text, outputPath, options?.lang || 'en');
      case 'piper':
        return await piperTTS(text, outputPath, options?.voice);
      case 'mac':
        return await macSay(text, outputPath, options?.voice || 'Samantha');
      case 'edge':
      default:
        return await edgeTTS(text, outputPath, options?.voice || EDGE_VOICES['en-us-male']);
    }
  } catch (error: any) {
    console.error(`TTS provider ${provider} failed:`, error.message);
    
    // Fallback to macOS say if on Mac
    if (process.platform === 'darwin' && provider !== 'mac') {
      console.log('Falling back to macOS say...');
      return await macSay(text, outputPath);
    }
    
    throw error;
  }
}

export default freeTTS;
