import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
import { makeRng } from '../../core/math.js';
// Sea mist: camera-following field of soft camera-facing banks lying on the water. Rain: instanced streaks in a box around the camera.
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
export function createRain(ctx) {
  const N = ctx.quality === 'high' ? 9000 : 4000, r = makeRng(5), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
  for (let i = 0; i < N * 4; i++) a[i] = r(); g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4));
  const u = { uWindV: { value: new THREE.Vector2() } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...ctx.env.uniforms, ...u },
    vertexShader: /* glsl */`attribute vec4 a; uniform float uTime,uRain; uniform vec2 uWindV; varying float vA; varying float vS;
      void main(){ vec3 S=vec3(44.,26.,44.); vec3 v=vec3(uWindV.x,-(15.+a.w*4.),uWindV.y); vec3 p=mod(a.xyz*S+v*uTime-cameraPosition,S)-S*.5+cameraPosition;
        vec3 ax=normalize(v), to=normalize(p-cameraPosition), sd=normalize(cross(ax,to)); float d=distance(p,cameraPosition);
        float w=max(.0035,d*.0009); vA=.0035/w*smoothstep(1.2,4.,d)*smoothstep(22.,12.,d)*step(a.w,uRain); vS=position.x; vec3 q=p+ax*(position.y-.5)*.75+sd*position.x*w;
        gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); if(vA<=0.||q.y<0.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'uniform vec3 uHorizon,uKeyColor; uniform float uFlash,uCamUnder; varying float vA,vS; void main(){ gl_FragColor=vec4(uHorizon*1.6+uKeyColor*.06+uFlash,vA*(1.-vS*vS)*.45*(1.-uCamUnder)); }' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; mesh.name = 'rain';
  return { mesh, uniforms: u, dispose() { g.dispose(); m.dispose(); } };
}
