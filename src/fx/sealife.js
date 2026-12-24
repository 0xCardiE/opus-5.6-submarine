// Sea life around the boat: gulls near a coast, fulmars in the North Atlantic, boobies in the tropics, dolphins that ride the bow wave, seldom the blow of a whale far away.
// createSeaLife(ctx) -> { group, update(dt, world, sub, view), reset(), dispose() }. Two instanced meshes and one small spray pool; hidden when nothing lives here.
// Decoration only: it reads the world and has its own random stream, so the simulation never notices it. Sound goes out as the event `wildlife { kind, pos, gain, ref }`.
import * as THREE from 'three';
import { applyEnv } from '../core/env.js';
import { clamp, lerp, makeRng, smoothstep, wrapPi } from '../core/math.js';
import { createSpray } from '../models/sub/spray.js';
const TAU = Math.PI * 2, BIRDS = 14, DOLPHINS = 7, len = Math.hypot; // the last dolphin place belongs to the whale
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, table = (T, x) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], t = clamp((x - a[0]) / (b[0] - a[0])), k = t * t * (3 - 2 * t); return a.map((v, j) => lerp(v, b[j], j ? k * 0.5 + t * 0.5 : t)); };

/** birds by name: wing span (m), colours (back, body, wing tips, bill), wing beats per second, air speed, height over the sea, white tips */
const KIND = {
  herring: { span: 1.4, back: [0.26, 0.295, 0.33], body: [0.82, 0.82, 0.8], tip: [0.02, 0.02, 0.022], bill: [0.75, 0.45, 0.05], beat: 2.9, v: [7.5, 13], fat: 1 },
  yellowleg: { span: 1.38, back: [0.19, 0.215, 0.245], body: [0.82, 0.82, 0.8], tip: [0.018, 0.018, 0.02], bill: [0.8, 0.42, 0.03], beat: 2.9, v: [7.5, 13], fat: 1 },
  blacktail: { span: 1.2, back: [0.09, 0.1, 0.115], body: [0.8, 0.8, 0.78], tip: [0.012, 0.012, 0.013], bill: [0.75, 0.5, 0.05], beat: 3.1, v: [7.5, 13], fat: 0.95 },
  fulmar: { span: 1.08, back: [0.25, 0.27, 0.29], body: [0.74, 0.74, 0.71], tip: [0.12, 0.125, 0.13], bill: [0.45, 0.42, 0.26], beat: 4.3, v: [10, 17], fat: 1.25, low: true },
  booby: { span: 1.45, back: [0.055, 0.036, 0.026], body: [0.78, 0.77, 0.73], tip: [0.03, 0.02, 0.016], bill: [0.55, 0.55, 0.35], beat: 3.2, v: [9, 16], fat: 0.95 },
};
/** what lives where, by the light of the mission: birds, groups that sit on the water, dolphins, whales */
const HOME = {
  biscay: { bird: 'herring', fly: 6, sit: 5, dolphin: 0, whale: 1, near: true }, sunset: { bird: 'yellowleg', fly: 5, sit: 4, dolphin: 0, whale: 0, first: 60 }, predawn: { bird: 'blacktail', fly: 4, sit: 5 },
  tropic: { bird: 'booby', fly: 2, sit: 0, dolphin: 1, whale: 1, first: 70 }, moonlit: { bird: 'fulmar', fly: 2, sit: 0 }, storm: { bird: 'fulmar', fly: 3, sit: 0 },
};

// ---------------------------------------------------------------- bird
/** aP: 0 body, 1 wing top, 2 wing below; along the wing; across it. aF: where a point lies when the wing is folded */
function birdGeometry() {
  const P = [], N = [], A = [], F = [], I = [], body = [[-0.335, 0.004, 0.004, -0.004], [-0.315, 0.008, 0.012, 0], [-0.268, 0.013, 0.016, 0.004], [-0.262, 0.024, 0.026, 0.006], [-0.235, 0.035, 0.037, 0.01], [-0.2, 0.038, 0.041, 0.009], [-0.165, 0.038, 0.042, 0.002], [-0.11, 0.053, 0.056, -0.006], [-0.04, 0.066, 0.068, -0.01], [0.04, 0.065, 0.064, -0.006], [0.12, 0.05, 0.047, 0.002], [0.2, 0.034, 0.024, 0.009], [0.25, 0.026, 0.01, 0.011]];
  const n = 12; body.forEach(([z, rx, ry, y], j) => { for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.sin(a), s = Math.cos(a), e = body[Math.max(0, j - 1)], f = body[Math.min(body.length - 1, j + 1)], sl = -(f[2] - e[2]) / (f[0] - e[0]); P.push(c * rx, y + s * ry, z); const l = len(c, s, sl); N.push(c / l, s / l, sl / l); A.push(0, 0, 0); F.push(0, 0, 0); if (j && i) { const q = (j - 1) * (n + 1) + i; I.push(q - 1, q + n, q, q, q + n, q + n + 1); } } });
  const sheet = (nu, nv, fn, flip) => { const o = P.length / 3; for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) { const q = fn(u / nu, v / nv); P.push(...q.p); N.push(...q.n); A.push(...q.a); F.push(...(q.f || q.p)); if (u && v) { const i = o + v * (nu + 1) + u; flip ? I.push(i - 1, i - nu - 2, i, i, i - nu - 2, i - nu - 1) : I.push(i - 1, i, i - nu - 2, i, i - nu - 1, i - nu - 2); } } };
  for (const d of [1, -1]) sheet(6, 2, (u, v) => { const x = (u - 0.5) * 2, w = lerp(0.024, 0.088, v), z = lerp(0.18, 0.345, v) - 0.03 * v * x * x; return { p: [x * w, 0.012 - 0.01 * x * x * v + d * 0.002, z], n: [0, d, 0], a: [0, 0, 0], f: [0, 0, 0] }; }, d < 0); // tail fan
  // wing: arm with a wide, round trailing edge, then the long hand with a pointed tip
  for (const s of [-1, 1]) for (const d of [1, -1]) sheet(16, 4, (u, v) => {
    const le = table([[0, -0.1], [0.2, -0.118], [0.4, -0.15], [0.52, -0.148], [0.75, -0.07], [1, 0.055]], u)[1], te = table([[0, 0.075], [0.2, 0.062], [0.42, 0.04], [0.62, 0.032], [0.85, 0.05], [1, 0.064]], u)[1], z = lerp(le, te, v) + 0.006 * Math.sin(u * 40) * v * v * ss(0.5, 1, u), camber = 0.05 * (1 - u * 0.75) * Math.sin(Math.PI * Math.pow(v, 0.7)) * (te - le) / 0.17, thick = 0.011 * (1 - u * 0.8) * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.08));
    const zf = lerp(-0.13, 0.32, ss(0, 1, u)) + (v - 0.5) * 0.05, yf = 0.05 - 0.085 * v * (1 - 0.6 * u) - 0.01 * u, xf = 0.018 + 0.056 * Math.pow(Math.sin(Math.PI * clamp(0.16 + u * 0.72)), 0.7) * (0.55 + 0.45 * v) + d * 0.004;
    return { p: [s * (0.018 + 0.682 * u), 0.026 + camber + d * thick, z], n: [0, d * 0.97, -d * 0.24 * (0.5 - v)], a: [d > 0 ? 1 : 2, s * (0.0001 + u), v], f: [s * xf, yf, zf] }; }, (s < 0) !== (d < 0));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 3)); g.setIndex(I); return g;
}
function birdMaterial(env, u) {
  return applyEnv(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.82 }), env, { key: 'bird', uniforms: u,
    vertexHead: /* glsl */`attribute vec3 aP,aF; attribute vec4 iW; varying vec3 vP,vR; const float X0=.018,L1=.322;`,   // iW: angle of the arm, bend of the hand, folded 0..1, sweep
    onShader(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 objectNormal=normal, q=position; vP=aP; vR=position;
        if(aP.x>.5){ float s=sign(aP.y), d=abs(q.x)-X0, d1=min(d,L1), d2=max(d-L1,0.), m=smoothstep(L1-.07,L1+.07,d), a1=iW.x, a2=iW.x+iW.y, a=mix(a1,a2,m), h=q.y-.026; a2+=iW.y*.5*d2/.36;
          vec2 e=vec2(X0+d1*cos(a1)+d2*cos(a2), .026+d1*sin(a1)+d2*sin(a2))+vec2(-sin(a),cos(a))*h; float sw=iW.w*d2; q=vec3(s*(e.x-sw*.35),e.y,q.z+sw+iW.w*d1*-.25);
          objectNormal=vec3(s*-sin(a)*normal.y,cos(a)*normal.y,normal.z); q=mix(q,aF,iW.z); objectNormal=normalize(mix(objectNormal,vec3(s*.9,.45,0.)*(aP.x>1.5?-1.:1.),iW.z)); }
      `).replace('#include <begin_vertex>', 'vec3 transformed=q;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', /* glsl */`{ vec3 c=uBody; float u=abs(vP.y), v=vP.z;
        if(vP.x<.5){ float z=vR.z; c=mix(c,uBack,smoothstep(.028,.04,vR.y)*smoothstep(-.13,-.08,z)*smoothstep(.2,.14,z)); c=mix(c,uBack,uMask*smoothstep(-.06,-.1,z)); c=mix(c,uBack,uMask*step(.17,z)); c=mix(c,uBill,smoothstep(-.262,-.266,z)); c=mix(c,vec3(.5,.02,.01),smoothstep(-.29,-.3,z)*smoothstep(-.002,-.006,vR.y)*step(uMask,.5)); c*=mix(1.,.04,smoothstep(.0085,.0065,length(vec2(vR.y-.016,z+.232)))*step(.02,abs(vR.x))); if(z>.18) c*=.92+.08*sin(vR.x*260.); }
        else { float fe=.93+.07*sin((u*46.+v*3.)*smoothstep(.2,.45,v)); if(vP.x<1.5){ c=mix(uBack,uBody*.95,smoothstep(.86,.93,v)*smoothstep(.8,.6,u)); c=mix(c,uTip,smoothstep(.62,.8,u+v*.1)*smoothstep(.0,.06,u)); c=mix(c,uBody,uMirror*smoothstep(.022,.014,abs(u-.945))*.9); c*=fe*(.9+.1*smoothstep(0.,.25,v)); }
          else { c=mix(uBody*.93,uBody*.6,smoothstep(.35,.8,v)*.5); c=mix(c,uTip*1.3,smoothstep(.74,.86,u+v*.06)*mix(.75,1.,uMask)); c=mix(c,uTip*1.6,uMask*(smoothstep(.62,.8,v)+smoothstep(.14,.05,v))); c*=fe; } }
        diffuseColor.rgb=c; }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if(vP.x>.5) totalEmissiveRadiance+=diffuseColor.rgb*uKeyColor*.055*max(uKeyDir.y,.12)*step(1.5,vP.x);'); // light comes through the feathers
    }, fragmentHead: 'varying vec3 vP,vR; uniform vec3 uBack,uBody,uTip,uBill; uniform float uMask,uMirror;' });
}

// ---------------------------------------------------------------- dolphin (and, seven times as long, the back of a whale)
const BODY = [[-1.12, 0.012, 0.012, -0.05], [-1.08, 0.028, 0.026, -0.05], [-0.98, 0.04, 0.036, -0.045], [-0.93, 0.055, 0.052, -0.035], [-0.89, 0.085, 0.098, -0.008], [-0.8, 0.125, 0.145, 0.004], [-0.65, 0.165, 0.182, 0.004], [-0.45, 0.192, 0.212, 0], [-0.2, 0.203, 0.226, -0.004], [0.05, 0.19, 0.213, 0], [0.3, 0.152, 0.176, 0.008], [0.52, 0.102, 0.13, 0.014], [0.72, 0.054, 0.086, 0.016], [0.88, 0.026, 0.054, 0.014], [0.98, 0.016, 0.03, 0.012], [1.04, 0.01, 0.012, 0.012]];
function dolphinGeometry() {
  const P = [], N = [], A = [], I = [], n = 18, m = 34; // aP: 0 body 1 back fin 2 flipper 3 fluke; place on the fin
  for (let j = 0; j <= m; j++) { const z = lerp(-1.12, 1.04, Math.pow(j / m, 0.96)), [, rx, ry, y] = table(BODY, z), a0 = table(BODY, z - 0.02), a1 = table(BODY, z + 0.02), sl = -((a1[2] + a1[1]) - (a0[2] + a0[1])) / 0.08; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.sin(a), s = Math.cos(a), l = len(c, s, sl); P.push(c * rx, y + s * ry, z); N.push(c / l * (ry / rx > 1.5 ? 1.5 : 1), s / l, sl / l); A.push(0, 0); if (j && i) { const q = (j - 1) * (n + 1) + i; I.push(q - 1, q + n, q, q, q + n, q + n + 1); } } }
  const fin = (id, nu, nv, at) => { for (const d of [1, -1]) { const o = P.length / 3; for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) { const t = 0.03 * Math.sin(Math.PI * Math.pow(u / nu, 0.6)) * (1 - 0.8 * v / nv), q = at(u / nu, v / nv, d * t); P.push(q[0], q[1], q[2]); N.push(q[3] * d, q[4] * d, q[5] || 0); A.push(id, v / nv); if (u && v) { const i = o + v * (nu + 1) + u; I.push(i - 1, i, i - nu - 2, i, i - nu - 1, i - nu - 2); } } } };
  fin(1, 6, 6, (u, v, t) => { const le = -0.1 + 0.27 * Math.pow(v, 0.85) + 0.05 * v * v, te = 0.2 - 0.05 * Math.sin(v * Math.PI) + 0.035 * v; return [t * 0.8, 0.185 + 0.245 * v, lerp(le, te, u), 1, 0]; });
  for (const s of [-1, 1]) { fin(2, 5, 5, (u, v, t) => { const le = -0.62 + 0.26 * v, te = -0.46 + 0.14 * Math.pow(v, 1.6); return [s * (0.13 + 0.24 * v) + t * 0.5, -0.1 - 0.13 * v + t, lerp(le, te, u), 0.45 * s, 0.9]; }); fin(3, 6, 7, (u, v, t) => { const le = 0.9 + 0.2 * Math.pow(v, 1.15), te = 1.045 + 0.02 * Math.sin(Math.PI * v) - 0.035 * (1 - v) + 0.06 * v * v; return [s * 0.27 * v, 0.012 + t * 0.8, lerp(le, te, u), 0, 1]; }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(I); return g;
}
/** ghost: the same animal seen from above through the water. It draws only where something hides it, and leaves out what the boat hides */
function dolphinMaterial(env, ghost = null) {
  return applyEnv(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.22, ...(ghost && { side: THREE.FrontSide, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth }) }), env, { key: ghost ? 'dolphin2' : 'dolphin', uniforms: ghost || {},
    vertexHead: /* glsl */`attribute vec2 aP; attribute vec4 iW, iK; varying vec2 vP; varying vec3 vR; varying float vK, vS;`, // iW: phase and size of the tail stroke, bend up/down, bend to the side; iK.x: 0 common, 1 spinner, 2 whale
    onShader(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 objectNormal=normal, q=position; vP=aP; vR=position; vK=iK.x; vS=iK.y; if(iK.x>1.5&&aP.x>.5&&aP.x<1.5){ q.y=.17+(q.y-.185)*.35; q.z=.42+(q.z-.05)*.6; }
        float z=q.z, w=smoothstep(-.55,1.05,z), ph=iW.x-2.3*z, am=iW.y*w*w, dy=am*sin(ph)+iW.z*z*z*.5+iW.y*.05*cos(iW.x), sl=iW.y*(2.*w*.62*sin(ph)-w*w*2.3*cos(ph))+iW.z*z, dx=iW.w*z*z*.5, sx=iW.w*z; // slope = d/dz of the wave
        if(aP.x>2.5){ float la=iW.y*2.1*cos(ph+.5); q.y+=(z-.93)*la*-.35; sl+=la*-.35; }
        float cs=1./sqrt(1.+sl*sl); q=vec3(q.x+dx, dy+q.y*cs, q.z-q.y*sl*cs); objectNormal=normalize(vec3(normal.x+normal.z*sx,(normal.y+normal.z*sl)*cs,(normal.z-normal.y*sl)*cs-normal.x*sx)); `)
        .replace('#include <begin_vertex>', 'vec3 transformed=q;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', /* glsl */`{ vec3 p=vR; float up=p.y/.21, n=.5+.5*sin(p.z*31.+sin(p.y*47.)*2.)*sin(p.x*37.+p.z*19.); vec3 back,side,belly;
        if(vK<.5){ back=vec3(.022,.025,.032); side=mix(vec3(.42,.34,.17),vec3(.2,.22,.24),smoothstep(.02,.16,p.z)); belly=vec3(.68,.68,.65); }   // common dolphin: hourglass on the flank
        else if(vK<1.5){ back=vec3(.04,.045,.054); side=vec3(.19,.205,.22); belly=vec3(.62,.6,.58); } else { back=vec3(.03,.034,.04); side=vec3(.07,.078,.088); belly=vec3(.4,.4,.4); }
        float saddle=vK<.5?.34-.75*exp(-pow((p.z-.02)*2.6,2.))+.25*smoothstep(.3,.8,p.z):.3+.1*sin(p.z*2.), low=vK<.5?-.42+.3*smoothstep(.1,.6,p.z):-.35+.1*p.z; vec3 c=mix(side,back,smoothstep(saddle-.07,saddle+.07,up)); c=mix(belly,c,smoothstep(low-.08,low+.06,up));
        c=mix(c,back,smoothstep(-.9,-.96,p.z)*smoothstep(-.36,-.2,up)); { vec2 e=vec2(p.z+.765,p.y-.018); float r=length(e*vec2(1.,1.2)); c=mix(c,back*.6,smoothstep(.034,.02,r)*step(.08,abs(p.x))); c=mix(c,back,smoothstep(.012,.006,abs(p.y+.012+.05*(p.z+.7)))*smoothstep(-.78,-.74,p.z)*smoothstep(-.5,-.56,p.z)*.8); } // eye, stripe to the flipper
        if(vP.x>.5) c=mix(back,back*1.7,step(1.5,vP.x)*step(vP.x,2.5)*vP.y*.4); diffuseColor.rgb=c*(.93+.1*n); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*(uCamUnder>.5?2.6:1.);').replace('#include <emissivemap_fragment>', /* glsl */`
        if(uCamUnder<.5){ vec3 v=normalize(cameraPosition-vSkW), nn=normalize((vec4(normal,0.)*viewMatrix).xyz); totalEmissiveRadiance+=skSky(reflect(-v,nn)*vec3(1.,sign(reflect(-v,nn).y),1.))*(.02+.5*pow(1.-max(dot(nn,v),0.),5.)); }  // the wet skin shows the sky
        else { vec2 k=vSkW.xz*1.6+vSkW.y*.5; float t=uTime*1.1, a=sin(k.x+t+2.*sin(k.y*.7-t*.6)), b=sin(k.y*1.2-t*.8+2.*sin(k.x*.8+t*.5)); vec3 nn=normalize((vec4(normal,0.)*viewMatrix).xyz); totalEmissiveRadiance+=diffuseColor.rgb*uKeyColor*max(nn.y,0.)*pow(1.-abs(a+b)*.5,6.)*.8*exp(min(vSkW.y,0.)*.09); }`);
      if (ghost) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '').replace('#include <fog_fragment>', '').replace('gl_FragColor.rgb=skFog(gl_FragColor.rgb,vSkW);', /* glsl */`{ float dep=vS-vSkW.y; vec3 v=cameraPosition-vSkW, a=(uBoat*vec4(cameraPosition,1.)).xyz, b=(uBoat*vec4(vSkW,1.)).xyz; float up=v.y/length(v); if(dep<=0.||uCamUnder>.5||up<=.02) discard;
        for(int i=0;i<4;i++){ float h=float(i)*.62, t=(a.y-h)/(a.y-b.y); if(t>0.&&t<1.){ vec3 q=mix(a,b,t); float e=abs(q.z)/uHalf; if(e<1.&&abs(q.x)<3.1*pow(1.-e*e*e,.7)) discard; } } { float t=a.x/(a.x-b.x); if(t>0.&&t<1.){ vec3 q=mix(a,b,t); if(q.y<2.&&abs(q.z)<uHalf||q.y<6.&&abs(q.z-.5)<4.) discard; } } // deck, side and tower
        float way=dep*(1.+.75/max(up+.66,.3)); vec3 c=(diffuseColor.rgb*(uKeyColor*max(uKeyDir.y,.1)*.3+uZenith*.7)+uWaterScatter*.25)*exp(-way*vec3(.55,.16,.13)); gl_FragColor=vec4(mix(uWaterDeep*1.2,c,exp(-way*.28)),(1.-pow(1.-up,5.))*exp(-way*.42)*.85); }`);
    }, fragmentHead: 'varying vec2 vP; varying vec3 vR; varying float vK, vS; uniform float uTime;' + (ghost ? ' uniform mat4 uBoat; uniform float uHalf;' : '') });
}

export function createSeaLife(ctx) {
  const { env, waves, bus, camera } = ctx, group = new THREE.Group(), r = makeRng(1943), rnd = (a, b) => a + (b - a) * r(), spray = createSpray(ctx, 260, 1.5); group.name = 'sealife'; group.add(spray.mesh); spray.mesh.visible = false;
  const inst = (g, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iW', a); return a.array; };
  const uB = { uBack: { value: new THREE.Color() }, uBody: { value: new THREE.Color() }, uTip: { value: new THREE.Color() }, uBill: { value: new THREE.Color() }, uMask: { value: 0 }, uMirror: { value: 1 } }; // uMask: the booby has a dark head and tail
  const mk = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.count = 0; group.add(o); return o; };
  const bg = birdGeometry(), bw = inst(bg, BIRDS), birds = mk(bg, birdMaterial(env, uB), BIRDS), dg = dolphinGeometry(), dw = inst(dg, DOLPHINS), dk = new Float32Array(DOLPHINS * 4); dg.setAttribute('iK', new THREE.InstancedBufferAttribute(dk, 4).setUsage(THREE.DynamicDrawUsage)); const pod = mk(dg, dolphinMaterial(env), DOLPHINS), uG = { uBoat: { value: new THREE.Matrix4() }, uHalf: { value: 33 } }, ghost = mk(dg, dolphinMaterial(env, uG), DOLPHINS); ghost.instanceMatrix = pod.instanceMatrix; ghost.renderOrder = 1; ghost.name = 'below';
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), wind = { x: 0, z: 0, u: 5 };
  let home = null, K = null, flock = [], school = [], fear = -1, fearAt = null, now = 0, next = 60, stay = 0, whale = null, whaleNext = 200, told = false, key = null;
  const voice = (kind, pos, gain, ref) => bus?.emit('wildlife', { kind, pos: { x: pos.x, y: pos.y, z: pos.z }, gain, ref });
  const scare = (pos, reach, long) => { if (!key || !boat || len(pos.x - boat.x, pos.z - boat.z) > reach) return; const fresh = now > fear; fear = Math.max(fear, now + long); fearAt = { x: pos.x, z: pos.z }; if (fresh) { let n = 0; for (const b of flock) if (b.on) { b.start = now + rnd(0, 0.9); if (n++ < 2 && b.d < 260) voice('gullAlarm', b, 0.5, 60); } } if (stay > 4) stay = Math.min(stay, 3); next = Math.max(next, 150); };
  let boat = null; const off = [['gunFired', 1600, 70], ['flakFired', 1600, 70], ['shellHit', 1600, 80], ['bombExplode', 2500, 110], ['depthChargeExplode', 2500, 110], ['torpedoHit', 4000, 60], ['shipExplosion', 6000, 90]].map(([n, reach, long]) => bus?.on(n, (ev) => scare(ev?.pos || boat || { x: 0, z: 0 }, reach, long)));

  // ---------------------------------------------------------------- birds
  function settle(w) { // who lives here
    key = env.name; home = HOME[key] || null; K = home && KIND[home.bird]; flock = []; school = []; stay = 0; whale = null; told = false; fear = -1; if (!home) return; next = home.near ? 0 : (home.first ?? 60) + rnd(0, 30); whaleNext = rnd(150, 320);
    for (const k of ['back', 'body', 'tip', 'bill']) uB['u' + k[0].toUpperCase() + k.slice(1)].value.setRGB(...K[k]); uB.uMask.value = home.bird === 'booby' ? 1 : 0; uB.uMirror.value = home.bird === 'herring' || home.bird === 'yellowleg' ? 1 : 0; const p = w.player, seat = home.sit ? place(p, rnd(130, 220)) : null;
    for (let i = 0; i < home.fly + home.sit; i++) { const sit = i >= home.fly, b = { on: true, i, sit, x: 0, y: 0, z: 0, h: rnd(0, TAU), s: K.v[0] + 1, vy: 0, vx: 0, vz: 0, bank: 0, pitch: 0, ph: rnd(0, TAU), flap: 0, fold: 0, ang: 0.12, hand: -0.1, sweep: 0, ox: 0, oy: 8, oz: 0, turn: 0, beat: rnd(2, 6), size: rnd(0.93, 1.07), start: 0, d: 999, call: rnd(4, 30) };
      if (sit) { const a = rnd(0, TAU), d = rnd(1, 6); b.x = seat.x + Math.cos(a) * d; b.z = seat.z + Math.sin(a) * d; b.fold = 1; } else { const a = rnd(0, TAU), d = rnd(50, 260); b.x = p.x + Math.cos(a) * d; b.z = p.z + Math.sin(a) * d; b.y = K.low ? 3 : rnd(6, 22); want(b); } flock.push(b); } }
  const place = (p, d) => { const a = p.heading + rnd(0.15, 0.5) * (r() < 0.5 ? -1 : 1); return { x: p.x + Math.sin(a) * d, z: p.z - Math.cos(a) * d }; };
  /** a new wish: hang over the stern, look at the bow wave, make a wide round */
  function want(b) { const k = r(); b.turn = rnd(5, 14); if (K.low) { b.ox = rnd(25, 90) * (r() < 0.5 ? -1 : 1); b.oz = rnd(-90, 90); b.oy = 1.4; return; } if (k < 0.45) { b.ox = rnd(-9, 9); b.oz = rnd(26, 60); b.oy = rnd(6, 13); b.turn = rnd(9, 22); } else if (k < 0.6) { b.ox = rnd(6, 16) * (r() < 0.5 ? -1 : 1); b.oz = rnd(-40, -8); b.oy = rnd(4, 11); } else { b.ox = rnd(-90, 90); b.oz = rnd(-70, 110); b.oy = rnd(7, 28); } }
  function bird(b, dt, p, sh, ch) {
    const scared = now < fear && now > b.start, surf = waves.heightAt(b.x, b.z), dx = p.x - b.x, dz = p.z - b.z; b.d = len(dx, dz); b.turn -= dt;
    if (b.sit) { b.y = surf + 0.035 * K.span; b.h += wrapPi(Math.atan2(-wind.x, wind.z) + 0.5 * Math.sin(now * 0.13 + b.i * 2) - b.h) * dt * 0.25; b.pitch = 0.04 * Math.sin(now * 1.1 + b.ph); b.bank = 0.05 * Math.sin(now * 0.9 + b.ph * 2); b.fold = Math.min(1, b.fold + dt * 1.6); b.ang += (0.1 - b.ang) * Math.min(1, dt * 5); b.sweep = 0; b.flap = 0;
      if ((p.depth < 3 && b.d < 38 + (b.i % 4) * 7) || scared) { b.sit = false; b.vy = 1.6; b.s = 5; b.h = Math.atan2(-wind.x, wind.z); b.up = 2.2; want(b); b.oy += 6; b.turn = rnd(6, 14); if (r() < 0.6) voice('gullAlarm', b, 0.5, 40); for (let i = 0; i < 4; i++) spray.emit(b.x + rnd(-0.2, 0.2), surf + 0.05, b.z + rnd(-0.2, 0.2), rnd(-0.6, 0.6), rnd(0.8, 1.8), rnd(-0.6, 0.6), 0.12, 0.6, 0.4, 0.1, 0.6); }
      if (b.d > 520) { const s = flock.find((o) => o.sit && o.moved > now - 1) || place(p, rnd(260, 380)); b.x = s.x + rnd(-4, 4); b.z = s.z + rnd(-4, 4); b.moved = now; } return; }
    b.fold = Math.max(0, b.fold - dt * 5); b.up = Math.max(0, (b.up || 0) - dt); if (b.turn < 0) want(b);
    let tx = p.x + sh * -b.oz + ch * b.ox, tz = p.z + ch * b.oz + sh * b.ox, ty = b.oy; if (p.depth > 6 && !K.low) { tx = p.x + b.ox * 2; tz = p.z + b.oz * 2; } if (K.low) { const u = Math.sin(now * 0.62 + b.ph); ty = surf + 1 + (1 + u) * (1.1 + waves.hs * 0.9) * 1.1; tx += Math.cos(now * 0.62 + b.ph) * 14 * wind.nx; tz += Math.cos(now * 0.62 + b.ph) * 14 * wind.nz; } // the fulmar climbs into the wind and falls off with it
    if (scared) { const a = Math.atan2(b.x - fearAt.x, -(b.z - fearAt.z)) + (b.i % 3 - 1) * 0.4; tx = b.x + Math.sin(a) * 200; tz = b.z - Math.cos(a) * 200; ty = 12 + b.i * 3; } if (b.d < 9 && b.y < 9) ty = 11; // never through the tower
    const sp = p.speed || 0, k = b.d < 70 && !scared ? 0.35 : 0.8, wx = clamp((tx - b.x) * k, -14, 14) + (scared ? 0 : sh * sp) - wind.x, wz = clamp((tz - b.z) * k, -14, 14) - (scared ? 0 : ch * sp) - wind.z, need = len(wx, wz), dir = Math.atan2(wx, -wz);
    const er = wrapPi(dir - b.h), top = scared || b.d > 160 ? K.v[1] + 2 : K.v[1], goal = clamp(need, K.v[0], top), bk = clamp(er * 1.1, -0.95, 0.95) * ss(0, 3.5, Math.max(need, Math.abs(er) * 1.5)); b.bank += (bk + 0.05 * Math.sin(now * 1.7 + b.ph * 3) - b.bank) * (1 - Math.exp(-dt * 2.6)); b.h += Math.tan(b.bank) * 9.81 / Math.max(b.s, 6) * dt; b.s += clamp(goal - b.s, -2.2, 2.6) * dt;
    const cl = clamp((ty - b.y) * 0.55, K.low ? -4 : -2.6, scared || b.up > 0 ? 3 : 1.9); b.vy += (cl - b.vy) * (1 - Math.exp(-dt * 1.9)); b.vx = Math.sin(b.h) * b.s + wind.x; b.vz = -Math.cos(b.h) * b.s + wind.z; b.x += b.vx * dt; b.y = Math.max(surf + 0.45, b.y + b.vy * dt); b.z += b.vz * dt;
    // wing beats: hard when it climbs or hurries, else a glide with a few beats now and then
    b.beat -= dt; if (b.beat < -rnd(0.7, 1.8)) b.beat = K.low ? rnd(3, 8) : rnd(1.6, 6); const work = Math.max(ss(0.5, 1.7, b.vy), ss(0.6, 2.4, goal - b.s), scared ? 1 : 0, b.up > 0 ? 1 : 0, b.beat < 0 ? 0.6 : 0); b.flap += (work - b.flap) * (1 - Math.exp(-dt * 3.4)); b.ph += TAU * K.beat * (0.82 + 0.3 * b.flap) * dt;
    const f = b.flap, st = Math.sin(b.ph), la = Math.sin(b.ph - 1.15), soft = 0.02 * Math.sin(now * 2.3 + b.i); b.ang = lerp(K.low ? 0.05 : 0.2, 0.12 + 0.62 * st, f) + soft; b.hand = lerp(K.low ? -0.06 : -0.3, -0.2 + 0.52 * la - 0.35 * Math.max(0, Math.cos(b.ph)), f) - soft * 1.5; b.sweep = lerp(0.1 + 0.5 * ss(-0.8, -2.6, b.vy), 0.12 + 0.3 * Math.max(0, Math.cos(b.ph)), f); b.pitch += (Math.atan2(b.vy, b.s) * 0.8 + 0.06 - 0.03 * f * st - b.pitch) * (1 - Math.exp(-dt * 6)); b.lift = -0.035 * f * st;
    b.call -= dt; if (b.call < 0) { b.call = rnd(9, 38) * (1 + flock.length * 0.12); if (b.d < 320 && !scared) voice(K.low ? 'fulmar' : home.bird === 'booby' ? 'fulmar' : 'gull', b, K.low ? 0.3 : 0.45, 45); }
    if (b.d > 900 && !scared) { const a = rnd(0, TAU); b.x = p.x + Math.cos(a) * 420; b.z = p.z + Math.sin(a) * 420; }
  }

  // ---------------------------------------------------------------- dolphins
  function arrive(p, far) { const n = 3 + Math.floor(r() * 4), side = r() < 0.5 ? -1 : 1, a = p.heading + side * rnd(0.6, 1.4), x = p.x + Math.sin(a) * far, z = p.z - Math.cos(a) * far, deep = p.depth > 4; stay = rnd(70, 130); school = []; for (let i = 0; i < n; i++) { school.push({ i, x: x + rnd(-9, 9), y: deep ? -p.depth + rnd(-3, 5) : -1, z: z + rnd(-9, 9), vx: Math.sin(p.heading) * 7, vy: 0, vz: -Math.cos(p.heading) * 7, h: p.heading, pitch: 0, roll: 0, bend: 0, turn: 0, ph: rnd(0, TAU), amp: 0.2, mode: 'swim', t: rnd(0.5, 4), slot: 0, sx: side * (2 + i), sz: 0, sy: -0.55, size: rnd(0.9, 1.05) }); slot(school[i], p); } }
  /** place beside the bow; they change sides and cross in front of the stem */
  function slot(d, p) { const deep = p.depth > 4, k = d.i % 4, s = r() < 0.75 ? Math.sign(d.sx) || 1 : -Math.sign(d.sx); d.slot = rnd(5, 13); if (deep) { d.sx = s * rnd(6, 11); d.sz = rnd(-0.4, 0.12); d.sy = rnd(-1, 5); } else { d.sx = s * (k === 0 ? rnd(1.4, 2.4) : rnd(2.6, 5.5) + (k === 3 ? 3 : 0)); d.sz = k === 0 ? rnd(-0.545, -0.52) : rnd(-0.53, -0.36); d.sy = rnd(-0.5, -0.16); } }
  function splash(d, k, surf, n = 12) { const c = Math.sin(d.h), s = -Math.cos(d.h), v = len(d.vx, d.vz) * 0.35; for (let i = 0; i < n; i++) { const a = rnd(0, TAU), o = rnd(0.3, 1.5) * k; spray.emit(d.x + Math.cos(a) * 0.25 + c * rnd(-0.6, 0.5), surf + 0.03, d.z + Math.sin(a) * 0.25 + s * rnd(-0.6, 0.5), c * v + Math.cos(a) * o, rnd(0.8, 2.9) * k, s * v + Math.sin(a) * o, rnd(0.1, 0.24) * (0.6 + 0.5 * k), rnd(0.45, 0.85), 0.55, 0.12, rnd(0.45, 0.9)); } }
  function swim(d, dt, p, sh, ch, L) {
    const surf = d.surf = waves.heightAt(d.x, d.z), sp = p.speed || 0, go = stay <= 0, dp = len(p.x - d.x, p.z - d.z); d.d = dp; d.slot -= dt; if (d.slot < 0 && !go) slot(d, p);
    // along the sea: a soft tie to its place, never through the hull
    let ax = 0, az = 0; const air = d.mode === 'air', far = dp > 60; if (!air) {
      let tx = p.x + ch * d.sx - sh * d.sz * L, tz = p.z + sh * d.sx + ch * d.sz * L, vx = sh * sp, vz = -ch * sp; if (go) { const a = p.heading + Math.sign(d.sx) * 0.9 + d.i * 0.08; vx = Math.sin(a) * 7; vz = -Math.cos(a) * 7; tx = d.x; tz = d.z; }
      const w = far ? 0.5 : 0.85; ax = w * w * (tx - d.x) + 2 * w * (vx - d.vx); az = w * w * (tz - d.z) + 2 * w * (vz - d.vz); const rx = ch * (d.x - p.x) + sh * (d.z - p.z), rz = -sh * (d.x - p.x) + ch * (d.z - p.z), hull = Math.max(0, 1 - Math.abs(rx) / 3.4) * ss(-L * 0.515, -L * 0.47, rz) * ss(-9, -5, d.y + (p.depth > 4 ? p.depth : 0)); if (hull > 0) { const o = (rx < 0 ? -1 : 1) * hull * 16; ax += ch * o; az += sh * o; }
      const l = len(ax, az), top = go || far ? 6 : 7; if (l > top) { ax *= top / l; az *= top / l; } }
    d.vx += ax * dt; d.vz += az * dt; const v = len(d.vx, d.vz), cap = Math.max(sp + 6, 8); if (v > cap) { d.vx *= cap / v; d.vz *= cap / v; } d.x += d.vx * dt; d.z += d.vz * dt; for (const o of school) if (o !== d) { const x = d.x - o.x, z = d.z - o.z, y = d.y - o.y, l = x * x + z * z + y * y; if (l < 1.7 && l > 1e-4) { const k = (1.7 - l) * dt * 0.8; d.x += x * k; d.z += z * k; } }
    // up and down: glide, breathe, leap
    d.t -= dt; const deep = p.depth > 4 && !go; let ty = deep ? Math.min(-0.6, -p.depth + d.sy) : surf + d.sy; if (go && stay < -14) ty = -9;
    if (d.mode === 'swim') { if (d.t < 0 && !deep && stay > -10) { const leap = r() < (far ? 0.75 : 0.42); d.mode = leap ? 'dip' : 'breathe'; d.t = leap ? 0.75 : 1.15; } }
    else if (d.mode === 'breathe') { ty = surf + 0.02; if (d.y > surf - 0.2 && !d.blew) { d.blew = true; if (dp < 130) voice('dolphinBlow', d, 0.35, 16); for (let i = 0; i < 5; i++) spray.emit(d.x + Math.sin(d.h) * 0.6, d.y + 0.2, d.z - Math.cos(d.h) * 0.6, d.vx * 0.8 + rnd(-0.3, 0.3), rnd(1.4, 2.4), d.vz * 0.8 + rnd(-0.3, 0.3), 0.1, 0.55, 0.9, 0.08, 0.3); } if (d.t < 0) { d.mode = 'swim'; d.t = rnd(1.6, 5); d.blew = false; } }
    else if (d.mode === 'dip') { ty = surf - 1.7; if (d.t < 0) { d.mode = 'rise'; d.up = rnd(4.1, 5.6); } }
    if (d.mode === 'rise') { d.vy += (d.up - d.vy) * (1 - Math.exp(-dt * 7)); if (d.y > surf - 0.05) { d.mode = 'air'; d.vy = Math.max(d.vy, d.up * 0.92); splash(d, 0.65, surf, 7); } }
    else if (air) { d.vy -= 9.81 * dt; if (r() < dt * 16) spray.emit(d.x, d.y - 0.1, d.z, d.vx * 0.8, d.vy * 0.4, d.vz * 0.8, 0.07, 0.5, 0.15, 0.2, 0.7); if (d.y < surf + 0.05 && d.vy < 0) { d.mode = 'swim'; d.t = rnd(2.5, 7); splash(d, 1, surf, 15); if (dp < 170) voice('dolphinSplash', d, 0.5, 26); } }
    else { const w = d.mode === 'dip' ? 3.2 : d.mode === 'breathe' ? 3 : deep ? 0.7 : 2.1; d.vy += (w * w * (ty - d.y) - 2 * w * d.vy) * dt; }
    d.y += d.vy * dt;
    // body: nose along the path, a roll into the turn, back arched in the air
    const yaw = Math.atan2(d.vx, -d.vz), dy = v > 0.5 ? wrapPi(yaw - d.h) : 0; d.h += dy * (1 - Math.exp(-dt * 5)); d.turn += (clamp(dy * 1.2, -0.5, 0.5) - d.turn) * (1 - Math.exp(-dt * 4)); d.roll += (clamp(dy * 2.4, -0.9, 0.9) + 0.12 * Math.sin(now * 0.7 + d.i * 2) - d.roll) * (1 - Math.exp(-dt * 3)); const pt = Math.atan2(d.vy, Math.max(v, 3)); d.bend += (clamp((pt - d.pitch) * -1.1, -0.35, 0.35) + (air ? -0.32 : 0) - d.bend) * (1 - Math.exp(-dt * 7)); d.pitch += (pt - d.pitch) * (1 - Math.exp(-dt * 9));
    const drive = air ? 0.25 : clamp(0.35 + len(ax, az) * 0.14 + (d.mode === 'rise' ? 0.7 : 0) + 0.35 * Math.max(0, Math.sin(now * 0.5 + d.i * 1.9)), 0.2, 1.1); d.amp += (0.24 * drive - d.amp) * (1 - Math.exp(-dt * 3)); d.ph += TAU * (0.8 + 0.17 * v) * (0.6 + 0.5 * drive) * dt; // near the bow the wave pushes them: they hardly beat
  }

  // ---------------------------------------------------------------- a whale far off
  function spout(dt, w, sub) {
    const p = w.player; if (!whale) { if ((whaleNext -= dt) > 0 || (w.alert || 0) >= 2 || waves.hs > 2.6 || p.depth > 14 || now < fear) return; const a = p.heading + rnd(0.3, 1.5) * (r() < 0.5 ? -1 : 1), d = rnd(800, 1500); whale = { x: p.x + Math.sin(a) * d, z: p.z - Math.cos(a) * d, h: a + 1.4, t: 0.5, n: 0, roll: -1, left: 3 + Math.floor(r() * 3) }; }
    const k = whale; k.t -= dt; k.x += Math.sin(k.h) * 2.2 * dt; k.z -= Math.cos(k.h) * 2.2 * dt; if (k.roll >= 0) { k.roll += dt / 7; if (k.roll > 1) k.roll = -1; }
    if (k.t < 0) { if (k.left-- <= 0 || now < fear) { whale = null; whaleNext = rnd(420, 800); return; } k.t = rnd(13, 19); k.roll = 0; k.blow = 0.9; k.n++; voice('whaleBlow', { x: k.x, y: 2, z: k.z }, 0.7, 260);
      if (k.n === 1 && p.depth < 1 && !(w.aircraft || []).length) { sub?.crew?.say('point', { x: k.x, y: 2, z: k.z }); if (!told) { told = true; k.tell = 7; bus?.emit('message', { text: 'Smoke on the horizon! One ship ...', kind: 'info', speaker: 'Lookout' }); } } }
    if (k.tell > 0 && (k.tell -= dt) <= 0) bus?.emit('message', { text: 'No. It is only a whale.', kind: 'info', speaker: 'Lookout' });
    if (k.blow > 0) { k.blow -= dt; const s = waves.heightAt(k.x, k.z); for (let i = 0; i < 2; i++) spray.emit(k.x + rnd(-0.3, 0.3), s + 1, k.z + rnd(-0.3, 0.3), wind.x * 0.3 + rnd(-0.8, 0.8), rnd(9, 13) * (0.5 + k.blow * 0.6), wind.z * 0.3 + rnd(-0.8, 0.8), rnd(0.6, 1.1), rnd(2.2, 3.4), 1.5, 0.12, 0.5); }
  }

  const put = (mesh, arr, n, x, y, z, yaw, pitch, roll, s, a, b, c, d) => { M.compose(P.set(x, y, z), q.setFromEuler(e.set(pitch, -yaw, -roll)), S.setScalar(s)); mesh.setMatrixAt(n, M); arr[n * 4] = a; arr[n * 4 + 1] = b; arr[n * 4 + 2] = c; arr[n * 4 + 3] = d; };
  const show = (mesh, n) => { mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.iW.needsUpdate = true; } };
  return {
    group, get flock() { return flock; }, get school() { return school; }, get whale() { return whale; },
    reset() { key = null; flock = []; school = []; whale = null; birds.count = pod.count = 0; birds.visible = pod.visible = ghost.visible = false; },
    /** for tests and pictures: 'dolphins' or 'whale' come now */
    call(kind) { if (kind === 'whale') whaleNext = 0; else next = 0; },
    update(dt, w, sub, view) {
      if (key !== env.name) settle(w); boat = w.player; if (!home || view?.mode === 'menu') { show(birds, 0); show(pod, 0); spray.mesh.visible = ghost.visible = false; return; } if (dt <= 0) return;
      const p = w.player, sh = Math.sin(p.heading), ch = Math.cos(p.heading), L = sub?.layout?.length || 67, wd = waves.windDir || 0; wind.nx = Math.sin(wd); wind.nz = -Math.cos(wd); wind.u = Math.min(9, 3 + 2.2 * (waves.hs || 0)); wind.x = wind.nx * wind.u; wind.z = wind.nz * wind.u;
      const calm = home.dolphin !== undefined && (w.alert || 0) < 2 && now > fear && (waves.hs || 0) < 2.6 && !p.destroyed; if (!school.length) { if (calm && (next -= dt) < 0 && (p.depth < 1.2 ? p.speed >= 3 : p.depth > 9 && p.depth < 40)) { arrive(p, home.near && now < 5 ? 48 : 230); sub?.crew?.say('look', { x: school[0].x, y: 0, z: school[0].z }); } } else { stay -= dt; if ((w.alert || 0) >= 2 || (p.depth < 1.2 && p.speed < 2)) stay = Math.min(stay, 0); if (stay < -26) { school = []; next = rnd(240, 480); } }
      const n = Math.min(12, Math.ceil(dt / 0.034)), h = dt / n; for (let k = 0; k < n; k++) { now += h; for (const b of flock) bird(b, h, p, sh, ch); for (const d of school) swim(d, h, p, sh, ch, L); } if (home.whale) spout(dt, w, sub); spray.update(dt, wind.x * 0.25, wind.z * 0.25);
      const dry = env.uniforms.uCamUnder.value < 0.5, c = camera.position; let nb = 0, nd = 0; if (view?.mode !== 'control') {
        if (dry) for (const b of flock) { if (len(b.x - c.x, b.z - c.z) > 800) continue; put(birds, bw, nb++, b.x, b.y + (b.lift || 0) * K.span, b.z, b.h, b.pitch, b.bank, K.span / 1.4 * b.size, b.ang, b.hand, b.fold, b.sweep); }
        for (const d of school) { if (nd > 5 || len(d.x - c.x, d.z - c.z) > 700 || stay < -22) continue; dk[nd * 4] = home.dolphin; dk[nd * 4 + 1] = d.surf; put(pod, dw, nd++, d.x, d.y, d.z, d.h, d.pitch, d.roll, d.size, d.ph, d.amp, d.bend, d.turn); }
        if (whale && whale.roll >= 0 && dry) { const k = whale, u = k.roll * 2 - 1; dk[nd * 4] = 2; dk[nd * 4 + 1] = -99; put(pod, dw, nd++, k.x, waves.heightAt(k.x, k.z) - 1.75 + 1.25 * (1 - u * u), k.z, k.h, -u * 0.13, 0, 7.6, 0, 0, -0.12, 0); } }
      show(birds, nb); show(pod, nd); ghost.count = nd; ghost.visible = nd > 0 && dry && school.length > 0; if (nd) { dg.attributes.iK.needsUpdate = true; uG.uHalf.value = L / 2; if (sub) uG.uBoat.value.copy(sub.group.matrixWorld).invert(); } if (view?.mode === 'control') spray.mesh.visible = false;
    },
    dispose() { off.forEach((f) => f?.()); bg.dispose(); dg.dispose(); birds.material.dispose(); pod.material.dispose(); ghost.material.dispose(); birds.dispose(); pod.dispose(); ghost.dispose(); spray.dispose(); group.removeFromParent(); },
  };
}
