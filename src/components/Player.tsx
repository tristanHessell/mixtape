import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useServices } from '../lib/services';
import type { EmbedController, PlaybackUpdate } from '../lib/spotify/embed';
import type { Track } from '../lib/types';
import { ConnectSpotify } from '../pages/ConnectSpotify';

const GIVE_UP_MS = 15_000;
const NEEDS_PRESS_MS = 4_000;

const uriOf = (track: Track) => `spotify:track:${track.id}`;

export interface Playback {
  /** The current song's place in the track list, or undefined when the player is closed. */
  index: number | undefined;
  playing: boolean;
}

/** Which song is playing, for a page with a track list and a `Player`. */
export function usePlayback() {
  const [playback, setPlayback] = useState<Playback>({ index: undefined, playing: false });
  const controller = useRef<EmbedController | null>(null);

  return {
    playback,
    setPlayback,
    controller,
    /** Plays a song, or pauses and resumes it if it's the current one. */
    toggle(index: number) {
      if (index === playback.index && controller.current) controller.current.togglePlay();
      else setPlayback({ index, playing: false });
    },
    /** Starts from the first song, or carries on if that's the one paused. */
    playAll() {
      if (playback.index !== 0) setPlayback({ index: 0, playing: false });
      else if (!playback.playing) controller.current?.togglePlay();
    },
  };
}

interface Props {
  tracks: Track[];
  state: ReturnType<typeof usePlayback>;
}

/** The player at the bottom of the page. It moves on to the next song by itself. */
export function Player({ tracks, state }: Props) {
  const { playback } = state;
  const track = playback.index === undefined ? undefined : tracks[playback.index];
  if (playback.index === undefined || !track) return null;
  return <OpenPlayer tracks={tracks} state={state} index={playback.index} track={track} />;
}

function OpenPlayer({ tracks, state, index, track }: Props & { index: number; track: Track }) {
  const { t } = useTranslation();
  const { auth, loadPlayer } = useServices();
  const { pathname } = useLocation();
  const { playback, setPlayback, controller } = state;
  const hostRef = useRef<HTMLDivElement>(null);
  const loadedIndex = useRef(index);
  /** True from asking for a song until Spotify says it's ready. */
  const switching = useRef(true);
  const position = useRef(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  /** The browser wouldn't let the song start until the listener presses play in Spotify's player. */
  const [needsPress, setNeedsPress] = useState(false);
  /** Playing full songs, through a player with no controls of its own. */
  const [full, setFull] = useState(false);
  /** Full songs didn't work, so use Spotify's embedded player. */
  const [fullFailed, setFullFailed] = useState(false);

  const goTo = (next: number) => setPlayback({ index: next, playing: false });
  const close = () => setPlayback({ index: undefined, playing: false });

  const onReady = useEffectEvent(() => {
    setStatus('ready');
    switching.current = false;
    // The listener may have picked another song while the player was loading.
    if (loadedIndex.current !== index) {
      loadedIndex.current = index;
      switching.current = true;
      controller.current?.loadUri(uriOf(track));
    }
    controller.current?.play();
  });

  const onUpdate = useEffectEvent((update: PlaybackUpdate) => {
    // Skip the placeholder sent before each song, and leftovers from the song before. After that,
    // don't compare: Spotify may play a different release of the same song in some countries.
    if (!update.playingURI || switching.current) return;
    if (!update.isPaused) setNeedsPress(false);
    position.current = update.position;
    // Spotify has no "ended" event. A finished song stays at its full length, and isn't marked as paused.
    const ended = update.duration > 0 && update.position >= update.duration;
    const playing = !update.isPaused && !ended;
    if (ended && index < tracks.length - 1) goTo(index + 1);
    else setPlayback((p) => (p.index === index && p.playing === playing ? p : { index, playing }));
  });

  const onFullFailed = useEffectEvent(() => {
    loadedIndex.current = index;
    switching.current = true;
    position.current = 0;
    setPlayback({ index, playing: false });
    setNeedsPress(false);
    setFull(false);
    setStatus('loading');
    setFullFailed(true);
  });

  const firstUri = useEffectEvent(() => uriOf(track));

  // Spotify doesn't name its iframe, which screen readers need.
  const nameFrame = useEffectEvent((frame: HTMLIFrameElement | null) => {
    if (frame) frame.title = t('player.frame');
  });

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current!;
    // Spotify swaps this element for its iframe, so keep it out of React's hands.
    const slot = document.createElement('div');
    host.append(slot);
    const timer = setTimeout(() => setStatus((s) => (s === 'loading' ? 'error' : s)), GIVE_UP_MS);
    loadPlayer({ clipsOnly: fullFailed }).then(
      (api) => {
        if (cancelled) return;
        setFull(!!api.full);
        api.createController(slot, { uri: firstUri(), width: '100%', height: 80 }, (created) => {
          if (cancelled) return created.destroy();
          controller.current = created;
          nameFrame(host.querySelector('iframe'));
          created.addListener('ready', () => onReady());
          created.addListener('playback_update', (event) => onUpdate(event.data));
          if (api.full) created.addListener('failed', () => onFullFailed());
        });
      },
      () => !cancelled && setStatus('error'),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.current?.destroy();
      controller.current = null;
      host.replaceChildren();
    };
  }, [loadPlayer, controller, fullFailed]);

  useEffect(() => {
    if (status !== 'ready' || loadedIndex.current === index) return;
    loadedIndex.current = index;
    position.current = 0;
    switching.current = true;
    controller.current?.loadUri(uriOf(track));
    controller.current?.play();
  }, [status, index, track, controller]);

  const waiting = status === 'ready' && !playback.playing;
  useEffect(() => {
    if (!waiting) return;
    // Only for a song that never started; one the listener paused has a position.
    const timer = setTimeout(() => position.current === 0 && setNeedsPress(true), NEEDS_PRESS_MS);
    return () => clearTimeout(timer);
  }, [waiting, index]);

  return (
    <section className="player" aria-label={t('player.label')}>
      <div className="player-bar">
        <p className="player-title" role="status">
          {t('player.nowPlaying', { position: index + 1, count: tracks.length, name: track.name })}
        </p>
        <button
          type="button"
          className="button button-ghost"
          aria-label={t('player.previous')}
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
        >
          <span aria-hidden="true">◀◀</span>
        </button>
        {full && (
          <button
            type="button"
            className="button button-ghost"
            aria-label={t(playback.playing ? 'player.hold' : 'player.resume')}
            disabled={status !== 'ready'}
            onClick={() => controller.current?.togglePlay()}
          >
            <span aria-hidden="true">{playback.playing ? '❚❚' : '▶'}</span>
          </button>
        )}
        <button
          type="button"
          className="button button-ghost"
          aria-label={t('player.next')}
          disabled={index === tracks.length - 1}
          onClick={() => goTo(index + 1)}
        >
          <span aria-hidden="true">▶▶</span>
        </button>
        <button type="button" className="button button-ghost" aria-label={t('player.close')} onClick={close}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <div ref={hostRef} className="player-embed" hidden={full || status === 'error'} />
      {status === 'error' ? (
        <p role="alert" className="notice">
          {t('player.error')}{' '}
          <a href={track.spotifyUrl} target="_blank" rel="noreferrer">
            {t('spotify.listenTo', { name: track.name })}
          </a>
        </p>
      ) : (
        <>
          {full ? (
            <p className="hint">
              {needsPress && <>{t('player.needsPressFull')} </>}
              <a href={track.spotifyUrl} target="_blank" rel="noreferrer">
                {t('spotify.listenTo', { name: track.name })}
              </a>
            </p>
          ) : (
            <p className="hint">
              {t(needsPress ? 'player.needsPress' : fullFailed ? 'player.fullFailed' : 'player.previewHint')}
            </p>
          )}
          {!full && !fullFailed && auth.isConfigured && !auth.canStream() && (
            <div className="player-sign-in">
              <ConnectSpotify label={t('player.fullSongs')} returnTo={pathname} />
              <span className="hint">{t('player.fullSongsHint')}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
