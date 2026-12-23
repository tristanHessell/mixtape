import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { handleShares } from '../../server/shares';
import { getSpotifyUserId } from '../../server/spotify';

export default (request: Request) =>
  handleShares(request, {
    store: getStore({ name: 'shares', consistency: 'strong' }),
    getUserId: getSpotifyUserId,
  });

export const config: Config = {
  path: ['/api/shares', '/api/shares/:id', '/api/shares/:id/memos/:hash'],
  rateLimit: { windowLimit: 100, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
