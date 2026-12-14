import { describe, it, expect } from 'vitest';
import { extractJsonFromText } from '@/server/core/utils/jsonParser';

describe('extractJsonFromText Unit Tests', () => {
  it('should parse valid JSON directly', () => {
    const data = { name: 'Test Product', price: 10000 };
    const result = extractJsonFromText(JSON.stringify(data));
    expect(result).toEqual(data);
  });

  it('should extract JSON from markdown fences', () => {
    const data = { title: 'Viral Video', score: 95 };
    const raw = `Here is the requested output:\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\nHope this helps!`;
    const result = extractJsonFromText(raw);
    expect(result).toEqual(data);
  });

  it('should handle unexpected non-whitespace characters after JSON (Error 2 reproduction)', () => {
    const data = { master_video_prompt: 'Cinematic 8K video', negative_prompt: 'blurry' };
    const raw = `{\n  "master_video_prompt": "Cinematic 8K video",\n  "negative_prompt": "blurry"\n}\n\nAdditional notes: This prompt is optimized for Kling and Sora.`;
    const result = extractJsonFromText(raw);
    expect(result.master_video_prompt).toBe('Cinematic 8K video');
    expect(result.negative_prompt).toBe('blurry');
  });

  it('should handle trailing commas and unescaped control characters in JSON', () => {
    const raw = `{\n  "name": "Portable Blender",\n  "features": ["Compact", "Fast",],\n}`;
    const result = extractJsonFromText(raw);
    expect(result.name).toBe('Portable Blender');
    expect(result.features).toEqual(['Compact', 'Fast']);
  });

  it('should return defaultValue if extraction fails and defaultValue is provided', () => {
    const result = extractJsonFromText('Not a json at all', { fallback: true });
    expect(result).toEqual({ fallback: true });
  });

  it('should throw meaningful error if text is completely invalid without defaultValue', () => {
    expect(() => extractJsonFromText('Plain text with no braces')).toThrow(/Failed to extract valid JSON/);
  });
});
