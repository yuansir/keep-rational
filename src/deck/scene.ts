import {
  DoubleSide,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  Scene,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { getAlbumByName } from '../data/catalogue';
import { formatTime, mediaSources } from '../utils/media';
import { knownTrackDuration } from '../utils/lyrics';
import type { Track } from '../types';
import { createFinishes } from './materials';
import {
  clamp,
  ease,
  grooves,
  innerRadius,
  Mechanism,
  mix,
  pickup,
  radiusFor,
  rest,
  sweep,
  trackAt,
  type Phase,
} from './motion';
import { createRack } from './rack';
import { localArt, type Browsing } from './layout';
import { MechanismSound } from './sound';

export type Key =
  | 'Prev'
  | 'Next'
  | 'Pause'
  | 'Play'
  | 'Stop'
  | 'Volume'
  | 'Jacket'
  | 'Lyrics'
  | 'Seek'
  | 'Lift'
  | 'Record'
  | 'Shelf';
export interface Panel {
  view: Browsing;
  track: Track;
  loaded: boolean;
  active: boolean;
  time: () => number;
  duration: number;
  level: number;
  muted: boolean;
  failed: boolean;
  waiting: boolean;
  sfx: boolean;
  preview: boolean;
  press: (key: Key) => void;
  volume: (value: number) => void;
  jump: (track: Track, progress: number) => void;
}
export type DeckAPI = {
  cue: (track: Track) => Promise<void> | undefined;
  stop: (unload?: boolean) => void;
  hasRack: boolean;
  refresh: () => void;
  dispose: () => void;
};
const captions: Record<Key, string> = {
  Prev: '上一首',
  Play: '播放',
  Pause: '暂停',
  Stop: '停止 · 唱臂归位',
  Next: '下一首',
  Volume: '上下拖动调音量 · 点按静音',
  Lift: '左右移针 · 下拉微调 · 移出唱片归架',
  Jacket: '查看曲目',
  Lyrics: '查看歌词',
  Seek: '调整进度',
  Record: '打开唱片架',
  Shelf: '更换唱片',
};
const keys: Key[] = ['Prev', 'Play', 'Pause', 'Stop', 'Next'];
const loader = new TextureLoader();
const artCache = new Map<string, Promise<Texture>>();
async function sleeveArt(name: string) {
  const album = getAlbumByName(name)!;
  const cached = artCache.get(name);
  if (cached) return cached;
  const task = (async () => {
    const urls = [localArt(album), ...mediaSources(album.cover)];
    for (const url of urls) {
      try {
        const t = await loader.loadAsync(url);
        t.flipY = false;
        t.anisotropy = 4;
        return t;
      } catch {
        /* Try the same set of mirrors as the music library. */
      }
    }
    artCache.delete(name);
    throw new Error('Cover unavailable');
  })();
  artCache.set(name, task);
  return task;
}

// A single continuous path is played forward to load, backward to re-sleeve.
// For the first half, LP and sleeve share the same tilt and plane.
function pose(t: number) {
  const pick = ease(t / 0.27);
  const draw = ease((t - 0.26) / 0.31);
  const clear = ease((t - 0.7) / 0.28);
  const align = ease((t - 0.62) / 0.24);
  const lower = ease((t - 0.77) / 0.23);
  const scale = mix(0.57, 1, pick);
  const tilt = mix(1.43, 0.49, pick) - 0.09 * draw;
  const x = mix(-55, 5, pick);
  const y = mix(108, 204, pick) + Math.sin(Math.PI * pick) * 49;
  const z = mix(-218, 20, pick);
  const retreat = ease((t - 0.575) / 0.205);
  return {
    zoom: pick * (1 - ease((t - 0.64) / 0.31)),
    jacket: [
      mix(x - 161 * draw, -55, clear),
      mix(y, 108, clear),
      mix(z, -218, retreat),
      mix(tilt, 1.43, retreat),
      mix(scale, 0.57, retreat),
    ],
    record: [
      mix(x + 154 * draw, -18, align),
      mix(mix(y, 123, align), 97.73, lower),
      mix(z, 6, align),
      mix(tilt, 0, align),
      scale,
    ],
  };
}

export async function mountDeck(
  canvas: HTMLCanvasElement,
  read: () => Panel,
  phase: (s: Phase) => void,
  hint: (s: string) => void,
  lost: () => void,
): Promise<DeckAPI> {
  const [gltf, grain, firstArt, library] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/deck/kr01.glb?v=2'),
    loader.loadAsync('/deck/walnut.jpg'),
    sleeveArt('1701'),
    new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync('/deck/rack.glb')
      .catch(() => null),
  ]);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(22, 1, 10, 2600);
  const model = gltf.scene;
  model.scale.setScalar(1000);
  scene.add(model);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.anisotropy = 4;
  const finish = createFinishes(grain, firstArt);
  const metal = finish.uniforms;
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const mat = part.material as Material;
    part.material = finish.surface(part.parent!.name, mat.name);
    mat.dispose();
  });
  const shadow = new Mesh(new PlaneGeometry(780, 620), finish.surface('Desk', 'Floor'));
  shadow.rotation.x = -Math.PI / 2;
  shadow.material.side = DoubleSide;
  scene.add(shadow);
  const find = (name: string) => model.getObjectByName(name)!;
  const disc = find('Record'),
    jacket = find('Jacket'),
    platter = find('Platter'),
    arm = find('Yaw'),
    lift = find('Lift');
  const volume = find('Volume');
  const tube = find('TubeCentre'),
    seat = find('RestCentre');
  const tubeAt = new Vector3(),
    seatAt = new Vector3();
  const arc = Array.from({ length: 97 }, () => new Vector3());
  const keyParts = keys.map((name) => ({
    name,
    node: find(name),
    material: finish.surface(name, name === 'Play' ? 'Brass' : 'Aluminum'),
  }));
  const initial = read();
  const mechanism = new Mechanism(initial.track.albumName, initial.loaded);
  const rack = library ? createRack(library.scene, grain, sleeveArt, refresh) : null;
  const sounds = new MechanismSound();
  let sidebar = 0;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let hover: Key | null = null,
    down: Key | null = null;
  let lastPhase: Phase | undefined;
  let disposed = false,
    visible = true,
    frame = 0,
    last = 0,
    dirty = true;
  let album = '',
    requestedCover = '',
    knob = initial.muted ? 0 : initial.level;
  let width = 1,
    height = 1,
    portrait = false;
  let flashUntil = 0,
    baseVolume = 0,
    startX = 0,
    startY = 0,
    dragging = false;
  let pointer = -1,
    manualFrom = 0,
    dragPoint = 0,
    pausedByDrag = false;
  let needsLower = false,
    offDisc = false;
  let gripX = 0,
    gripY = 0;
  let fine: { x: number; point: number; start: number; end: number } | null = null;
  const tipScreen = new Vector3(),
    pivotScreen = new Vector3();
  const status = canvas.dataset;
  const ray = new Raycaster(),
    pointerNDC = new Vector2();
  const vector = new Vector3();
  const now = () => performance.now();
  const sound = (type: Parameters<typeof sounds.strike>[0]) => {
    const s = read();
    sounds.enabled = s.sfx;
    sounds.strike(type, s.muted ? 0 : s.level);
  };
  function loadCover(name: string) {
    requestedCover = name;
    void sleeveArt(name)
      .then((tex) => {
        if (disposed || requestedCover !== name) return;
        metal.cover.value = tex;
        refresh();
      })
      .catch(() => {
        if (disposed || requestedCover !== name) return;
        // Never present the preceding album's label as the new one.
        metal.cover.value = grain;
        refresh();
      });
  }
  function refresh() {
    dirty = true;
    if (!frame) last = 0;
    if (!disposed && !frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    portrait = width / height < 1.19;
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(3500000 / (width * height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    refresh();
  }
  function orientCamera(zoom: number) {
    const a = portrait ? 0.64 : 0.397;
    const target = (portrait ? 85 : 76) + zoom * 62;
    const dist = 940 + zoom * 330;
    camera.position.set(0, target + dist * Math.sin(a), dist * Math.cos(a));
    camera.lookAt(0, target, 0);
    const mobile = width / height <= 1.2;
    const below = mobile && !read().view.quiet ? Math.min(205, height * 0.32) : 0;
    const focal = Math.min((width - sidebar) * 1.646, (height - below) * (portrait ? 1.78 : 2.63));
    camera.setViewOffset(
      width,
      height,
      sidebar / 2 - (rack?.moving ?? 0) * width * 1.14,
      below / 2,
      width,
      height,
    );
    camera.fov = (Math.atan((height * 0.5) / focal) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function draw(ts: number) {
    frame = 0;
    if (disposed || !visible || document.hidden) return;
    const m = mechanism;
    const s = read(),
      track = s.track;
    const dt = last ? clamp((ts - last) / 1000, 0, 0.12) : 1 / 60;
    last = ts;
    let animate = dirty;
    dirty = false;
    const oldPath = m.path;
    const oldLift = m.lift;
    const progress = s.duration ? clamp(s.time() / s.duration) : 0;
    if (m.requested !== track.albumName && s.active && !m.unload) {
      m.requested = track.albumName;
    }
    if (s.failed && !m.parked) m.stop();
    if (s.duration && s.time() >= s.duration && !s.active) m.stop();
    const panelWidth = s.view.panel && width >= 850 ? Math.min(490, width * 0.39) + 36 : 0;
    sidebar = motion.matches ? panelWidth : mix(sidebar, panelWidth, 1 - Math.exp(-dt * 10));
    if (Math.abs(sidebar - panelWidth) > 0.35) animate = true;
    else sidebar = panelWidth;
    const inHand = rack?.step(dt, s.view, m, motion.matches);
    if (motion.matches) {
      if (s.active) m.unload = false;
      m.phase = s.active ? 'play' : !s.loaded || m.unload ? 'empty' : m.parked ? 'stop' : 'pause';
      m.album = m.requested = track.albumName;
      m.path = m.unload ? 0 : s.loaded ? 1 : 0;
      m.finish();
    } else if (!inHand) {
      m.step(dt, track, progress, s.active, !!s.duration);
    }
    if (m.album !== album) {
      status.album = album = m.album;
      const bands = grooves(album);
      metal.bands.value = bands.length;
      for (const b of bands) metal.cuts.value[b.index] = radiusFor(b.start) + 0.34;
      loadCover(album);
    }
    if (m.phase !== lastPhase) {
      lastPhase = m.phase;
      status.phase = lastPhase;
      phase(lastPhase);
      animate = true;
    }
    if ((oldPath < 0.3 && m.path >= 0.3) || (oldPath > 0.56 && m.path <= 0.56)) sound('paper');
    if (oldPath < 1 && m.path === 1) sound('disc');
    if (oldLift > 0 && m.lift === 0) sound(m.arm === rest ? 'seat' : 'needle');
    const poseNow = pose(rack?.handoff || m.path);
    const [jx, jy, jz, ja, js] = poseNow.jacket;
    const [x, y, z, a, size] = poseNow.record;
    orientCamera(poseNow.zoom);
    jacket.position.set(jx / 1000, jy / 1000, jz / 1000);
    jacket.rotation.set(ja, 0, 0, 'ZXY');
    jacket.visible = !inHand && !(rack?.holding && m.path === 0);
    jacket.scale.setScalar(js);
    disc.visible = m.path > 0.02;
    disc.position.set(x / 1000, y / 1000, z / 1000);
    disc.rotation.set(a, -m.angle, 0, 'XYZ');
    disc.scale.setScalar(size);
    platter.rotation.y = -m.angle;
    arm.rotation.y = -m.arm;
    lift.rotation.x = -0.08 * ease(m.lift);
    metal.contact.value = ease((m.path - 0.84) / 0.16);
    const tip = lift.localToWorld(vector.set(0, -0.02532, 0.211));
    metal.tip.value.set(tip.x, tip.y - 98.68, tip.z);
    if (tube && seat) {
      const gap = tube.getWorldPosition(tubeAt).distanceTo(seat.getWorldPosition(seatAt));
      const seated = gap < 0.02;
      if (status.seated !== String(seated)) status.seated = String(seated);
    }
    metal.previewBand.value.set(0, 0, 0);
    metal.lamp.value = s.active ? (s.waiting ? 0.5 + Math.sin(ts * 0.006) * 0.35 : 1) : 0.02;
    for (const { node, name, material } of keyParts) {
      const latched = (name === 'Play' && s.active) || (name === 'Pause' && !s.active && !m.parked);
      const target = down === name ? 0.166 : latched ? 0.1698 : 0.173;
      node.position.z = mix(node.position.z, target, 1 - Math.exp(-dt * 35));
      if (Math.abs(node.position.z - target) > 0.00004) animate = true;
      material.uniforms.focusLight.value = hover === name ? 1 : 0;
    }
    const level = s.muted ? 0 : s.level;
    knob = mix(knob, level, 1 - Math.exp(-dt * 23));
    volume.rotation.z = (0.5 - knob) * 4.75;
    if (Math.abs(knob - level) > 0.001) animate = true;
    let title = track.name;
    let time = formatTime(s.time()).padStart(5, '0');
    if (m.dragAngle !== null && offDisc) {
      title = '归架';
      time = 'STOP';
    } else if (m.scrub !== null) {
      const cue = trackAt(m.album, m.scrub);
      title = cue.track.name;
      time = formatTime(
        cue.progress *
          (cue.track.id === track.id && s.duration ? s.duration : knownTrackDuration(cue.track.id)),
      );
      metal.previewBand.value.set(
        radiusFor(cue.start),
        radiusFor(cue.end),
        radiusFor(mix(cue.start, cue.end, cue.progress)),
      );
    } else if (ts < flashUntil) {
      title = s.muted ? '静音' : '音量';
      time = Math.round(level * 100) + '%';
      animate = true;
    } else if (s.failed) time = '重试';
    else if (m.phase === 'insert') time = '装片';
    else if (m.phase === 'remove') time = '收片';
    finish.display(title, time);
    renderer.render(scene, camera);
    if (rack?.draw(renderer, width, height, dt, s.view, camera, jacket, motion.matches)) animate = true;
    status.rack = s.view.rack && rack?.moving === 1 ? 'open' : rack?.moving ? 'moving' : 'closed';
    status.carry = rack?.holding ? 'yes' : 'no';
    if (
      !motion.matches &&
      (animate ||
        s.active ||
        m.rpm > 0 ||
        m.lift !== oldLift ||
        m.path !== oldPath ||
        m.phase === 'return' ||
        m.phase === 'remove' ||
        m.phase === 'insert' ||
        m.phase === 'lift' ||
        m.phase === 'spin' ||
        m.phase === 'lower' ||
        m.scrub !== null)
    )
      frame = requestAnimationFrame(draw);
  }

  function screenPoint(world: Vector3) {
    world.project(camera);
    world.x = (1 + world.x) * 0.5 * width;
    world.y = (1 - world.y) * 0.5 * height;
    return world;
  }
  function armPoints() {
    screenPoint(
      tipScreen.set(158 - 211 * Math.sin(mechanism.arm), 98.68, -96 + 211 * Math.cos(mechanism.arm)),
    );
    screenPoint(pivotScreen.set(158, 124, -96));
  }
  // Map screen-space drag onto the physical pivot arc, not an unbounded
  // intersection with the record plane. Vertical hand jitter used to eject
  // the pickup even when the stylus was visibly over a playable groove.
  function sampleArc(x: number, y: number) {
    // Use the actual grabbed point, including the bent tube and finger lift.
    // Near misses snap to the nearest projected segment of the pipe.
    const hit = ray.intersectObject(lift, true)[0];
    let grip: Vector3;
    if (hit) {
      grip = lift.worldToLocal(hit.point.clone()).multiplyScalar(1000);
    } else {
      grip = new Vector3();
      let best = Infinity;
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const v = new Vector3(27.5625 * Math.sin(Math.PI * t) ** 2 * t ** 1.6, -5 * t * t, 17 + 162 * t);
        const screen = screenPoint(lift.localToWorld(vector.copy(v).multiplyScalar(0.001)));
        const d = (screen.x - x) ** 2 + (screen.y - y) ** 2;
        if (d < best) {
          best = d;
          grip.copy(v);
        }
      }
      for (const [u, v, w] of [
        [0, -6, 199],
        [0, -25, 211],
        [24, 0, 197],
      ]) {
        const screen = screenPoint(lift.localToWorld(vector.set(u, v, w).multiplyScalar(0.001)));
        const d = (screen.x - x) ** 2 + (screen.y - y) ** 2;
        if (d < best) {
          best = d;
          grip.set(u, v, w);
        }
      }
    }
    grip.z = Math.max(grip.z, 82);
    grip.applyAxisAngle(new Vector3(1, 0, 0), lift.rotation.x);
    function at(a: number, out: Vector3) {
      return screenPoint(
        out.set(
          158 + grip.x * Math.cos(a) - grip.z * Math.sin(a),
          124 + grip.y,
          -96 + grip.x * Math.sin(a) + grip.z * Math.cos(a),
        ),
      );
    }
    at(mechanism.arm, vector);
    gripX = vector.x;
    gripY = vector.y;
    for (let i = 0; i < arc.length; i++) at(mix(rest, sweep(innerRadius), i / (arc.length - 1)), arc[i]);
  }
  function angleOnArc(x: number, y: number) {
    let best = Infinity,
      index = 0;
    for (let i = 1; i < arc.length; i++) {
      const p = arc[i - 1],
        q = arc[i];
      const dx = q.x - p.x,
        dy = q.y - p.y;
      const t = clamp(((x - p.x) * dx + (y - p.y) * dy * 0.15) / (dx * dx + dy * dy * 0.15));
      const score = (p.x + t * dx - x) ** 2 + 0.15 * (p.y + t * dy - y) ** 2;
      if (score < best) {
        best = score;
        index = i - 1 + t;
      }
    }
    return mix(rest, sweep(innerRadius), index / (arc.length - 1));
  }
  function nearArm(x: number, y: number, slop: number) {
    armPoints();
    const margin = Math.max(slop, Math.min(width, height * 1.68) * 0.015);
    for (const [a, b, c] of [
      [0, -0.005, 0.199],
      [0.023, 0, 0.197],
      [0.012, -0.003, 0.139],
      [0, 0, 0.056],
    ]) {
      const point = screenPoint(lift.localToWorld(vector.set(a, b, c)));
      if (Math.hypot(x - point.x, y - point.y) < margin * 1.28) return true;
    }
    const vx = tipScreen.x - pivotScreen.x,
      vy = tipScreen.y - pivotScreen.y;
    const u = clamp(((x - pivotScreen.x) * vx + (y - pivotScreen.y) * vy) / (vx * vx + vy * vy));
    return Math.hypot(x - pivotScreen.x - u * vx, y - pivotScreen.y - u * vy) < margin;
  }
  function hit(e: PointerEvent): Key | null {
    const bounds = canvas.getBoundingClientRect();
    pointerNDC.set(((e.clientX - bounds.left) / width) * 2 - 1, 1 - ((e.clientY - bounds.top) / height) * 2);
    ray.setFromCamera(pointerNDC, camera);
    if (
      mechanism.path === 1 &&
      nearArm(e.clientX - bounds.left, e.clientY - bounds.top, e.pointerType === 'touch' ? 23 : 15)
    )
      return 'Lift';
    const contact = ray.intersectObject(model, true).find((i) => i.object.parent?.visible);
    if (!contact) return null;
    const { object, point } = contact;
    const name = object.parent?.name;
    if (name === 'Cabinet') {
      if (point.z > 169 && point.x > 43 && point.x < 134 && Math.abs(point.y - 43) < 15)
        return point.x > 88 ? 'Seek' : 'Lyrics';
      if (point.z > 169 && point.x < -128) return 'Shelf';
      return null;
    }
    if (name === 'Yaw') return 'Lift';
    if (name === 'Platter') return 'Jacket';
    return name as Key;
  }
  function setHover(key: Key | null) {
    if (hover === key) return;
    hover = key;
    canvas.style.cursor =
      key === 'Volume'
        ? 'ns-resize'
        : key === 'Jacket' || key === 'Lift'
          ? 'grab'
          : key
            ? 'pointer'
            : 'default';

    hint(key === 'Jacket' && mechanism.path === 0 ? '向下拖动装片 · 点按选曲' : key ? captions[key] : '');
    refresh();
  }
  function pointerDown(e: PointerEvent) {
    if (pointer !== -1 || e.button !== 0 || read().view.rack) return;
    const k = hit(e);
    if (!k) return;
    down = k;
    setHover(k);
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    startX = e.clientX;
    startY = e.clientY;
    dragging = false;
    manualFrom = mechanism.path;
    baseVolume = read().muted ? 0 : read().level;
    sounds.enabled = read().sfx;
    sounds.unlock();
    if (keys.includes(k)) sound('key');
    if (k === 'Volume') flashUntil = now() + 1200;
    if (k === 'Lift' && mechanism.path === 1 && read().loaded && mechanism.album === read().track.albumName) {
      const bounds = canvas.getBoundingClientRect();
      fine = null;
      sampleArc(startX - bounds.left, startY - bounds.top);
      pausedByDrag = read().active;
      if (pausedByDrag) read().press('Pause');
      mechanism.dragAngle = mechanism.arm;
      needsLower = true;
      offDisc = pickup(mechanism.arm).offDisc;
      hint(offDisc ? '向左移到唱片上选曲' : '已抬针 · 向右移出唱片可停机');
    }
    if (k === 'Lift' || k === 'Jacket') canvas.style.cursor = 'grabbing';
    refresh();
  }
  function pointerMove(e: PointerEvent) {
    if (pointer === -1) {
      if (e.pointerType !== 'touch') setHover(hit(e));
      return;
    }
    if (pointer !== e.pointerId) return;
    const dx = e.clientX - startX,
      dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > (down === 'Lift' ? 2 : 4)) dragging = true;
    if (!dragging) return;
    if (down === 'Volume') {
      read().volume(clamp(baseVolume + (dx - dy) / 190));
      flashUntil = now() + 1050;
    } else if (down === 'Jacket' && manualFrom === 0 && !read().active) {
      mechanism.manual = clamp(dy / (height * 0.4) + dx / (width * 1.45), 0, 0.94);
      hint(mechanism.manual > 0.5 ? '松手放上唱盘' : '拖向转轴');
    } else if (down === 'Lift' && needsLower) {
      const angle = angleOnArc(gripX + dx, gripY + dy);
      const target = pickup(angle);
      // Pull down to magnify one song across a much larger stroke. This
      // makes short grooves on touch screens accessible to a fingertip.
      if ((!e.shiftKey && dy < 48) || (fine && target.offDisc && dx > fine.x)) fine = null;
      if (!fine && !target.offDisc && (e.shiftKey || dy > 72)) {
        const band = trackAt(mechanism.album, target.point);
        fine = { x: dx, point: target.point, start: band.start, end: band.end };
      }
      offDisc = !fine && target.offDisc;
      dragPoint = fine
        ? clamp(
            fine.point - ((dx - fine.x) * (fine.end - fine.start)) / Math.min(400, width * 0.72),
            fine.start,
            fine.end,
          )
        : target.point;
      mechanism.scrub = dragPoint;
      mechanism.dragAngle = fine ? sweep(radiusFor(dragPoint)) : angle;
      mechanism.parked = false;
      const cue = trackAt(mechanism.album, dragPoint);
      const duration =
        cue.track.id === read().track.id && read().duration
          ? read().duration
          : knownTrackDuration(cue.track.id);
      hint(
        offDisc
          ? '松手归架 · 停止播放'
          : (fine ? '微调　' : '') +
              String(cue.index + 1).padStart(2, '0') +
              '　' +
              cue.track.name +
              '　' +
              formatTime(duration * cue.progress) +
              ' / ' +
              formatTime(duration),
      );
    } else if (down && keys.includes(down)) {
      setHover(hit(e));
    }
    refresh();
  }
  function pointerUp(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    if (e.type === 'pointerup' && needsLower) pointerMove(e);
    const key = down,
      ok = e.type === 'pointerup';
    down = null;
    pointer = -1;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (key && keys.includes(key)) sound('up');
    if (mechanism.manual !== null) {
      const place = ok && mechanism.manual > 0.5;
      mechanism.manual = null;
      if (place) read().press('Play');
      else mechanism.stop(true);
    } else if (needsLower) {
      needsLower = false;
      fine = null;
      mechanism.scrub = mechanism.dragAngle = null;
      if (offDisc && dragging) {
        read().press('Stop');
      } else if (!dragging) {
        if (ok && !pausedByDrag) read().press('Play');
      } else if (ok) {
        const cue = trackAt(mechanism.album, dragPoint);
        mechanism.drop = dragPoint;
        read().jump(cue.track, cue.progress);
      } else read().press('Stop');
    } else if (ok && key && hit(e) === key && (!dragging || keys.includes(key))) {
      read().press(key);
    }
    setHover(null);
    hint('');
    refresh();
  }
  function leave() {
    if (pointer === -1) setHover(null);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const within = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) refresh();
    else mechanism.finish();
  });
  within.observe(canvas);
  function onVisibility() {
    if (document.hidden) mechanism.finish();
    else refresh();
  }
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('lostpointercapture', pointerUp);
  canvas.addEventListener('webglcontextlost', lost);
  document.addEventListener('visibilitychange', onVisibility);
  resize();
  return {
    refresh,
    hasRack: !!rack,
    cue(track) {
      if (!visible || document.hidden || disposed) return;
      if (motion.matches) {
        mechanism.parked = false;
        mechanism.unload = false;
        refresh();
        return;
      }
      sounds.enabled = read().sfx;
      sounds.unlock();
      if (read().view.rack) {
        if (track.albumName === read().view.focus || track.albumName === read().view.hover)
          rack?.carry(track.albumName, mechanism);
        if (rack?.holding) sound('paper');
      }
      if (track.albumName !== album) void sleeveArt(track.albumName).catch(() => {});
      refresh();
      return mechanism.cue(track);
    },
    stop(unload = false) {
      mechanism.stop(unload);
      refresh();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      mechanism.finish();
      sounds.dispose();
      within.disconnect();
      observer.disconnect();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('lostpointercapture', pointerUp);
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', onVisibility);
      scene.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      rack?.dispose();
      finish.dispose();
      grain.dispose();
      artCache.forEach((task) => void task.then((tex) => tex.dispose()).catch(() => {}));
      artCache.clear();
      renderer.dispose();
    },
  };
}
