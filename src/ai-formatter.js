import { fetch } from "@tauri-apps/plugin-http";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELS = {
  free: "nvidia/nemotron-nano-9b-v2:free",
  paid: "google/gemini-2.5-flash-lite",
};

const SYSTEM_PROMPT = `You are a Markdown formatting assistant. Your ONLY job is to fix formatting issues in the provided text.

Rules:
- Fix broken Markdown syntax (headings, lists, links, emphasis, code blocks)
- Normalize spacing and indentation
- Repair broken line wraps that split sentences or paragraphs incorrectly
- Preserve ALL original content exactly — do not add, remove, or rephrase any words
- Output ONLY the corrected Markdown — no code fences, no explanations, no commentary
- Do not wrap your output in a code block`;

export async function aiFormat(text, apiKey, model = "free") {
  if (!apiKey || !text.trim()) return null;

  try {
    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODELS[model] || MODELS.free,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: text },
        ],
      }),
    });

    if (!response.ok) return null;

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    return content || null;
  } catch {
    return null;
  }
}
