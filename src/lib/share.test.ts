import { compressToEncodedURIComponent } from 'lz-string';
import { buildShareUrl, decodeShare, encodeShare, toShared } from './share';
import { makeMixtape } from '../test/fixtures';

describe('share links', () => {
  it('round-trips a mixtape with notes merged into tracks', () => {
    const mixtape = makeMixtape();
    const decoded = decodeShare(encodeShare(mixtape));
    expect(decoded).toEqual(toShared(mixtape));
    expect(decoded?.tracks[0]?.note).toBe('You sang this every morning.');
    expect(decoded?.tracks[1]?.note).toBe('');
  });

  it('keeps a separate note for each copy of a repeated song', () => {
    const [first, second] = makeMixtape().tracks;
    const shared = toShared(
      makeMixtape({ tracks: [first!, second!, first!], notes: { t1: { text: 'opener' }, 't1-2': { text: 'reprise' } } }),
    );
    expect(shared.tracks.map((t) => t.note)).toEqual(['opener', '', 'reprise']);
  });

  it('leaves voice memos out and counts them', () => {
    const mixtape = makeMixtape({
      notes: { t1: { text: 'x', voiceMemo: 'data:audio/webm;base64,AAAA' }, t2: { text: '' } },
    });
    const shared = toShared(mixtape);
    expect(shared.omittedVoiceMemos).toBe(1);
    expect(JSON.stringify(shared)).not.toContain('data:audio');
  });

  it('builds a URL with the payload in the fragment', () => {
    const url = buildShareUrl(makeMixtape(), 'https://mixtape.example');
    expect(url).toMatch(/^https:\/\/mixtape\.example\/shared#.+/);
    expect(buildShareUrl(makeMixtape())).toContain(`${window.location.origin}/shared#`);
  });

  it.each([
    ['empty', ''],
    ['garbage', '!!!not-lz!!!'],
    ['non-json', compressToEncodedURIComponent('nope')],
    ['wrong shape', compressToEncodedURIComponent(JSON.stringify({ v: 1, title: 'x' }))],
    ['null', compressToEncodedURIComponent('null')],
    ['bad track', compressToEncodedURIComponent(JSON.stringify({ ...toShared(makeMixtape()), tracks: [{ id: 1 }] }))],
    ['null track', compressToEncodedURIComponent(JSON.stringify({ ...toShared(makeMixtape()), tracks: [null] }))],
    ['wrong version', compressToEncodedURIComponent(JSON.stringify({ ...toShared(makeMixtape()), v: 2 }))],
  ])('rejects %s input', (_name, input) => {
    expect(decodeShare(input)).toBeUndefined();
  });
});
