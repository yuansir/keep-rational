import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePlayerState } from '../contexts/PlayerContext';
import { albums, featured, getAlbumByName, getOtherVersions, getTrackById } from '../data/catalogue';
import { Icon } from '../components/Icon';
import { Cover as Artwork, Collection } from './Collection';
import { rackLayout } from './layout';
import { LyricsPanel } from '../components/LyricsPanel';
import { TrackList } from '../components/TrackList';
import type { Route } from '../App';
import { Progress, Volume } from '../components/Player';
import { knownTrackDuration } from '../utils/lyrics';
import { formatTime } from '../utils/media';
import type { Album, Track } from '../types';
import type { DeckAPI, Key, Panel } from './scene';
import type { Phase } from './motion';
import './deck.css';

type Page =
  'library' | 'favorites' | 'lyrics' | 'queue' | 'shelf' | 'tracks' | 'versions' | 'controls' | 'progress';
const stages: Partial<Record<Phase, string>> = {
  insert: '装片',
  remove: '收片',
  return: '唱臂归位',
  lift: '移针',
  spin: '唱盘起转',
  lower: '落针',
};
const commands = [
  ['Prev', 'previous', '上一首'],
  ['Play', 'play', '播放'],
  ['Pause', 'pause', '暂停'],
  ['Stop', null, '停止'],
  ['Next', 'next', '下一首'],
] as const;

export function Deck({ route, exit }: { route: Route; exit: () => void }) {
  const {
    playerState: p,
    queueState: q,
    getAudioTime,
    playTrack,
    play,
    pause,
    stop,
    seek,
    setVolume,
    toggleMute,
    setCueHandler,
    swapRecording,
    cycleRepeatMode,
    toggleShuffle,
    toggleFavorite,
    favorites,
  } = usePlayerState();
  const track = p.currentTrack ?? featured.tracks[0];
  const album = getAlbumByName(track.albumName)!;
  const active = !!(p.isPlaying || p.isLoading) && !p.error;
  const [section, setSection] = useState<Page | null>(null);
  const [chosen, choose] = useState<Album>(album);
  const [compare, setCompare] = useState(track);
  const [preview, setPreview] = useState<{ original: Track; time: number; playing: Track } | null>(null);
  const [phase, setPhase] = useState<Phase>('empty');
  const [sfx, setSfx] = useState(() => {
    try {
      return localStorage.getItem('kr-sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [hint, setHint] = useState('');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const deck = useRef<DeckAPI | null>(null);
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [hasRack, setHasRack] = useState(false);
  const [picked, setPicked] = useState(false);
  const [page, setPage] = useState(0);
  const [over, setOver] = useState<string | null>(null);
  const [layout, setLayout] = useState(() => rackLayout(innerWidth, innerHeight));
  const pages = Math.ceil(albums.length / layout.count);
  const atRack =
    hasRack &&
    !failed &&
    (section === 'shelf' || (picked && (section === 'tracks' || section === 'versions')));
  const first = page * layout.count;
  const [pull, setPull] = useState(0);
  const touchStart = useRef<{ x: number; y: number; id: number } | null>(null);
  const suppressClick = useRef(false);
  function releaseCover(e: React.PointerEvent<HTMLButtonElement>, a: Album) {
    const start = touchStart.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    touchStart.current = null;
    setPull(0);
    if (e.type !== 'pointerup') return;
    suppressClick.current = Math.hypot(dx, dy) > 12;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) turn(dx < 0 ? 1 : -1);
    else if (dy > Math.min(innerHeight * 0.105, 92)) select(a.tracks[0], a, true);
  }
  function toggleRoom() {
    setQuiet(!quiet);
    if (quiet && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (!quiet && document.fullscreenEnabled) void root.current?.requestFullscreen().catch(() => {});
  }
  useEffect(() => {
    const resized = () => {
      if (!document.fullscreenElement) setQuiet(false);
    };
    document.addEventListener('fullscreenchange', resized);
    return () => document.removeEventListener('fullscreenchange', resized);
  }, []);
  function turn(dir: number) {
    setOver(null);
    setPage((p) => (p + dir + pages) % pages);
  }
  function close() {
    setPicked(false);
    setSection(null);
    setHint('');
    setPull(0);
    setOver(null);
    if (location.hash && location.hash !== '#/') history.replaceState(null, '', '#/');
  }
  useEffect(() => {
    function updateLayout() {
      const el = root.current!;
      const next = rackLayout(el.clientWidth, el.clientHeight);
      setLayout(next);
      setPage((p) => Math.min(p, Math.ceil(albums.length / next.count) - 1));
    }
    const observer = new ResizeObserver(updateLayout);
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const t = route.kind === 'track' ? getTrackById(route.trackId) : undefined;
    const a = t
      ? getAlbumByName(t.albumName)
      : route.kind === 'album'
        ? getAlbumByName(route.name)
        : undefined;
    setPicked(false);
    if (a) {
      choose(a);
      setSection('tracks');
    } else if (route.kind === 'library') setSection('shelf');
    else if (route.kind === 'search' || route.kind === 'favorites')
      setSection(route.kind === 'search' ? 'library' : 'favorites');
    else setSection(null);
  }, [route]);
  const latest = useRef<Panel>(null);
  const previewing = preview?.playing.id === track.id ? preview : null;

  function show(page: Page) {
    setPicked(false);
    setOver(null);
    setHint('');
    choose(album);
    setCompare(previewing?.original ?? track);
    setSection(page);
  }
  function openTracks(a: Album) {
    choose(a);
    setPicked(section === 'shelf');
    setOver(null);
    setSection('tracks');
  }
  function select(t: Track, group: Album, whole = false) {
    setPreview(null);
    close();
    if (
      !whole &&
      t.id === p.currentTrack?.id &&
      !p.error &&
      group.tracks.length === q.originalTracks.length &&
      q.originalTracks.every((item, i) => item.id === group.tracks[i].id)
    ) {
      if (!active) play();
      return;
    }
    playTrack(t, group.tracks, { restart: true });
  }
  function compareVersion(t: Track) {
    if (!p.currentTrack || (compare.id !== track.id && !previewing)) {
      select(t, getAlbumByName(t.albumName)!);
      return;
    }
    if (t.id === track.id) {
      close();
      return;
    }
    const original = previewing?.original ?? track;
    const time = previewing?.time ?? getAudioTime();
    if (t.id === original.id) {
      swapRecording(original, time);
      setPreview(null);
    } else {
      swapRecording(t);
      setPreview({ original, time, playing: t });
    }
    close();
  }
  function press(key: Key) {
    if (key === 'Jacket') {
      show('tracks');
      return;
    }
    if (key === 'Shelf' || key === 'Record') {
      show('shelf');
      return;
    }
    if (key === 'Volume') {
      toggleMute();
      return;
    }
    if (key === 'Lyrics') {
      show('lyrics');
      return;
    }
    if (key === 'Seek' || key === 'Lift') {
      show('progress');
      return;
    }
    if (key === 'Pause') {
      if (active) pause();
      return;
    }
    if (key === 'Stop') {
      stop();
      deck.current?.stop();
      return;
    }
    if (key === 'Play') {
      if (!p.currentTrack) playTrack(track, album.tracks, { restart: true });
      else if (!active) play();
      return;
    }
    const list = p.currentTrack ? q.tracks : album.tracks;
    const index = p.currentTrack ? q.currentIndex : 0;
    const offset = key === 'Prev' ? -1 : 1;
    const next = list[(index + offset + list.length) % list.length];
    if (next) {
      setPreview(null);
      playTrack(next, p.currentTrack ? undefined : list, { restart: true });
    }
  }
  const state: Panel = {
    view: {
      rack: atRack,
      page,
      quiet,
      pull,
      focus: atRack && section !== 'shelf' ? chosen.name : null,
      hover: over,
      panel: !!section && !atRack,
    },
    track,
    loaded: !!p.currentTrack,
    active,
    time: getAudioTime,
    duration: p.duration,
    level: p.volume,
    muted: p.isMuted,
    failed: !!p.error,
    waiting: p.isLoading,
    sfx,
    press,
    preview: !!previewing,
    volume: setVolume,
    jump: (t, fraction) => {
      if (t.id === track.id && p.duration) {
        seek(Math.min(p.duration - 0.15, fraction * p.duration));
        play();
      } else {
        setPreview(null);
        playTrack(t, album.tracks, { restart: true, fraction });
      }
    },
  };
  useLayoutEffect(() => {
    latest.current = state;
    deck.current?.refresh();
  });
  useEffect(() => {
    const target = canvas.current!;
    let dead = false;
    const fallback = () => {
      if (dead) return;
      deck.current?.dispose();
      deck.current = null;
      setCueHandler(null);
      setFailed(true);
    };
    void import('./scene')
      .then(async (module) => {
        if (dead) return;
        const api = await module.mountDeck(target, () => latest.current!, setPhase, setHint, fallback);
        if (dead) {
          api.dispose();
          return;
        }
        deck.current = api;
        setCueHandler(api.cue);
        setHasRack(api.hasRack);
        setReady(true);
      })
      .catch(fallback);
    return () => {
      dead = true;
      setCueHandler(null);
      deck.current?.dispose();
      deck.current = null;
    };
  }, [setCueHandler]);
  useEffect(() => {
    const el = dialog.current!;
    el.close();
    if (!section) return;
    if (atRack || innerWidth < 850) el.showModal();
    else el.show();
    el.scrollTo(0, 0);
    if (section === 'library') el.querySelector('input')?.focus({ preventScroll: true });
    if (section === 'tracks' && route.kind === 'track') {
      el.querySelector<HTMLElement>('[data-track="' + CSS.escape(route.trackId) + '"]')?.focus();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [section, atRack, route]);
  useEffect(() => {
    if (section || !ready) return;
    function keydown(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || document.querySelector('dialog[open]')) return;
      if ((e.target as HTMLElement)?.closest('input,button,textarea,a,[contenteditable]')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        latest.current!.press(latest.current!.active ? 'Pause' : 'Play');
      }
      if (e.key === 'Escape') setQuiet(false);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [section, ready]);
  useEffect(() => {
    const host = root.current!;
    if (!active || section || quiet) return;
    let timer: number;
    function wake() {
      delete host.dataset.dim;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        host.dataset.dim = 'true';
      }, 5200);
    }
    wake();
    host.addEventListener('pointermove', wake);
    host.addEventListener('pointerdown', wake);
    host.addEventListener('focusin', wake);
    return () => {
      window.clearTimeout(timer);
      delete host.dataset.dim;
      host.removeEventListener('pointermove', wake);
      host.removeEventListener('pointerdown', wake);
      host.removeEventListener('focusin', wake);
    };
  }, [active, section, quiet]);
  const options = [compare, ...getOtherVersions(compare)];
  const message =
    p.error ||
    hint ||
    stages[phase] ||
    (p.isLoading ? '正在缓冲' : phase === 'empty' ? '拖动唱片套装片，或按金色播放键' : '');
  const smallControls = (
    <div className="deck-transport">
      {commands.map(([key, icon, label]) => (
        <button
          type="button"
          key={key}
          aria-label={'唱机' + label}
          onClick={() => press(key)}
          title={label}
          data-lit={(key === 'Play' && active) || (key === 'Pause' && phase === 'pause')}
        >
          {icon ? <Icon name={icon} /> : '停止'}
        </button>
      ))}
    </div>
  );
  return (
    <section
      className="deck"
      ref={root}
      data-quiet={quiet}
      data-fallback={failed}
      data-gallery={atRack}
      data-section={section}
      aria-label="黑胶唱机"
    >
      <div className="deck-scene">
        {!failed && active && !atRack && (
          <div className="room-window" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: 60 + ((i * 17.183) % 40) + '%',
                  animationDuration: 4.2 + ((i * 3.21) % 8) + 's',
                  animationDelay: -i * 2.34 + 's',
                }}
              />
            ))}
          </div>
        )}
        <canvas
          ref={canvas}
          className="deck-viewport"
          aria-label="唱机。拖动唱片套装片，拖动唱臂选曲或移出盘面停机，拖动旋钮调节音量。"
        />
        {!ready && !failed && (
          <div className="deck-loading" role="status">
            正在准备唱机…
          </div>
        )}
        {failed && (
          <div className="deck-fallback">
            <Artwork album={album} />
            <p>当前设备无法显示实时唱机，仍可正常听歌。</p>
          </div>
        )}
      </div>
      <nav className="deck-nav" aria-label="唱机功能">
        {!quiet && (
          <>
            <button onClick={() => show('shelf')}>
              <Icon name="disc" />
              唱片架
            </button>
            <button onClick={() => show('tracks')}>曲目</button>
            <button onClick={() => show('lyrics')}>歌词</button>
            <button onClick={() => show('queue')}>
              <Icon name="queue" />
              队列
            </button>
            <button aria-label="唱机设置和播放控制" onClick={() => show('controls')}>
              <Icon name="more" />
            </button>
          </>
        )}
        <button
          onClick={toggleRoom}
          title={quiet ? '显示操作' : '沉浸模式'}
          aria-label={quiet ? '显示操作' : '沉浸模式'}
        >
          <Icon name={quiet ? 'close' : 'expand'} />
        </button>
      </nav>
      <div className="deck-mobile">
        <div className="deck-title">
          <div>
            <h2>{track.name}</h2>
            <small>李志 · {album.name}</small>
          </div>
          {getOtherVersions(track).length > 0 && (
            <button onClick={() => show('versions')}>
              <Icon name="versions" />
              其他版本
            </button>
          )}
          <button
            className="icon-button"
            aria-label={'收藏唱片歌曲 ' + track.name}
            aria-pressed={favorites.has(track.id)}
            onClick={() => toggleFavorite(track.id)}
          >
            <Icon name="heart" />
          </button>
        </div>
        <Progress estimate={knownTrackDuration(track.id)} />
        {smallControls}
      </div>
      <div className="deck-guide">
        {previewing ? (
          <div className="deck-compare">
            <button onClick={() => compareVersion(previewing.original)}>
              回到原版 · {formatTime(previewing.time)}
            </button>
            <button onClick={() => setPreview(null)}>就听这版</button>
          </div>
        ) : (
          <>
            {message && (!quiet || p.error) && <span role="status">{message}</span>}
            {!quiet && (
              <button className="deck-to-site" onClick={() => show('library')}>
                <Icon name="search" />
                音乐库
              </button>
            )}
          </>
        )}
      </div>
      <dialog
        ref={dialog}
        className="deck-sheet"
        aria-labelledby="deck-heading"
        data-at-rack={atRack}
        data-section={section}
        onCancel={close}
        onKeyDown={(e) => {
          if (section === 'shelf' && e.key === 'ArrowRight') turn(1);
          if (section === 'shelf' && e.key === 'ArrowLeft') turn(-1);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        {atRack && section === 'shelf' ? (
          <>
            <div className="rack-header">
              <h2 id="deck-heading">
                唱片架 <small>李志 · {albums.length} 张</small>
              </h2>
              <span className="rack-instruction">轻点选曲 · 下拉播放整张</span>
              <button onClick={() => show('library')} aria-label="搜索音乐库">
                <Icon name="search" />
              </button>
              <button onClick={close} aria-label="回到唱机">
                <Icon name="close" />
              </button>
            </div>
            <div
              className="rack-grid"
              key={page}
              style={{
                width: layout.cell * layout.cols,
                height: layout.tall * layout.rows,
                gridTemplateColumns: 'repeat(' + layout.cols + ',1fr)',
                gridAutoRows: layout.tall,
              }}
            >
              {albums.slice(first, first + layout.count).map((a) => (
                <button
                  key={a.name}
                  aria-label={a.name}
                  onPointerEnter={() => setOver(a.name)}
                  onFocus={() => setOver(a.name)}
                  onBlur={() => setOver(null)}
                  onPointerLeave={() => setOver(null)}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || touchStart.current) return;
                    suppressClick.current = false;
                    touchStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setOver(a.name);
                  }}
                  onPointerMove={(e) => {
                    if (touchStart.current?.id !== e.pointerId) return;
                    const dy = e.clientY - touchStart.current.y;
                    setPull(Math.min(0.88, Math.max(0, (dy - 6) / Math.min(100, innerHeight * 0.115))));
                  }}
                  onPointerUp={(e) => releaseCover(e, a)}
                  onPointerCancel={(e) => releaseCover(e, a)}
                  onLostPointerCapture={(e) => releaseCover(e, a)}
                  onClick={(e) => {
                    if (!e.detail || !suppressClick.current) openTracks(a);
                  }}
                  aria-pressed={album.name === a.name && !!p.currentTrack}
                >
                  <span style={{ fontSize: Math.max(10, Math.min(17, layout.cell * 0.055)) }}>{a.name}</span>
                </button>
              ))}
            </div>
            <div className="rack-footer">
              <button aria-label="上一架" onClick={() => turn(-1)}>
                <Icon name="back" />
              </button>
              <span aria-live="polite">
                {pull > 0 ? (pull >= 0.85 ? '松手播放' : '向下拖动') : page + 1 + '　/　' + pages}
              </span>
              <button aria-label="下一架" onClick={() => turn(1)}>
                <Icon name="arrow" />
              </button>
              <button onClick={close}>回到唱机</button>
            </div>
          </>
        ) : (
          <div className="deck-page">
            <header>
              {(section === 'tracks' || section === 'versions') && (
                <button
                  className="icon-button"
                  aria-label="返回唱片架"
                  onClick={() => setSection(section === 'versions' ? 'tracks' : 'shelf')}
                >
                  <Icon name="back" />
                </button>
              )}
              <h2 id="deck-heading">
                {section === 'tracks'
                  ? chosen.name
                  : section === 'versions'
                    ? compare.name
                    : section === 'shelf'
                      ? '唱片架'
                      : section === 'progress'
                        ? '播放进度'
                        : section === 'queue'
                          ? '播放队列'
                          : section === 'lyrics'
                            ? track.name
                            : section === 'library' || section === 'favorites'
                              ? '音乐库'
                              : '唱机控制'}
              </h2>
              <button className="icon-button" aria-label="关闭面板" onClick={close}>
                <Icon name="close" />
              </button>
            </header>
            {(section === 'library' || section === 'favorites') && (
              <Collection
                key={route.kind === 'search' ? route.query : section}
                initial={route.kind === 'search' ? route.query : ''}
                favoritesOnly={section === 'favorites'}
                close={close}
                choose={openTracks}
                shelf={() => show('shelf')}
              />
            )}
            {section === 'lyrics' && (
              <>
                <div className="room-lyrics">
                  <LyricsPanel key={track.id} track={track} />
                </div>
                <Progress estimate={knownTrackDuration(track.id)} />
                {smallControls}
              </>
            )}
            {section === 'queue' && (
              <>
                <p>
                  {q.tracks.length} 首 · {q.isShuffled ? '随机播放' : '按顺序播放'}
                </p>
                {q.tracks.length ? (
                  <TrackList tracks={q.tracks} showAlbum onChoose={close} />
                ) : (
                  <button className="secondary-button" onClick={() => show('shelf')}>
                    去唱片架选一张
                  </button>
                )}
              </>
            )}
            {section === 'shelf' && (
              <div className="deck-grid">
                {albums.map((a) => (
                  <button key={a.name} onClick={() => openTracks(a)} aria-pressed={album.name === a.name}>
                    <Artwork album={a} />
                    <strong>{a.name}</strong>
                    <small>
                      {a.year} · {a.tracks.length} 首
                    </small>
                  </button>
                ))}
              </div>
            )}
            {section === 'tracks' && (
              <>
                <div className="deck-info">
                  {!atRack && <Artwork album={chosen} />}
                  <div>
                    <p>
                      {chosen.year} · {chosen.tracks.length} 首
                    </p>
                    <button className="primary-button" onClick={() => select(chosen.tracks[0], chosen, true)}>
                      <Icon name="play" />
                      播放整张
                    </button>
                  </div>
                  <button className="text-link" onClick={() => show('shelf')}>
                    换唱片 <Icon name="arrow" />
                  </button>
                </div>
                {chosen.venue && <p>{chosen.venue}</p>}
                {chosen.linerNote && (
                  <details>
                    <summary>唱片内页</summary>
                    <p>{chosen.linerNote}</p>
                  </details>
                )}
                {chosen.tracks.map((t, i) => {
                  const versions = getOtherVersions(t);
                  return (
                    <div className="deck-row" key={t.id}>
                      <button
                        data-track={t.id}
                        onClick={() => select(t, chosen)}
                        aria-pressed={p.currentTrack?.id === t.id}
                      >
                        <small>{String(i + 1).padStart(2, '0')}</small>
                        {t.name}
                      </button>
                      {versions.length > 0 && (
                        <button
                          className="deck-alt"
                          onClick={() => {
                            setCompare(t);
                            setSection('versions');
                          }}
                        >
                          <Icon name="versions" />
                          {versions.length + 1} 版
                        </button>
                      )}
                      <small>{formatTime(knownTrackDuration(t.id))}</small>
                      <button
                        className="icon-button"
                        aria-label={'收藏 ' + t.name}
                        aria-pressed={favorites.has(t.id)}
                        onClick={() => toggleFavorite(t.id)}
                      >
                        <Icon name="heart" />
                      </button>
                    </div>
                  );
                })}
              </>
            )}
            {section === 'versions' && (
              <>
                <p>{options.length} 个录音版本</p>
                <div className="deck-grid deck-options">
                  {options.map((t) => {
                    const a = getAlbumByName(t.albumName)!;
                    return (
                      <button
                        key={t.id}
                        onClick={() => compareVersion(t)}
                        aria-pressed={t.id === p.currentTrack?.id}
                      >
                        <Artwork album={a} />
                        <strong>{a.name}</strong>
                        <small>
                          {a.year} · {formatTime(knownTrackDuration(t.id))}
                        </small>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {(section === 'controls' || section === 'progress') && (
              <div className="deck-settings">
                <div className="deck-info">
                  <Artwork album={album} />
                  <div>
                    <h3>{track.name}</h3>
                    <p>{album.name}</p>
                  </div>
                  {getOtherVersions(track).length > 0 && (
                    <button className="text-link" onClick={() => show('versions')}>
                      其他版本 <Icon name="arrow" />
                    </button>
                  )}
                </div>
                <Progress estimate={knownTrackDuration(track.id)} />
                {smallControls}
                <div className="deck-row">
                  <Volume />
                  <button
                    className="icon-button"
                    aria-label="收藏本曲"
                    aria-pressed={favorites.has(track.id)}
                    onClick={() => toggleFavorite(track.id)}
                  >
                    <Icon name="heart" />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="随机播放"
                    aria-pressed={q.isShuffled}
                    onClick={toggleShuffle}
                  >
                    <Icon name="shuffle" />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="循环播放"
                    aria-pressed={q.repeatMode !== 'none'}
                    onClick={cycleRepeatMode}
                  >
                    <Icon name={q.repeatMode === 'one' ? 'repeatOne' : 'repeat'} />
                  </button>
                </div>
                <div className="deck-row">
                  <button
                    onClick={() => {
                      setSfx(!sfx);
                      try {
                        localStorage.setItem('kr-sound', sfx ? 'off' : 'on');
                      } catch {
                        /* Session only */
                      }
                    }}
                  >
                    机械音效　{sfx ? '开' : '关'}
                  </button>
                  <button
                    onClick={() => {
                      setSection(null);
                      stop();
                      deck.current?.stop(true);
                    }}
                  >
                    收回唱片
                  </button>
                </div>
                <div className="deck-row">
                  <button onClick={exit}>切换到列表模式</button>
                </div>
                <p>
                  按空格播放或暂停。左右拖动唱头选曲，向下拉住再左右移动可以微调秒数。移出盘面松手归架停机。拖动旋钮调节音量。点机身屏幕的歌名看歌词，点时间调整进度。
                </p>
              </div>
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}
