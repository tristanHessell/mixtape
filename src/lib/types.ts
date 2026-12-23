/** A track as the app needs it, independent of Spotify's response shape. */
export interface Track {
  id: string;
  name: string;
  artists: string[];
  album: string;
  durationMs: number;
  spotifyUrl: string;
  imageUrl?: string;
}

export interface TrackNote {
  /** Why this song is on the mixtape. */
  text: string;
  /** Optional voice memo as a data: URL (audio/webm or similar). */
  voiceMemo?: string;
}

export interface Mixtape {
  id: string;
  title: string;
  description: string;
  /** Who it's for, e.g. "Sam". */
  recipient: string;
  /** Who made it. */
  sender: string;
  playlist: { id: string; name: string; spotifyUrl: string; imageUrl?: string };
  tracks: Track[];
  notes: Record<string, TrackNote>;
  /** Set while it's shared. `stale` means it has changed since friends' copy was saved. */
  share?: { id: string; stale: boolean };
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  spotifyUrl: string;
  imageUrl?: string;
}
