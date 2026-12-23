import { buildShareUrl, parseShared, toShared } from './share';
import { makeMixtape } from '../test/fixtures';

const HASH = 'a'.repeat(64);
const valid = () => toShared(makeMixtape(), new Map([['t2', HASH]]));
const withTrack = (change: object) => ({ ...valid(), tracks: [{ ...valid().tracks[0], ...change }] });

describe('toShared', () => {
  it('merges notes and memo hashes into tracks, and leaves private fields out', () => {
    const shared = toShared(
      makeMixtape({ notes: { t1: { text: 'x', voiceMemo: 'data:audio/webm;base64,AAAA' } }, share: { id: 'i', stale: false } }),
      new Map([['t1', HASH]]),
    );
    expect(shared.tracks[0]).toMatchObject({ note: 'x', voiceMemo: HASH });
    expect(shared.tracks[1]).toMatchObject({ note: '' });
    expect(shared.tracks[1]).not.toHaveProperty('voiceMemo');
    expect(shared).not.toHaveProperty('share');
    expect(JSON.stringify(shared)).not.toContain('data:audio');
  });

  it('keeps a separate note for each copy of a repeated song', () => {
    const [first, second] = makeMixtape().tracks;
    const shared = toShared(
      makeMixtape({ tracks: [first!, second!, first!], notes: { t1: { text: 'opener' }, 't1-2': { text: 'reprise' } } }),
    );
    expect(shared.tracks.map((t) => t.note)).toEqual(['opener', '', 'reprise']);
  });
});

describe('buildShareUrl', () => {
  it('builds a short link', () => {
    expect(buildShareUrl('abc', 'https://mixtape.example')).toBe('https://mixtape.example/s/abc');
    expect(buildShareUrl('abc')).toBe(`${window.location.origin}/s/abc`);
  });
});

describe('parseShared', () => {
  it('accepts a shared mixtape and drops unknown fields', () => {
    expect(parseShared(valid())).toEqual(valid());
    expect(parseShared({ ...valid(), extra: 1 })).toEqual(valid());
  });

  it('drops an image that is not https', () => {
    expect(parseShared(withTrack({ imageUrl: 'javascript:alert(1)' }))?.tracks[0]).not.toHaveProperty('imageUrl');
  });

  it.each([
    ['null', null],
    ['text', 'nope'],
    ['missing tracks', { ...valid(), tracks: undefined }],
    ['missing playlist', { ...valid(), playlist: null }],
    ['a non-text title', { ...valid(), title: 1 }],
    ['a playlist link that is not Spotify', { ...valid(), playlist: { ...valid().playlist, spotifyUrl: 'https://evil.example' } }],
    ['a null track', { ...valid(), tracks: [null] }],
    ['a track without a name', withTrack({ name: undefined })],
    ['bad artists', withTrack({ artists: [1] })],
    ['a bad duration', withTrack({ durationMs: '1' })],
    ['a script link', withTrack({ spotifyUrl: 'javascript:alert(1)' })],
    ['a bad memo hash', withTrack({ voiceMemo: '../x' })],
  ])('rejects %s', (_name, input) => {
    expect(parseShared(input)).toBeUndefined();
  });
});
