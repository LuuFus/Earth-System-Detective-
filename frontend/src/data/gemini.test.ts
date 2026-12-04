import { describe, expect, it } from 'vitest';
import { newsPrompt, parseGrounded } from './gemini';

// A trimmed real-shaped answer: two chunks from one site (same uri), one from another.
const grounded = {
  candidates: [
    {
      content: { parts: [{ text: 'Пожежа ' }, { text: 'біля Балаклії.' }] },
      groundingMetadata: {
        groundingChunks: [
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a', title: 'suspilne.media' } },
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a', title: 'suspilne.media' } },
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/b', title: 'ukrinform.ua' } },
          { retrievedContext: {} },
        ],
        searchEntryPoint: { renderedContent: '<div class="chip">search</div>' },
      },
    },
  ],
};

describe('parseGrounded', () => {
  it('joins the text, drops duplicate links and keeps the search suggestions', () => {
    const a = parseGrounded(grounded, 'gemini-2.5-flash');
    expect(a).not.toBeNull();
    expect(a?.text).toBe('Пожежа біля Балаклії.');
    expect(a?.model).toBe('gemini-2.5-flash');
    expect(a?.links).toEqual([
      { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a', domain: 'suspilne.media' },
      { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/b', domain: 'ukrinform.ua' },
    ]);
    expect(a?.suggestions).toBe('<div class="chip">search</div>');
  });

  it('has no links and no suggestions when Google gave no grounding', () => {
    const a = parseGrounded({ candidates: [{ content: { parts: [{ text: 'Нічого.' }] } }] }, 'm');
    expect(a).toEqual({ text: 'Нічого.', model: 'm', links: [], suggestions: null });
  });

  it('is null for an empty or unusable answer', () => {
    expect(parseGrounded({}, 'm')).toBeNull();
    expect(parseGrounded(null, 'm')).toBeNull();
    expect(parseGrounded({ candidates: [{ content: { parts: [{ text: '  ' }] } }] }, 'm')).toBeNull();
  });
});

describe('newsPrompt', () => {
  const q = { place: 'Балаклія', country: 'Україна', start: '2022-04-14', end: '2022-04-17', ha: 1200 };
  it('names the place, dates and size, and forbids guessing a cause', () => {
    const p = newsPrompt(q, 'uk');
    expect(p).toContain('Балаклія');
    expect(p).toContain('2022-04-14');
    expect(p).toContain('2022-04-17');
    expect(p).toContain('1200');
    expect(p).toContain('нічого не знайдено');
    expect(p).toContain('120');
  });
  it('is in English for the English page and copes with no country or size', () => {
    const p = newsPrompt({ ...q, country: null, ha: null }, 'en');
    expect(p).toContain('nothing found');
    expect(p).not.toContain('null');
  });
});
