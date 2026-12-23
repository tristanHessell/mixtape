import { trackKeys } from './trackKeys';

describe('trackKeys', () => {
  it('keeps the track id for the first copy and numbers the rest', () => {
    expect(trackKeys([{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'a' }])).toEqual(['a', 'b', 'a-2', 'a-3']);
  });
});
