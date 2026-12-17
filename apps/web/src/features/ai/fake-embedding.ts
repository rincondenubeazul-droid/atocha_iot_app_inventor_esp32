/**
 * Deterministic stand-in for real embeddings (development and E2E without a
 * Voyage key): a normalized bag of hashed word stems. Texts that share words
 * get similar vectors, which is enough to exercise the chat's search.
 */
export const EMBEDDING_DIMENSIONS = 1024;

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3)
      // Crude stemming so "campaña" and "campañas" land together.
      .map((word) => word.slice(0, 6))
  );
}

/** FNV-1a 32-bit hash. */
function hash(word: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function fakeEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const word of words(text)) {
    const h = hash(word);
    vector[h % EMBEDDING_DIMENSIONS]! += (h & 0x80000000) === 0 ? 1 : -1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    vector[0] = 1;
    return vector;
  }
  return vector.map((value) => Number((value / norm).toFixed(6)));
}
