import { expect, test } from 'vitest';
import { poolFor, tagsOf } from '../src/music';
const known = new Set(['sun', 'planets', 'deep', 'saturn', 'titan']);
const T = ['Deep Space Drift.mp3', 'sun-1.mp3', 'sun-2.mp3', 'planets.mp3', 'saturn rings.mp3', 'Sunday.mp3'].map((name) => ({ name, tags: tagsOf(name, known) }));
const at = (...p: string[]) => poolFor(T, p).map((t) => t.name);
test('music follows the place, most specific first', () => {
  expect(at('sun')).toEqual(['sun-1.mp3', 'sun-2.mp3']); expect(at('titan', 'saturn', 'planets')).toEqual(['saturn rings.mp3']); expect(at('mars', 'planets')).toEqual(['planets.mp3']); expect(at('deep')).toEqual(['Deep Space Drift.mp3']);
});
test('untagged tracks fill gaps, and a lone track plays everywhere', () => { expect(poolFor(T.filter((t) => t.name !== 'planets.mp3'), ['mars', 'planets']).map((t) => t.name)).toEqual(['Sunday.mp3']); expect(poolFor([T[0]], ['mars', 'planets'])).toHaveLength(1); });
