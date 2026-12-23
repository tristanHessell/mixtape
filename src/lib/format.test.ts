import { formatDuration, formatList } from './format';

describe('format', () => {
  it.each([
    [0, '0:00'],
    [187_000, '3:07'],
    [242_500, '4:03'],
    [3_600_000, '60:00'],
    [-5, '0:00'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatDuration(ms, 'en')).toBe(expected);
  });

  it('joins artists with the locale conjunction', () => {
    expect(formatList(['A'], 'en')).toBe('A');
    expect(formatList(['A', 'B', 'C'], 'en')).toBe('A, B, and C');
    expect(formatList(['A', 'B'], 'de')).toBe('A und B');
  });
});
