import type { Album } from '../types';

export function localArt(album: Album) {
  return '/deck/covers/' + album.tracks[0].id + '.jpg';
}

export function rackLayout(w: number, h: number) {
  const wide = w > h * 1.2;
  const rows = h < 510 ? 1 : w < 0.7 * h ? 3 : 2;
  const cols = wide ? 4 : w < 620 ? 2 : 3;
  const margin = h < 510 ? 50 : w < 620 ? 68 : 82;
  const unit = Math.max(0.1, Math.min((w - 24) / (362 * cols), (h - margin * 2) / (396 * rows)));
  return { cols, rows, count: cols * rows, unit, cell: unit * 362, tall: unit * 396 };
}

export interface Browsing {
  rack: boolean;
  page: number;
  focus: string | null;
  hover: string | null;
  pull: number;
  quiet: boolean;
  panel: boolean;
}
