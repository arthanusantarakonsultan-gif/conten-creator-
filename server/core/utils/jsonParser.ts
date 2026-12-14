/**
 * Resilient JSON Parser & Extractor for LLM Outputs
 * Handles:
 * - Markdown fences (```json ... ```)
 * - Trailing commentary or multiple JSON blocks
 * - Unbalanced or unescaped characters
 * - Partial truncation / trailing commas
 */

export function extractJsonFromText<T = any>(text: string, defaultValue?: T): T {
  if (!text || typeof text !== 'string') {
    if (defaultValue !== undefined) return defaultValue;
    throw new Error('Empty text provided for JSON extraction');
  }

  let cleaned = text.trim();

  // 1. Direct parse attempt
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Continue to advanced extractors
  }

  // 2. Strip Markdown code blocks
  if (cleaned.includes('```')) {
    const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch && codeBlockMatch[1]) {
      try {
        return JSON.parse(codeBlockMatch[1].trim()) as T;
      } catch {
        cleaned = codeBlockMatch[1].trim();
      }
    }
  }

  // 3. Find outer matching { ... } or [ ... ]
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');

  let startIdx = -1;
  let isObject = true;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    isObject = true;
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    isObject = false;
  }

  if (startIdx !== -1) {
    const openChar = isObject ? '{' : '[';
    const closeChar = isObject ? '}' : ']';

    let depth = 0;
    let inString = false;
    let escape = false;
    let endIdx = -1;

    for (let i = startIdx; i < cleaned.length; i++) {
      const char = cleaned[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (char === '\\') {
        escape = true;
        continue;
      }

      if (char === '"') {
        inString = !inString;
        continue;
      }

      if (!inString) {
        if (char === openChar) {
          depth++;
        } else if (char === closeChar) {
          depth--;
          if (depth === 0) {
            endIdx = i;
            break;
          }
        }
      }
    }

    if (endIdx !== -1) {
      const candidate = cleaned.slice(startIdx, endIdx + 1);
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // Try sanitizing trailing commas before closing braces
        const sanitized = candidate
          .replace(/,\s*([\}\]])/g, '$1')
          .replace(/[\u0000-\u001F\u007F-\u009F]/g, (c) => (c === '\n' || c === '\r' || c === '\t' ? c : ''));
        try {
          return JSON.parse(sanitized) as T;
        } catch {
          // Continue
        }
      }
    }
  }

  // 4. Last resort greedy regex match
  const greedyMatch = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (greedyMatch && greedyMatch[0]) {
    try {
      const sanitized = greedyMatch[0]
        .replace(/,\s*([\}\]])/g, '$1')
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, (c) => (c === '\n' || c === '\r' || c === '\t' ? c : ''));
      return JSON.parse(sanitized) as T;
    } catch {
      // Failed
    }
  }

  if (defaultValue !== undefined) {
    return defaultValue;
  }

  throw new Error(`Failed to extract valid JSON from LLM response. Text sample: "${text.slice(0, 150)}..."`);
}
