import { useState } from 'react';
import { Icon } from '../components/Icon';
import { TrackList } from '../components/TrackList';
import { usePlayerState } from '../contexts/PlayerContext';
import { albums, allTracks, CURATED_PLAYLISTS, getTrackById } from '../data/catalogue';
import type { Album, Track } from '../types';
import { localArt } from './layout';

export function Cover({ album }: { album: Album }) {
  return (
    <span className="artwork">
      <img src={localArt(album)} alt={album.name + '专辑封面'} />
    </span>
  );
}
export function Collection({
  initial,
  favoritesOnly,
  choose,
  close,
  shelf,
}: {
  initial: string;
  favoritesOnly: boolean;
  choose: (a: Album) => void;
  close: () => void;
  shelf: () => void;
}) {
  const { favorites, playTrack } = usePlayerState();
  const [query, setQuery] = useState(initial);
  const [saved, setSaved] = useState(favoritesOnly);
  const [list, setList] = useState<number | null>(null);
  const term = query.trim().toLowerCase();
  const matches = (s?: string) => !!s?.toLowerCase().includes(term);
  const found =
    term && !saved
      ? albums.filter((a) => matches(a.name) || matches(a.venue) || matches(String(a.year)))
      : [];
  const tracks = saved
    ? Array.from(favorites)
        .map(getTrackById)
        .filter((t): t is Track => !!t)
        .filter((t) => matches(t.name) || matches(t.albumName))
    : term
      ? allTracks.filter((t) => matches(t.name))
      : list === null
        ? []
        : CURATED_PLAYLISTS[list].tracks;
  const play = (items: Track[]) => {
    playTrack(items[0], items, { restart: true });
    close();
  };
  return (
    <>
      <label className="room-search">
        <Icon name="search" />
        <input
          autoFocus={!saved}
          type="search"
          aria-label="搜索音乐库"
          placeholder="歌名、专辑、年份或演出地点"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setList(null);
          }}
        />
      </label>
      <nav className="room-filters">
        <button
          aria-pressed={!saved}
          onClick={() => {
            setSaved(false);
            setList(null);
          }}
        >
          {term ? '全部' : '精选歌单'}
        </button>
        <button
          aria-pressed={saved}
          onClick={() => {
            setSaved(true);
            setList(null);
          }}
        >
          <Icon name="heart" />
          收藏 · {favorites.size}
        </button>
        <button onClick={shelf}>
          唱片架 <Icon name="arrow" />
        </button>
      </nav>
      {!term &&
        !saved &&
        list === null &&
        CURATED_PLAYLISTS.map((entry, index) => (
          <button className="room-selection" key={entry.id} onClick={() => setList(index)}>
            <Cover album={albums.find((a) => a.cover === entry.cover) ?? albums[0]} />
            <span>
              {entry.title}
              <small>{entry.subtitle}</small>
            </span>
            <Icon name="arrow" />
          </button>
        ))}
      {list !== null && (
        <>
          <h3>{CURATED_PLAYLISTS[list].title}</h3>
          <p>{CURATED_PLAYLISTS[list].description}</p>
        </>
      )}
      {found.map((a) => (
        <button className="room-selection" key={a.name} onClick={() => choose(a)}>
          <Cover album={a} />
          <span>
            {a.name}
            <small>
              {a.year} · {a.tracks.length} 首
            </small>
          </span>
          <Icon name="arrow" />
        </button>
      ))}
      {tracks.length > 0 && (
        <>
          <nav className="room-filters">
            <button onClick={() => play(tracks)}>
              <Icon name="play" />
              播放全部 · {tracks.length}
            </button>
            {saved && (
              <button onClick={() => play([...tracks].sort(() => Math.random() - 0.5))}>
                <Icon name="shuffle" />
                随机播放
              </button>
            )}
          </nav>
          <TrackList tracks={tracks} showAlbum showVersions onPlay={close} />
        </>
      )}
      {!found.length && !tracks.length && (saved || term) && (
        <p role="status">
          {saved && !term
            ? '还没有收藏。点曲目旁的心形，就能留住那个版本。'
            : '没有找到匹配结果，试试其他歌名或年份。'}
        </p>
      )}
    </>
  );
}
