import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
import { SKY_GLSL } from '../../core/skyglsl.js';
import { makeRng } from '../../core/math.js';
// Sea mist: camera-following field of soft camera-facing banks lying on the water. Rain: streaks around the camera. Squalls: curtains of rain far away.
export function createMist(ctx, noiseUniform) {
  const N = ctx.quality === 'low' ? 40 : 90, r = makeRng(77), base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv); g.instanceCount = N;
  const a = new Float32Array(N * 4), b = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { a.set([r(), r(), r.range(320, 1000), r.range(12, 40)], i * 4); b.set([r() * 10, r.range(0.35, 1), r.range(0.4, 1), r()], i * 4); }
  g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 4));
  const u = { uMist: { value: 0 }, uWind: { value: new THREE.Vector2() }, uCloudNoise: noiseUniform };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...ctx.env.uniforms, ...u },
    vertexShader: /* glsl */`attribute vec4 a,b; uniform vec2 uWind; varying vec3 vW; varying vec2 vU; varying vec4 vB; varying float vF;
      void main(){ const float S=6400.; vec2 c=mod(a.xy*S+uWind*b.z-cameraPosition.xz,S)-S*.5; float d=length(c); vec2 dir=c/max(d,1.), rt=vec2(-dir.y,dir.x);
        vF=smoothstep(60.,260.,d)*smoothstep(S*.5,S*.3,d); vU=uv; vB=b; float w=a.z*(1.+d/2500.), h=a.w*(1.+d/1800.);
        vW=vec3(cameraPosition.x+c.x+rt.x*position.x*w,-.6+uv.y*h,cameraPosition.z+c.y+rt.y*position.x*w); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(vF<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uCloudNoise; uniform float uTime,uMist; varying vec3 vW; varying vec2 vU; varying vec4 vB; varying float vF;
      ${FOG_GLSL}
      void main(){ vec2 q=vU*2.-1.; float e=1.-q.x*q.x; e*=e; vec3 p=vec3(vU.x*1.1+vB.x,vU.y*.22-uTime*.003,vB.x+uTime*.006);
        float n=texture(uCloudNoise,p).a*.65+texture(uCloudNoise,p*vec3(2.7,2.1,1.)+.3).a*.35;
        float top=mix(.35,1.,n); float al=e*smoothstep(top,top*.15,vU.y)*smoothstep(.25,.52,n)*smoothstep(0.,.12,vU.y+.06);
        vec3 dir=normalize(vW-cameraPosition); vec3 k=skSky(normalize(vec3(dir.x,.05,dir.z)));
        float f=max(dot(dir,uKeyDir),0.); vec3 c=k*1.3+uKeyColor*(.05+.12*pow(f,6.));
        gl_FragColor=vec4(c,al*vB.y*vF*uMist*(1.-uCamUnder)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 40; mesh.visible = false; mesh.name = 'mist';
  return { mesh, uniforms: u, dispose() { g.dispose(); base.dispose(); m.dispose(); } };
}
/** Rain that falls around the camera: near streaks, thinner ones farther out, and soft sheets of rain behind them. One draw call.
 *  A drop has no colour of its own: it shows the light behind it, so rain is clear against a bright sky, in a searchlight and in lightning, and nearly invisible against the dark. */
export function createRain(ctx) {
  const K = { high: 1, medium: 0.6, low: 0.35 }[ctx.quality] ?? 1, N1 = Math.round(3600 * K), N2 = Math.round(5200 * K), N3 = Math.round(420 * K), N = N1 + N2 + N3, r = makeRng(5), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4), b = new Float32Array(N * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
  for (let i = 0; i < N; i++) { const l = i < N1 ? 0 : i < N1 + N2 ? 1 : 2; a.set([r(), r(), r(), r()], i * 4); b.set(l === 0 ? [30, r.range(13, 17), r.range(0.26, 0.42), 0] : l === 1 ? [84, r.range(12, 16), r.range(0.5, 0.9), 1] : [210, r.range(11, 14), r.range(16, 30), 2], i * 4); }
  g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 4)); // b = box (m), fall speed, length, layer
  const u = { uWindV: { value: new THREE.Vector2() }, uResY: { value: 720 }, uSpotP: { value: new THREE.Vector4() }, uSpotD: { value: new THREE.Vector3(0, -1, 0) } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...ctx.env.uniforms, ...u },
    vertexShader: /* glsl */`attribute vec4 a,b; uniform float uTime,uRain,uResY; uniform vec2 uWindV; uniform vec4 uSpotP; uniform vec3 uSpotD,uFlarePos,uFlareColor; varying float vA,vL; varying vec2 vS; varying vec3 vC;
      ${SKY_GLSL}
      void main(){ vec3 S=vec3(b.x,b.x*.6,b.x), v=vec3(uWindV.x,-b.y,uWindV.y); vec3 p=mod(a.xyz*S+v*uTime-cameraPosition,S)-S*.5+cameraPosition;
        vec3 ax=normalize(v), e=p-cameraPosition; float d=length(e); e/=d; vec3 sd=normalize(cross(ax,e)); float z=projectionMatrix[1][1], px=2./(z*uResY)*d, zoom=max(1.,z*.6); // px = size of one pixel at the drop (m)
        float on=smoothstep(a.w-.04,a.w+.04,uRain*1.04), R=b.x*.5, w;
        if(b.w<1.5){ w=max(.0034,px*.62); vA=.0034/w*(b.w<.5?.95:1.9)*smoothstep(1.4*zoom,4.5*zoom,d)*smoothstep(R,R*.6,d); }
        else { w=b.z*.36; vA=.13*smoothstep(R*.28,R*.55,d)*smoothstep(R,R*.7,d); }
        vA*=on; vL=b.w; vS=vec2(position.x,position.y); vec3 q=p+ax*(position.y-.5)*b.z+sd*position.x*w;
        vC=skSky(normalize(vec3(e.x,max(e.y,.03),e.z)))*2.1+uKeyColor*.26+uBoltCol*(.10+.55*pow(max(dot(e,uBoltDir),0.),6.));
        if(uFlareColor.r>0.){ vec3 l=uFlarePos-p; float k=dot(l,l); vC+=uFlareColor*(.10+.9*pow(max(dot(normalize(l),e),0.),10.))*2.2e4/(k+3e4)*.5; }
        if(uSpotP.w>0.){ vec3 l=p-uSpotP.xyz; float k=length(l), c=dot(l/k,uSpotD); vC+=vec3(.95,1.,1.05)*uSpotP.w*exp(-(1.-c)*1500.)*(.05+.42*pow(max(dot(-l/k,e),0.),8.))*(b.w<1.5?1.:.22)/(1.+k*k/2.5e5); } // the beam of a searchlight that finds us
        gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); if(vA<=.001||p.y<0.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uCloudNoise; uniform float uCamUnder; varying float vA,vL; varying vec2 vS; varying vec3 vC;
      void main(){ float e=1.-vS.x*vS.x, al=vA*e*smoothstep(0.,.25,vS.y)*smoothstep(1.,.75,vS.y);
        if(vL>1.5){ float n=texture(uCloudNoise,vec3(vS.x*.9+vC.b*3.,vS.y*.10,vA)).g*.6+texture(uCloudNoise,vec3(vS.x*2.7,vS.y*.16,vA*2.+.4)).g*.4; al=vA*e*e*smoothstep(0.,.4,vS.y)*smoothstep(1.,.6,vS.y)*smoothstep(.30,.75,n); }
        gl_FragColor=vec4(vC,al*(1.-uCamUnder)); }` });
  m.uniforms.uCloudNoise = ctx.cloudNoise;
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; mesh.name = 'rain';
  return { mesh, uniforms: u, dispose() { g.dispose(); m.dispose(); } };
}
/** Rain squalls seen from outside: tall soft curtains from the cloud to the sea. They stand where the sim has its squalls (world.storm.squalls), so what they hide is hidden for the lookouts too. */
export function createSqualls(ctx) {
  const Q = 6, C = ctx.quality === 'low' ? 5 : 9, N = Q * C, r = makeRng(31), base = new THREE.PlaneGeometry(1, 1, 1, 6), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv); g.instanceCount = N;
  const a = new Float32Array(N * 4), b = new Float32Array(N); for (let i = 0; i < N; i++) { const t = r() * 6.283, d = Math.sqrt(r()) * 0.85; a.set([Math.sin(t) * d, Math.cos(t) * d, r.range(0.75, 1.15), r()], i * 4); b[i] = Math.floor(i / C); }
  g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 1));
  const u = { uSq: { value: Array.from({ length: Q }, () => new THREE.Vector4(0, 0, 1, 0)) }, uTopY: { value: 620 }, uLean: { value: new THREE.Vector2() } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...ctx.env.uniforms, ...u, uCloudNoise: ctx.cloudNoise },
    vertexShader: /* glsl */`attribute vec4 a; attribute float b; uniform vec4 uSq[${Q}]; uniform float uTopY; uniform vec2 uLean; varying vec2 vU; varying vec3 vW; varying float vF,vR;
      void main(){ vec4 q=uSq[int(b+.5)]; vec2 c=q.xy+a.xy*q.z-cameraPosition.xz; float d=length(c); vec2 dir=c/max(d,1.), rt=vec2(-dir.y,dir.x); float w=q.z*a.z*1.7;
        vF=q.w*smoothstep(160.,620.,d)*smoothstep(9500.,6500.,d); vU=uv; vR=a.w; vec2 le=uLean*uv.y*uTopY; vW=vec3(cameraPosition.x+c.x+rt.x*position.x*w+le.x,-4.+uv.y*uTopY,cameraPosition.z+c.y+rt.y*position.x*w+le.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(vF<=.003) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp sampler3D; uniform sampler3D uCloudNoise; uniform float uTime; varying vec2 vU; varying vec3 vW; varying float vF,vR;
      ${FOG_GLSL}
      void main(){ float w=texture(uCloudNoise,vec3(vU.x*.55+vR*5.,vU.y*.45,vR*3.)).a+texture(uCloudNoise,vec3(vU.x*2.1,vU.y*.9+uTime*.01,vR)).g*.4-.7, x=(vU.x*2.-1.)*1.12+w*1.1, e=max(1.-x*x,0.); e*=e*smoothstep(0.,.16,vU.x)*smoothstep(1.,.84,vU.x); vec2 p=vec2(vU.x*1.3+vR*7.+vU.y*.12,vU.y*.10+uTime*.004);
        float n=texture(uCloudNoise,vec3(p,vR)).a*.5+texture(uCloudNoise,vec3(p.x*3.1,p.y*1.3,vR+.3)).g*.3+texture(uCloudNoise,vec3(p.x*9.7,p.y*2.,vR+.6)).g*.2;
        float al=e*smoothstep(.22,.62,n)*smoothstep(1.,.30,vU.y+w*.35)*(.62+.38*vR)*smoothstep(1.,.86,vU.y); vec3 dir=normalize(vW-cameraPosition);
        gl_FragColor=vec4(skSky(normalize(vec3(dir.x,max(dir.y,.03),dir.z)))*mix(.80,.50,n),al*vF*.72*(1.-uCamUnder)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 38; mesh.visible = false; mesh.name = 'squalls';
  return { mesh, uniforms: u, update(storm) { mesh.visible = !!storm; if (!storm) return; for (let i = 0; i < Q; i++) { const q = storm.squalls[i]; if (q) u.uSq.value[i].set(q.x, q.z, q.r, q.k * q.top); else u.uSq.value[i].w = 0; } }, dispose() { g.dispose(); base.dispose(); m.dispose(); } };
}
