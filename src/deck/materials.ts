import { CanvasTexture, ShaderMaterial, Texture, Vector3 } from 'three';

// All distances in the shader are millimetres. The soft boxes are anchored to
// the room, while the fine detail is evaluated in each part's local space.
const vertexShader = /* glsl */ `
varying vec3 p, n, local, origin;
varying vec2 tex;
void main() {
    vec4 world = modelMatrix * vec4(position,1.);
    p = world.xyz;
    origin = modelMatrix[3].xyz;
    n = normalize(mat3(modelMatrix) * normal);
    local = position * 1000.;
    tex = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;
const fragmentShader = /* glsl */ `
varying vec3 p, n, local, origin;
varying vec2 tex;
uniform sampler2D grain, cover, readout;
uniform vec3 tip, previewBand;
uniform float cuts[32];
uniform float lamp, bands, contact, focusLight;
const vec3 warm = vec3(1.,.645,.335);
const vec3 cool = vec3(.52,.68,.92);
float noise2(vec2 x){
  vec3 x3 = fract(vec3(x.xyx) * vec3(.1031,.103,.0973));
  x3+=dot(x3,x3.yzx+33.33);
  return fract((x3.x+x3.y)*x3.z);
}
float gauss(float a) {return exp(-a*a);}
float lines(float x) {
   return sin(x) * (1.-smoothstep(.65,3.6,fwidth(x)));
}
float distBox(vec2 v,vec2 r){
   vec2 d=abs(v)-r;
   return length(max(d,0.))+min(max(d.x,d.y),0.);
}
float dent(vec2 v, vec2 r){
   return exp(-max(distBox(v,r),0.)*.48);
}
vec3 studio(vec3 r){
    // Reflections from the desk lamp, window, bounce card and dark ceiling.
    vec3 c=vec3(.125,.099,.08)+.14*max(0.,r.y);
    c+=vec3(1.,.72,.47)*(.55*gauss((r.x+.48)*4.5)+1.29*gauss((r.x+.5)*20.));
    c+=.68*vec3(.95,.88,.76)*gauss((r.y-.28)*7.);
    c+=cool*max(r.x,0.)*(.35+.62*gauss((r.y-.26)*3.)+.62*gauss((r.x-.75)*18.));
    c+=.4*vec3(1.,.8,.62)*gauss((r.y+.62)*15.);
    return c;
}
void main(){
    vec3 N=normalize(n), V=normalize(cameraPosition-p), R=reflect(-V,N);
    vec3 L=normalize(vec3(-245.,395.,-172.)-p);
    vec3 H=normalize(V+L);
    float key=max(0.,dot(N,L));
    float fres=pow(1.-max(dot(N,V),0.),4.);
    float dust=noise2(floor(p.xz*8.)+floor(p.yy*11.))-.5;
    float brush=noise2(vec2(floor(local.x*.19),floor(local.y*16.)))-.5;
    float radial=length(p.xz-vec2(-18.,6.));
    vec2 fromPivot=p.xz-vec2(158.,-96.);
    vec2 ray=tip.xz-vec2(158.,-96.);
    vec2 fromTip=p.xz-tip.xz-vec2(4.,5.);
    float shaft=length(fromPivot-vec2(14.,14.)-ray*clamp(dot(fromPivot-vec2(14.),ray)/dot(ray,ray),0.,1.));
    float armShade=1.-.25*gauss(shaft/9.)-.66*gauss(length(fromTip*vec2(.9,.6))/(12.+tip.y*.12));
    vec3 c=vec3(.12,.1,.09);
    #ifdef FLOOR
      float d=distBox(p.xz-vec2(8.,8.),vec2(218.,168.));
      gl_FragColor=vec4(.022,.008,.004,.83*exp(-max(d,0.)*.056));return;
    #endif
    #ifdef WALNUT
      vec2 coord=vec2(p.x+p.z*(1.-abs(N.z)),p.y+p.z*abs(N.y))/vec2(460.,242.)+.51;
      vec3 wood=texture2D(grain,coord).rgb;
      float fade=.68+.25*key+.29*max(0.,-p.x/220.);
      c=wood*vec3(1.18,.94,.8)*fade + .06*studio(R)+.05*fres;
      c+=vec3(1.,.67,.38)*pow(max(0.,dot(H,N)),38.)*.7;
      c*=.64+.36*smoothstep(8.,45.,p.y);
      c+=.16*max(0.,N.y)*warm*gauss((p.x+142.)/55.);
    #endif
    #ifdef ENAMEL
      c=(vec3(.062,.057,.064)+.02*dust+warm*.225*gauss((p.x+161.)/33.)+cool*.115*gauss((p.x-173.)/36.));
      c*=.33+.67*smoothstep(149.,179.,radial);
      c*=1.-.74*gauss(length(fromPivot)/36.);
      c*=1.-.67*gauss(length(p.xz-vec2(175.86,.79))/11.);
      c*=armShade;
    #endif
    #if defined(CHROME) || defined(ALUMINUM) || defined(BRASS) || defined(KNURLED) || defined(DIAL)
      c=studio(R)+vec3(.085,.063,.046)+warm*.11*key+(.045*dust+.043*brush);
      #ifdef PLATTER
        float x=N.x;
        c=vec3(.14,.117,.1)+vec3(.7,.55,.41)*(.13+.56*gauss((x+.6)*4.)+.64*gauss((x-.3)*9.)+.22*gauss((x+.22)*13.)+.44*gauss((x-.4)*4.));
        c+=vec3(1.,.93,.85)*(.54*gauss((x-.29)*35.)+.55*gauss((x+.5)*28.))+cool*.55*gauss((x-.9)*8.);
        c+=(.072*brush+.045*dust);
        c*=.42+.33*gauss((p.y-89.)/5.);
        c+=vec3(.4,.29,.20)*(.67*gauss((x+.48)*15.)+.62*gauss((x-.58)*16.)+.65*gauss((x-.18)*40.));
        c+=.025*lines(p.y*4.3);
        if(abs(N.y)>.4)c+=vec3(.22,.17,.14);
        if(p.y<83.9)c*=.43;
      #endif
      #ifdef CHROME
        c=c/(1.12+.32*c);
        c*=.72+.24*key+.13*max(0.,N.y);
      #endif
      #ifdef ALUMINUM
        c=mix(c,vec3(.68,.62,.55),.29);
      #endif
      #ifdef KNURLED
        float a=atan(local.y,local.x)*87.;
        c*=.86+.2*sin(local.z*4.+a)+.22*sin(local.z*4.-a);
      #endif
      #ifdef DIAL
        float a=atan(p.y-43.,p.x-165.);
        c=vec3(.31,.246,.19)+vec3(1.,.85,.65)*(.39*pow(abs(cos(a+.94)),6.)+.48*pow(abs(sin(a+.96)),22.)+.12*pow(abs(cos(a+.47)),12.));
        c+=dust*.074+lines(length(local.xy)*20.)*.075+.11*gauss(length(local.xy)/4.);
        if(N.z<.999)c=studio(R)*.8;
      #endif
      #ifdef KEYCAP
        if(N.z>.999){
          c=vec3(.64,.56,.485)+vec3(.22,.21,.19)*gauss((local.x+6.)/10.)+.05*brush+.035*dust+.11*local.y/10.;
        }else{ c*=.6+.36*max(N.y,0.); if(N.y>.5)c+=.31; }
        c+=(focusLight*.13);
      #endif
      #ifdef BRASS
        c*=vec3(1.14,.806,.46);
        #ifndef KEYCAP
          c=c/(1.1+.52*c);
        #endif
      #endif
    #endif
    #ifdef FACEPLATE
      vec2 s=p.xy-vec2(0.,43.);
      c=vec3(.40,.316,.25)+vec3(1.,.835,.63)*(.27*gauss((s.x+124.)/50.)+.27*gauss((s.x-103.)/70.)+.14*gauss((s.x-8.)/29.));
      c+=.06*brush+.055*dust+.055*gauss((s.y-21.)/4.)+.05*s.y/27.;
      float ao=max(dent(s-vec2(-110.,0.),vec2(13.,13.)),dent(s-vec2(-73.,0.),vec2(23.,13.)));
      for(int i=0;i<3;i++)ao=max(ao,dent(s-vec2(-36.+float(i)*30.,0.),vec2(13.,13.)));
      ao=max(ao,dent(s-vec2(88.,0.),vec2(44.,13.)));
      c*=1.-.44*ao;
      c*=1.-.57*gauss(length(s-vec2(168.,-3.))/18.);
      if(N.z<.998)c=studio(R)*.85;
      c+=lamp*warm*(.65*gauss(length(s-vec2(-73.,18.))/6.)+.22*gauss(length(s-vec2(-73.,18.))/2.9));
    #endif
    #ifdef EBONY
      c=vec3(.036,.027,.023)+studio(R)*.114+key*.044+.024*dust;
    #endif
    #ifdef INK
      c=vec3(.037,.026,.021)+dust*.017;
    #endif
    #ifdef FELT
      c=(.085+dust*.058+.012*gauss((radial-75.)/50.))*vec3(1.,.93,.9);
      c+=.067*warm*gauss((p.x+98.)/60.)+.027*cool*gauss((p.x-38.)/40.);
      c*=armShade;
    #endif
    #ifdef GLASS
      c=vec3(.045,.026,.019)+studio(R)*.046;
    #endif
    #ifdef DISPLAY
      c=texture2D(readout,tex).rgb+.012*gauss((tex.y-.94)/.1);
    #endif
    #ifdef LAMP
      c=mix(vec3(.35,.135,.037),vec3(1.55,.76,.09)+.14*max(0.,N.z),lamp);
    #endif
    #ifdef PAPER
      c=vec3(.65,.55,.42)*(.5+.6*key);
    #endif
    #ifdef SLEEVE
      vec3 art=texture2D(cover,tex).rgb;
      float edge=min(min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
      c=(art+vec3(.069,.037,.024))*vec3(1.,.877,.762)*(.81+.27*gauss((tex.x-.21)*2.))+.019*dust;
      c+=vec3(.17,.15,.12)*gauss(edge*310.);
      c*=.88+.12*smoothstep(-.15,.88,tex.y);
    #endif
    #ifdef LABEL
      c=(texture2D(cover,tex).rgb*.89+.04)*vec3(1.,.9,.81)+.035*dust;
      c*=1.-.41*gauss(length(local.xz)/10.);
      c+=warm*.103*gauss((p.x+38.)/44.);
      c*=armShade;
    #endif
    #ifdef VINYL
      float r=length(local.xz);
      vec2 dir=normalize(local.xz);
      // Coaxial grooves. Only the label and surface imperfections rotate;
      // the two broad anisotropic highlights stay tied to the light sources.
      float radius=length(p.xz-origin.xz);
      vec2 radialDir=(p.xz-origin.xz)/max(radius,.1);
      float A=abs(dot(radialDir,normalize(vec2(-.76,-.65))));
      float B=abs(dot(radialDir,normalize(vec2(-.65,.76))));
      float spec=pow(A,30.)*.38+pow(A,172.)*.4+pow(A,975.)*.36;
      float cut=100.;
      for(int i=0;i<32;i++){
        if(float(i)>=bands)break;
        cut=min(cut,abs(r-cuts[i]));
      }
      float band=smoothstep(.13,.54,cut);
      float track=mix(.36,1.,band)*smoothstep(57.,62.,r)*(1.-smoothstep(146.,147.,r));
      float grooves=noise2(vec2(floor(r*3.2),2.))-.5;
      float rings=.65+.36*grooves+.13*lines(r*13.)+.11*lines(r*4.9)+.09*sin(r*1.33);
      float rand=noise2(floor(local.xz*5.));
      float glint=.21*step(.9986,rand)+.025*(rand-.5);
      c=vec3(.032,.027,.032)+(.02+.04*track)*rings;
      c+=vec3(1.17,.685,.26)*spec*(.16+track*rings);
      c+=cool*(.115*pow(B,16.)+.038*pow(B,80.))*(.27+track*rings);
      c+=vec3(.06,.041,.025)*smoothstep(110.,147.,r)*pow(A,4.);
      c+=glint+vec3(.19,.125,.07)*gauss((r-148.)*3.);
      if(abs(N.y)<.45)c=vec3(.027)+studio(R)*.082;
      c*=mix(1.,armShade,contact);
      if(previewBand.z>0.){
        float width=max(.23,fwidth(r)*.68);
        float area=smoothstep(previewBand.y-width,previewBand.y,r)*(1.-smoothstep(previewBand.x,previewBand.x+width,r));
        c+=warm*(area*.12+.55*gauss((r-previewBand.z)/width));
      }
    #endif
    gl_FragColor=vec4(c,1.);
}`;

export function createFinishes(grain: Texture, cover: Texture) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 172;
  const ctx = canvas.getContext('2d')!;
  const readout = new CanvasTexture(canvas);
  readout.flipY = false;
  const uniforms = {
    grain: { value: grain },
    cover: { value: cover },
    readout: { value: readout },
    cuts: { value: new Float32Array(32) },
    previewBand: { value: new Vector3() },
    tip: { value: new Vector3(160, 0, 115) },
    lamp: { value: 0 },
    bands: { value: 8 },
    contact: { value: 1 },
  };
  const shared = new Map<string, ShaderMaterial>();
  function surface(part: string, name: string) {
    const cap = ['Play', 'Prev', 'Next', 'Pause', 'Stop'].includes(part);
    const key = (cap || part === 'Platter' ? part : '') + name;
    if (!shared.has(key)) {
      const defines: Record<string, number> = { [name.toUpperCase()]: 1 };
      if (part === 'Platter') defines.PLATTER = 1;
      if (cap) defines.KEYCAP = 1;
      shared.set(
        key,
        new ShaderMaterial({
          vertexShader,
          fragmentShader,
          defines,
          transparent: name === 'Floor',
          depthWrite: name !== 'Floor',
          uniforms: { ...uniforms, focusLight: { value: 0 } },
        }),
      );
    }
    return shared.get(key)!;
  }
  let last = '';
  function display(title: string, time: string) {
    const value = title + ' ' + time;
    if (last === value) return;
    last = value;
    ctx.fillStyle = '#100b07';
    ctx.fillRect(0, 0, 768, 172);
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#f80';
    ctx.shadowBlur = 17;
    ctx.fillStyle = '#ffbc53';
    const size = Math.max(41, Math.min(78, 350 / title.length));
    ctx.font = '600 ' + size + 'px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText(title.length > 8 ? title.slice(0, 7) + '…' : title, 28, 90, 370);
    ctx.font = '64px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(time, 738, 90, 300);
    ctx.textAlign = 'left';
    readout.needsUpdate = true;
  }
  return {
    surface,
    uniforms,
    display,
    dispose() {
      shared.forEach((m) => m.dispose());
      readout.dispose();
    },
  };
}
