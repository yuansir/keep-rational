import { getAlbumByName } from '../data/catalogue';
import { knownTrackDuration } from '../utils/lyrics';
import type { Track } from '../types';

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const move = (a: number, b: number, step: number) => a + clamp(b - a, -step, step);
export const rest = -0.09;
const speed = (2 * Math.PI) / 1.8;
const length = 211;
const bearing = Math.hypot(176, 102);
const bearingAngle = Math.atan2(176, 102);
export const sweep = (radius: number) =>
  bearingAngle - Math.acos((bearing ** 2 + length ** 2 - radius ** 2) / (2 * bearing * length));

// A single virtual side per album. An unmodulated separator marks each
// song. Reserve a small band for short interludes, distributing the remaining
// 85 mm in proportion to each recording's duration.
export const outerRadius = 146,
  innerRadius = 61;
const span = outerRadius - innerRadius;
const gap = 0.68 / span;
export const radiusFor = (point: number) => outerRadius - span * clamp(point);
type Band = { track: Track; index: number; start: number; end: number };
const layouts = new Map<string, Band[]>();
export function grooves(album: string) {
  const cached = layouts.get(album);
  if (cached) return cached;
  const tracks = getAlbumByName(album)!.tracks;
  const durations = tracks.map((t) => knownTrackDuration(t.id) || 180);
  const total = durations.reduce((a, b) => a + b, 0);
  const minimum = Math.min(1.1 / span, 0.48 / tracks.length);
  const free = 1 - (minimum + gap) * tracks.length;
  let cursor = gap * 0.5;
  const layout = tracks.map((track, index) => {
    const start = cursor;
    const end = start + minimum + (durations[index] / total) * free;
    cursor = end + gap;
    return { track, index, start, end };
  });
  layouts.set(album, layout);
  return layout;
}

export function positionFor(track: Track, progress: number) {
  const band = grooves(track.albumName).find((b) => b.track.id === track.id)!;
  return mix(band.start, band.end, clamp(progress));
}
export function trackAt(album: string, point: number) {
  const bands = grooves(album);
  const band = bands.find((b) => point <= b.end + 1e-8) ?? bands[bands.length - 1];
  return { ...band, progress: clamp((point - band.start) / (band.end - band.start)) };
}

// Keep the pickup on its pivot arc even if the pointer is far off that arc.
// The screen-space grip offset is accounted for before calling this function.
export function pickup(angle: number) {
  const radius = Math.sqrt(
    bearing ** 2 + length ** 2 - 2 * bearing * length * Math.cos(bearingAngle - angle),
  );
  return { point: clamp((outerRadius - radius) / span), offDisc: radius > 150 };
}

export type Phase =
  'empty' | 'remove' | 'insert' | 'lift' | 'spin' | 'lower' | 'play' | 'pause' | 'return' | 'stop';
export class Mechanism {
  album: string;
  path: number;
  requested: string;
  angle = 0;
  rpm = 0;
  arm = rest;
  lift = 0;
  phase: Phase = 'empty';
  parked = true;
  unload = false;
  manual: number | null = null;
  scrub: number | null = null;
  drop: number | null = null;
  dragAngle: number | null = null;
  private hold = 0;
  private raised = false;
  private pausedFor = 0;
  private busy = false;
  private continuous = false;
  private release?: () => void;

  constructor(album: string, loaded: boolean) {
    this.album = this.requested = album;
    this.path = loaded ? 1 : 0;
  }
  // The caller may swap the target mid-cycle. The disc never teleports between
  // the sleeve and spindle, even when the last action interrupts an earlier cue.
  cue(track: Track) {
    this.finish();
    // Consecutive grooves on the same side need no lift at the separator.
    const start = sweep(radiusFor(positionFor(track, 0)));
    this.continuous =
      this.phase === 'play' &&
      this.album === track.albumName &&
      this.lift === 0 &&
      start >= this.arm &&
      start - this.arm < 0.007;
    this.requested = track.albumName;
    this.unload = false;
    this.parked = false;
    this.raised = !this.continuous;
    this.busy = true;
    return new Promise<void>((resolve) => {
      this.release = resolve;
    });
  }
  finish() {
    this.release?.();
    this.release = undefined;
    this.busy = false;
    this.continuous = false;
  }
  stop(eject = false) {
    this.finish();
    this.unload = eject || (this.path > 0 && this.path < 1);
    this.parked = true;
    this.manual = this.scrub = this.dragAngle = this.drop = null;
  }
  step(dt: number, track: Track, progress: number, active: boolean, ready: boolean) {
    const switching = this.album !== this.requested;
    if (!active && this.busy) this.finish();
    if (active && !this.busy && !switching) this.parked = false;
    if (this.manual !== null) {
      this.path = this.manual;
      this.phase = 'insert';
      return;
    }
    const remove = switching || this.unload;
    const placing = !remove && !this.parked && this.path < 1;
    const returning = remove || this.parked || placing;
    if (ready) this.drop = null;
    const target = this.scrub ?? this.drop ?? positionFor(track, progress);
    const held = this.dragAngle !== null;
    const resting = returning && !held;
    const goal = this.dragAngle ?? (resting ? rest : sweep(radiusFor(target)));
    const turning = Math.abs(goal - this.arm) > 0.002;
    this.pausedFor = active ? 0 : this.pausedFor + dt;
    const running = !returning && (active || this.pausedFor < 9);
    this.rpm = move(this.rpm, running ? 1 : 0, dt / (running ? 0.67 : 0.98));
    this.angle = (this.angle + speed * this.rpm * dt) % (2 * Math.PI);
    if (this.continuous && active && !held && !returning) {
      this.arm = move(this.arm, goal, dt * 0.038);
      this.phase = ready && Math.abs(this.arm - goal) < 0.00006 ? 'play' : 'spin';
      if (this.phase === 'play') this.finish();
      return;
    }
    if (resting && !turning) {
      // The lower face of the tube meets the rubber saddle at zero pitch.
      this.arm = rest;
      this.hold = 0;
      this.lift = move(this.lift, 0, dt / 0.22);
    } else if (held || turning || this.raised || !active || !ready || this.rpm < 0.98) {
      // Lift clear of the fork first. Direct manipulation has a short lift
      // and no horizontal damping once the arm clears the post.
      this.lift = move(this.lift, 1, dt / (held ? 0.072 : 0.17));
      if (this.lift === 1) {
        this.raised = false;
        this.arm = held ? goal : move(this.arm, goal, dt * 1.49);
      }
      this.hold = 0;
    } else {
      this.arm = goal;
      this.hold += dt;
      if (this.hold > 0.028) this.lift = move(this.lift, 0, dt / 0.245);
    }
    const seated = this.arm === rest && this.lift === 0 && this.rpm === 0;
    if (remove) {
      this.phase = 'return';
      if (seated) {
        this.phase = 'remove';
        this.path = move(this.path, 0, dt / 2.2);
        if (this.path === 0) {
          this.album = this.requested;
          this.unload = false;
          this.angle = 0;
        }
      }
    } else if (placing) {
      this.phase = 'insert';
      this.path = move(this.path, 1, dt / 2.85);
    } else if (this.parked) {
      this.phase = this.path === 0 ? 'empty' : seated ? 'stop' : 'return';
    } else if (!active) this.phase = 'pause';
    else if (this.lift === 0) {
      this.phase = 'play';
      this.finish();
    } else this.phase = turning ? 'lift' : this.rpm < 0.98 ? 'spin' : 'lower';
  }
}
