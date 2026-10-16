import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';

// Obtenção da chave de API do Gemini/Google AI
const apiKey = 
  process.env.GEMINI_API_KEY || 
  process.env.GOOGLE_GENAI_API_KEY || 
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

export const ai = genkit({
  plugins: [googleAI(apiKey ? { apiKey } : {})],
});
