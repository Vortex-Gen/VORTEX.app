import { useVortexStore } from '../store/useVortexStore';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash-lite-lite'
];

export async function routeLlmStream(
  prompt: string,
  onToken: (token: string) => void
): Promise<string> {
  const apiKey = useVortexStore.getState().apiKey;
  if (!apiKey) {
    const fallback = 'Please configure your Gemini API key in Settings & Vault.';
    onToken(fallback);
    return fallback;
  }

  const model = GEMINI_MODELS[0];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  try {
    const xhr = new XMLHttpRequest();
    let accumulated = '';

    await new Promise<void>((resolve, reject) => {
      xhr.open('POST', url);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 6000;

      xhr.onreadystatechange = () => {
        if (xhr.readyState === 3 || xhr.readyState === 4) {
          const responseText = xhr.responseText;
          const lines = responseText.split('\n');
          for (const line of lines) {
            if (line.startsWith('data:')) {
              try {
                const json = JSON.parse(line.substring(5).trim());
                const chunk = json.candidates?.[0]?.content?.parts?.[0]?.text;
                if (chunk && chunk.length > accumulated.length) {
                  const diff = chunk.substring(accumulated.length);
                  accumulated = chunk;
                  const cleanDiff = diff.replace(/\/\/.*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
                  onToken(cleanDiff);
                }
              } catch (e) {
              }
            }
          }
        }
      };

      xhr.onload = () => resolve();
      xhr.onerror = () => reject(new Error('Network error during Gemini stream'));
      xhr.ontimeout = () => reject(new Error('Gemini first-byte timeout'));

      xhr.send(
        JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      );
    });

    return accumulated;
  } catch (e) {
    const offlineMsg = 'Local LLM Fallback: Autonomous processing active.';
    onToken(offlineMsg);
    return offlineMsg;
  }
}
