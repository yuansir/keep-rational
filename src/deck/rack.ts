import {
  Mesh,
  Scene,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
  type Texture,
  type WebGLRenderer,
  type Object3D,
} from 'three';
import { albums } from '../data/catalogue';
import { clamp, ease, mix, type Mechanism } from './motion';
import { rackLayout, type Browsing } from './layout';

const vertexShader = /* glsl */ `
varying vec3 p, n;
varying vec2 tex;
void main(){
 p=position*1000.;
 n=normalize(normalMatrix*normal);
 tex=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = /* glsl */ `
varying vec3 p,n;
varying vec2 tex;
uniform sampler2D grain,art;
uniform float brightness,raised,seed;
float gauss(float x){return exp(-x*x);}
void main(){
 vec3 N=normalize(n);
 vec3 key=vec3(1.,.74,.44);
 float shine=gauss((p.x+75.)/70.);
 float arch=gauss((p.y-180.)/120.);
 float gloss=gauss((N.y-.55)*4.)+gauss((N.x+.5)*7.);
 vec3 c=vec3(.07,.046,.03);
 #if defined(WALNUT) || defined(BACKING)
   vec2 coord=(p.xy+p.z*abs(N.yx))/vec2(541.,295.);
   if(abs(p.x)>168. && abs(p.y)<154.)coord=coord.yx;
   vec3 wood=texture2D(grain,coord+vec2(seed,seed*.45)).rgb;
   c=wood*vec3(1.2,.972,.804)*(.65+.23*shine+.19*arch+.18*N.y)+key*.14*gloss;
   c+=key*.28*gauss((p.y-183.)*.074);
   if(p.y < -152.)c*=.72+.25*gauss((p.y+170.)/22.);
   #ifdef BACKING
     float occlusion=(1.-smoothstep(145.,171.,abs(p.x)))*(1.-smoothstep(139.,186.,abs(p.y)));
     c*=.28+.31*arch;
     c+=key*(.12+.26*shine)*gauss((p.y-182.)*.036);
     c*=1.-occlusion*(1.-raised)*.91;
   #endif
 #elif defined(BRASS) || defined(CHROME)
    c=key*(.22+.2*shine+.71*gloss+.28*max(0.,N.y)+.34*gauss((p.x-105.)/30.));
    c+=vec3(.96,.85,.70)*gauss((N.y-.32)*8.)*.63;
 #elif defined(LAMP)
    c=vec3(1.2,.77,.36);
 #elif defined(PAPER)
    c=vec3(.67,.58,.48)*(.76+.24*N.z);
 #elif defined(SLEEVE)
    vec3 ink=texture2D(art,tex).rgb;
    float edge=min(min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
    float pool=gauss((tex.x-.38)*1.55)*gauss((tex.y-.18)*1.86);
    float paper=fract(52.982*fract(dot(floor(tex*680.),vec2(.06711,.00584))))-.5;
    c=ink*mix(vec3(1.,.94,.87),vec3(1.,.97,.93),raised)*(.77+.24*pool+.13*raised);
    c+=key*(.08*pool+.035*shine+.10*gauss(edge*230.)+.019*paper);
    c*=1.-(1.-raised)*(.46*gauss((p.z-140.)/5.)+.18*smoothstep(.84,1.,tex.y));
 #endif
 gl_FragColor=vec4(c*brightness,1.);
}`;

// The gallery and turntable use the same WebGL context. The two cameras
// meet at the projected centre, width and tilt of the jacket on the stand.
export function createRack(
  model: Object3D,
  grain: Texture,
  load: (name: string) => Promise<Texture>,
  refresh: () => void,
) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(22, 1, 1, 50000);
  const bay = model.getObjectByName('Bay')!;
  const sleeve = model.getObjectByName('Jacket')!;
  const materials: ShaderMaterial[] = [];
  const slots = [...albums, null].map((a, index) => {
    const frame = bay.clone(),
      cover = sleeve.clone();
    const art = { value: grain };
    const light = { value: 1 },
      paper = { value: 1 },
      raised = { value: 0 };
    for (const obj of [frame, cover]) {
      scene.add(obj);
      obj.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const mat = new ShaderMaterial({
          vertexShader,
          fragmentShader,
          defines: { [o.material.name.toUpperCase()]: 1 },
          uniforms: {
            grain: { value: grain },
            art,
            brightness: obj === frame ? light : paper,
            raised,
            seed: { value: index * 0.277 },
          },
        });
        o.material = mat;
        materials.push(mat);
      });
    }
    return { album: a?.name, frame, cover, art, raised, light, paper, loading: false };
  });
  model.traverse((o) => {
    if (o instanceof Mesh) o.material.dispose();
  });
  let travel = 0,
    detail = 0,
    scroll = 0,
    transfer = 0,
    selected: string | null = null,
    carrying: string | null = null;
  const center = new Vector3(),
    edge = new Vector3();
  let disposed = false;
  function step(dt: number, view: Browsing, m: Mechanism, reduced: boolean) {
    const move = (t: number, to: number, duration: number) =>
      reduced || Math.abs(to - t) <= dt / duration ? to : t + (Math.sign(to - t) * dt) / duration;
    if (!travel) scroll = view.page;
    scroll = move(scroll, view.page, 0.46);
    travel = move(travel, view.rack ? 1 : 0, 0.65);
    if (view.focus && view.rack) selected = view.focus;
    if (view.rack && view.pull > 0 && view.hover) selected = view.hover;
    if (view.rack || !m.requested || m.requested !== carrying || m.parked || reduced) carrying = null;
    detail = move(detail, view.focus || carrying ? 1 : view.pull, 0.43);
    if (!detail) selected = null;
    const waiting = !!carrying && m.path === 0 && m.album === carrying;
    // Once the deck comes back into view, pass the sleeve directly to the
    // lifted pose. Going via the stand would put half the jacket behind the LP.
    if (waiting && travel < 0.28) transfer = move(transfer, 1, 0.68);
    if (transfer === 1) m.path = 0.26;
    if (transfer === 1 || !carrying) {
      transfer = 0;
      carrying = null;
    }
    return waiting && !!carrying;
  }
  function draw(
    renderer: WebGLRenderer,
    w: number,
    h: number,
    dt: number,
    view: Browsing,
    cam: PerspectiveCamera,
    stand: Object3D,
    reduced: boolean,
  ) {
    if (!travel && !carrying) return false;
    const { cols, rows, count, cell, tall, unit } = rackLayout(w, h);
    const focal = Math.max(w, h) * 2.35;
    camera.near = focal * 0.18;
    camera.far = focal * 1.4;
    camera.aspect = w / h;
    camera.fov = (Math.atan((h * 0.5) / focal) * 360) / Math.PI;
    camera.position.z = focal;
    camera.updateProjectionMatrix();
    const shift = (ease(travel) - 1) * w * 1.1;
    let animate =
      !!carrying ||
      scroll !== view.page ||
      travel !== Number(view.rack) ||
      detail !== (view.focus ? 1 : view.pull);
    slots.forEach((slot, i) => {
      const { album, frame, cover, light, paper, raised, art } = slot;
      const page = Math.floor(i / count);
      const pick = !!album && album === selected;
      const visible = Math.abs(page - scroll) < 0.9999;
      frame.visible = visible;
      cover.visible = !!album && (visible || pick);
      if (!visible && !pick) return;
      if (album && !slot.loading) {
        slot.loading = true;
        void load(album)
          .then((tex) => {
            if (!disposed) {
              art.value = tex;
              refresh();
            }
          })
          .catch(() => {
            slot.loading = false;
          });
      }
      const px = cell * ((i % cols) - (cols - 1) / 2) + (page - scroll) * (w + cell);
      const py = tall * ((rows - 1) / 2 - Math.floor((i % count) / cols));
      frame.position.set(px + shift, py, 0);
      frame.scale.setScalar(1000 * unit);
      const out = ease(detail);
      light.value = 1 - 0.79 * out;
      if (!album) return;
      const lift = pick ? out : view.hover === album ? 0.23 : 0;
      const delta = lift - raised.value;
      raised.value += reduced ? delta : clamp(delta, -dt * 2.7, dt * 2.7);
      if (Math.abs(delta) > 0.001) animate = true;
      const high = raised.value;
      paper.value = pick ? 1 : light.value + high * 0.35;
      let x = px + shift,
        y = py + (6 + high * 65) * unit;
      let z = (5 + high * 85) * unit,
        size = unit,
        tilt = 1.379 + high * 0.14,
        yaw = -0.1 * high,
        roll = 0;
      if (pick) {
        const mobile = w < 850;
        const pull = ease((detail - 0.13) / 0.87);
        const back = carrying ? 1 - ease(travel) : 0;
        const side = mobile ? 0 : -Math.min(w * 0.19, 270);
        const top = view.pull ? py * 0.35 - view.pull * h * 0.15 : mobile ? h * 0.306 : h * 0.012;
        const length = mobile ? Math.min(w * 0.75, h * 0.32) : Math.min(w * 0.44, h * 0.68);
        x = mix(x, mix(side, w * 0.315, back), pull);
        y = mix(y, mix(top, h * 0.265, back), pull);
        size = mix(unit, mix(length, Math.min(w * 0.265, h * 0.31), back) / 313, pull);
        tilt = mix(tilt, 1.54, pull);
        yaw = -0.13 * pull;
        roll = 0.03 * pull;
        z = mix(z, focal * 0.28, pull);
        if (transfer) {
          const t = ease(transfer);
          stand.updateWorldMatrix(true, false);
          center.set(0, 0, 0).applyMatrix4(stand.matrixWorld).project(cam);
          edge.set(0.1565, 0, 0).applyMatrix4(stand.matrixWorld).project(cam);
          x = mix(x, (center.x * w) / 2, t);
          y = mix(y, (center.y * h) / 2, t) + Math.sin(t * Math.PI) * h * 0.056;
          size = mix(size, ((edge.x - center.x) * w) / 313, t);
          tilt = mix(tilt, stand.rotation.x - cam.rotation.x, t);
          yaw *= 1 - t;
          roll *= 1 - t;
        }
        const k = 1 - z / focal;
        x *= k;
        y *= k;
        size *= k;
      }
      cover.position.set(x, y, z);
      cover.rotation.set(tilt, yaw, roll, 'ZYX');
      cover.scale.setScalar(size * 1000);
    });
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = true;
    return animate;
  }
  return {
    step,
    draw,
    carry(name: string, m: Mechanism) {
      if ((m.album !== name || !m.path) && albums.some((a) => a.name === name)) {
        selected = name;
        carrying = name;
        transfer = 0;
      }
    },
    get moving() {
      return ease(travel);
    },
    get handoff() {
      return ease(transfer) * 0.26;
    },
    get holding() {
      return !!carrying;
    },
    dispose() {
      disposed = true;
      model.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      materials.forEach((mat) => mat.dispose());
    },
  };
}
