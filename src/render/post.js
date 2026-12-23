import * as THREE from 'three';
// HDR pipeline: scene -> MSAA half-float target -> bloom pyramid -> composite (lens, ACES, grain).
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
export const SCOPE_RADIUS = 0.46; // periscope circle radius as a fraction of the viewport height (HUD uses the same number)
export class Post {
  constructor(renderer, { samples = 4, levels = 5 } = {}) {
    this.r = renderer; this.levels = levels; this.samples = samples;
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: true, samples });
    this.down = []; this.up = [];
    for (let i = 0; i < levels; i++) { this.down.push(new THREE.WebGLRenderTarget(4, 4, opt)); this.up.push(new THREE.WebGLRenderTarget(4, 4, opt)); }
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    this.mDown = quad(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(60.)); if(first>.5) c/=1.+max(c.r,max(c.g,c.b))*.02; return c; }
      void main(){ vec3 c=s(vec2(0.))*.25; c+=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; gl_FragColor=vec4(max(c,0.),1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = quad(`varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float k;
      void main(){ vec3 c=texture2D(t,vUv).rgb*.25; vec2 p=px;
      c+=(texture2D(t,vUv+p*vec2(1.,0.)).rgb+texture2D(t,vUv-p*vec2(1.,0.)).rgb+texture2D(t,vUv+p*vec2(0.,1.)).rgb+texture2D(t,vUv-p*vec2(0.,1.)).rgb)*.125;
      c+=(texture2D(t,vUv+p).rgb+texture2D(t,vUv-p).rgb+texture2D(t,vUv+p*vec2(1.,-1.)).rgb+texture2D(t,vUv+p*vec2(-1.,1.)).rgb)*.0625;
      gl_FragColor=vec4(texture2D(b,vUv).rgb+c*k,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.85 } });
    this.u = {
      t: { value: null }, bloomT: { value: null }, exposure: { value: 1 }, bloom: { value: 0.05 }, time: { value: 0 }, aspect: { value: 1 },
      scope: { value: 0 }, wet: { value: 0 }, grain: { value: 0.03 }, vignette: { value: 0.35 }, damage: { value: 0 }, fade: { value: 1 }, under: { value: 0 }, night: { value: 0 }, blur: { value: 0 }, shock: { value: new THREE.Vector4() }, // shock: centre uv, radius, strength
    };
    this.mOut = quad(/* glsl */`
      varying vec2 vUv; uniform sampler2D t, bloomT; uniform float exposure,bloom,time,aspect,scope,wet,grain,vignette,damage,fade,under,night,blur; uniform vec4 shock;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      // ACES fit by Stephen Hill
      vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        c=A*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
      // water on glass, after "Heartfelt" by Martijn Steinrucken (BigWings), CC BY-NC-SA 3.0
      vec3 n13(float p){ vec3 p3=fract(vec3(p)*vec3(.1031,.11369,.13787)); p3+=dot(p3,p3.yzx+19.19); return fract(vec3((p3.x+p3.y)*p3.z,(p3.x+p3.z)*p3.y,(p3.y+p3.z)*p3.x)); }
      float saw(float b,float x){ return smoothstep(0.,b,x)*smoothstep(1.,b,x); }
      float drops(vec2 uv,float tm){ vec2 UV=uv; uv.y+=tm*.75; vec2 a=vec2(6.,1.), grid=a*2.; vec2 id=floor(uv*grid); uv.y+=h(vec2(id.x,3.)); id=floor(uv*grid);
        vec3 n=n13(id.x*35.2+id.y*2376.1); vec2 st=fract(uv*grid)-vec2(.5,0.); float x=n.x-.5; float y=UV.y*20.; float w=sin(y+sin(y)); x+=w*(.5-abs(x))*(n.z-.5); x*=.7;
        float ti=fract(tm+n.z); y=(saw(.85,ti)-.5)*.9+.5; float d=length((st-vec2(x,y))*a.yx); float m=smoothstep(.4,0.,d);
        float r=sqrt(smoothstep(1.,y,st.y)); float cd=abs(st.x-x); float tr=smoothstep(.23*r,.15*r*r,cd)*smoothstep(-.02,.02,st.y-y)*r*r; return m+tr*.25; }
      float stat(vec2 uv,float tm){ uv*=38.; vec2 id=floor(uv); uv=fract(uv)-.5; vec3 n=n13(id.x*107.45+id.y*3543.654); float d=length(uv-(n.xy-.5)*.7); return smoothstep(.3,0.,d)*fract(n.z*10.)*saw(.025,fract(tm+n.z)); }
      float water(vec2 p){ float l=wet; return smoothstep(.3,1.,stat(p,time*.2)*l*1.4+drops(p,time*.22)*l+drops(p*1.85,time*.22)*l*.8); }
      void main(){
        vec2 uv=vUv, c=(uv-.5)*vec2(aspect,1.); float r=length(c); float R=${SCOPE_RADIUS};
        vec2 off=vec2(0.);
        if(wet>.01){ vec2 e=vec2(.0025,0.); float w0=water(c); off=vec2(water(c+e)-w0,water(c+e.yx)-w0)*.06*smoothstep(0.,.3,wet); }
        if(scope>.5) uv=.5+(uv-.5)*(1.-.05*(r/R)*(r/R));            // slight barrel
        if(under>.5) off+=vec2(sin(time*1.7+c.y*14.),cos(time*1.3+c.x*12.))*.0016;
        float sk=0.; if(shock.w>0.){ vec2 d=(vUv-shock.xy)*vec2(aspect,1.); float l=length(d), w=.012+shock.z*.055, b=(l-shock.z)/w; sk=exp(-b*b)*step(l,shock.z+w*2.5); off-=d/max(l,1e-3)*vec2(1./aspect,1.)*sk*b*shock.w*1.5; sk*=shock.w*11.; } // pressure front: bends the light like a lens
        uv+=off;
        float ca=(scope>.5?.0022:.0008)*(r*r)/(R*R); vec2 dir=(vUv-.5);
        vec3 col=vec3(texture2D(t,uv+dir*ca).r,texture2D(t,uv).g,texture2D(t,uv-dir*ca).b);
        vec3 bl=texture2D(bloomT,uv).rgb; col=mix(col,bl*.45,clamp(bloom+blur+wet*.25,0.,.9));
        col*=exposure*(1.+sk*(.6+uv.y*.6)); col=aces(col);
        float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(col,mix(vec3(l),col,.86)*vec3(.97,1.,1.03),night*.6);
        col*=1.-vignette*smoothstep(.35,1.15,r);
        col=pow(max(col,0.),vec3(1./2.2));
        col+=(h(gl_FragCoord.xy+fract(time)*917.)-.5)*grain*(1.-l*.6);
        if(scope>.5){
          float edge=smoothstep(R,R-.006,r); float inner=1.-.75*smoothstep(R*.72,R,r);
          col=mix(col,col*vec3(.96,1.,.97),.8)*inner*edge;
          float rim=smoothstep(R+.016,R+.002,r)*smoothstep(R-.002,R+.002,r); col+=rim*vec3(.030,.030,.028)*(1.2+c.y*2.);
        }
        col=mix(col,vec3(.5,.02,.0),damage*(.15+.5*smoothstep(.3,1.,r)));
        gl_FragColor=vec4(col*fade,1.);
      }`, this.u);
    this.setSize();
  }
  setSize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()); this.size = s;
    this.main.setSize(s.x, s.y); let w = s.x, h = s.y;
    for (let i = 0; i < this.levels; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.down[i].setSize(w, h); this.up[i].setSize(w, h); }
    this.u.aspect.value = s.x / s.y;
  }
  _pass(mat, target) { this.mesh.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  /** set any of: exposure, scope, wet, grain, damage, fade, under, night, bloom, vignette, blur */
  render(scene, camera, time, params = {}) {
    for (const k in params) if (this.u[k]) this.u[k].value = params[k];
    this.u.time.value = time;
    this.r.setRenderTarget(this.main); this.r.clear(); this.r.render(scene, camera);
    let src = this.main;
    for (let i = 0; i < this.levels; i++) { const m = this.mDown.uniforms; m.t.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.first.value = i === 0 ? 1 : 0; this._pass(this.mDown, this.down[i]); src = this.down[i]; }
    let up = this.down[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) { const m = this.mUp.uniforms; m.t.value = up.texture; m.b.value = this.down[i].texture; m.px.value.set(1 / up.width, 1 / up.height); this._pass(this.mUp, this.up[i]); up = this.up[i]; }
    this.u.t.value = this.main.texture; this.u.bloomT.value = up.texture;
    this._pass(this.mOut, null);
  }
}
