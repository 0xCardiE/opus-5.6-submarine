import * as THREE from 'three';
import { makeRng } from '../../core/math.js';
import { CLOUD_MAP_GLSL } from './clouds.js';
// Brightest stars, J2000 [RA hours, Dec deg, magnitude, B-V]. The rest of the sky is random with a galactic concentration.
const CAT = [[6.752,-16.72,-1.46,0],[6.399,-52.7,-.74,.15],[14.261,19.18,-.05,1.23],[18.616,38.78,.03,0],[5.278,46,.08,.8],[5.242,-8.2,.13,-.03],[7.655,5.22,.34,.42],[5.919,7.41,.5,1.85],[19.846,8.87,.76,.22],[4.599,16.51,.86,1.54],[13.42,-11.16,.97,-.23],[16.49,-26.43,1,1.83],[7.755,28.03,1.14,1],[22.961,-29.62,1.16,.09],[20.69,45.28,1.25,.09],[10.139,11.97,1.35,-.11],[7.577,31.89,1.58,.03],
 [5.418,6.35,1.64,-.22],[5.438,28.61,1.65,-.13],[5.603,-1.2,1.69,-.18],[5.679,-1.94,1.77,-.2],[5.533,-.3,2.23,-.2],[5.796,-9.67,2.06,-.17],
 [11.062,61.75,1.79,1.07],[11.031,56.38,2.37,0],[11.897,53.69,2.44,0],[12.257,57.03,3.31,.08],[12.9,55.96,1.77,-.02],[13.399,54.93,2.27,.02],[13.792,49.31,1.86,-.19],
 [2.53,89.26,1.98,.6],[14.845,74.16,2.08,1.47],[15.345,71.83,3.05,.05],[.675,56.54,2.23,1.17],[.153,59.15,2.27,.34],[.945,60.72,2.47,-.15],[1.43,60.24,2.68,.13],[1.907,63.67,3.38,-.15],
 [3.405,49.86,1.8,.48],[3.136,40.96,2.12,-.05],[.14,29.09,2.06,-.11],[1.162,35.62,2.05,1.58],[2.065,42.33,2.26,1.37],[23.079,15.21,2.49,-.04],[23.063,28.08,2.42,1.67],[.22,15.18,2.83,-.23],[2.12,23.46,2,1.15],[1.911,20.81,2.64,.13],
 [20.37,40.26,2.2,.68],[19.512,27.96,3.08,1.13],[20.77,33.97,2.46,1.03],[19.75,45.13,2.87,-.03],[17.582,12.56,2.07,.15],[15.578,26.71,2.23,-.02],[17.943,51.49,2.23,1.52],[10.333,19.84,2.28,1.13],[11.818,14.57,2.13,.09],[11.235,20.52,2.56,.12],[9.46,-8.66,1.98,1.44],[7.139,-26.39,1.84,.68],[6.977,-28.97,1.5,-.21],[6.378,-17.96,1.98,-.23],[7.401,-29.3,2.45,-.08],[5.992,44.95,1.9,.03],[5.992,37.21,2.62,-.08],
 [3.791,24.1,2.87,-.09],[3.763,24.11,3.7,-.11],[3.772,24.37,3.87,-.07],[3.755,23.95,4.18,-.06],[3.819,24.05,3.63,-.08],[3.747,24.47,4.3,-.1],[17.56,-37.1,1.63,-.22],[17.622,-43,1.87,.4],[16.005,-22.62,2.32,-.12],[16.836,-34.29,2.29,1.15],[18.403,-34.38,1.85,-.03],[18.921,-26.3,2.02,-.22],[.727,-17.99,2.02,1.02],[12.263,-17.54,2.59,-.11],[12.497,-16.52,2.95,-.05],[14.75,27.07,2.37,.97]];
export function createStars(ctx, cloudUniforms) {
  const r = makeRng(1939), N = ctx.quality === 'low' ? 3500 : 7000, pos = [], dat = [];
  const v = new THREE.Vector3(), pole = new THREE.Vector3(...eq(12.857, 27.13));
  function eq(ra, dec) { const a = ra * Math.PI / 12, d = dec * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)]; }
  const add = (p, m, bv) => { pos.push(p[0], p[1], p[2]); dat.push(m, bv, r() * 100); };
  for (const [ra, de, m, bv] of CAT) add(eq(ra, de), m, bv);
  while (pos.length / 3 < N) {
    v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); const l = v.length(); if (l > 1 || l < 0.05) continue; v.divideScalar(l);
    const g = Math.abs(v.dot(pole)); if (r() > 0.35 + 0.65 * Math.exp(-g * g * 22)) continue;
    add([v.x, v.y, v.z], 6.6 + Math.log10(r() * 0.985 + 0.015) * 2.1 - r() * 0.2, r() * 1.4 - 0.2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('dat', new THREE.Float32BufferAttribute(dat, 3));
  const uRot = { value: new THREE.Matrix3() }, uGain = { value: 1 }, uPx = { value: 1 };
  const m = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, // not flagged transparent: stays in the opaque queue behind everything
    uniforms: { ...ctx.env.uniforms, ...cloudUniforms, uRot, uGain, uPx },
    vertexShader: /* glsl */`attribute vec3 dat; uniform mat3 uRot; uniform float uGain,uPx,uTime,uNight,uCamUnder; uniform vec3 uMoonDir; uniform sampler2D uCloudB; varying vec3 vC;
      ${CLOUD_MAP_GLSL}
      void main(){ vec3 d=uRot*position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*d,1.); gl_Position=vec4(p.xy,p.w*.999,p.w);
        float am=1./(max(d.y,0.)+.06), f=pow(2.512,-dat.x)*exp(-.12*am)*smoothstep(.012,.12,d.y);
        vec4 c=texture2D(uCloudB,skCloudUv(d)); f*=pow(1.-c.a,3.)*(1.-c.b*.7);
        float tw=1.+(sin(uTime*(5.+dat.z*.07)+dat.z*7.)*sin(uTime*3.1+dat.z*13.))*clamp(am*.11,.08,.65);
        f*=tw*(1.-.75*smoothstep(.82,1.,dot(d,uMoonDir))*step(0.,uMoonDir.y));
        float b=f*uGain*9.*smoothstep(.45,1.,uNight)*(1.-uCamUnder);
        // energy above what one core can hold goes into a slightly bigger point
        float s=clamp(1.7+.55*log2(1.+b*1.4),1.7,5.); gl_PointSize=s*uPx; b=min(b,14.);
        vec3 col=mix(mix(vec3(.62,.76,1.),vec3(1.,.97,.92),smoothstep(-.2,.5,dat.y)),vec3(1.,.62,.36),smoothstep(.5,1.8,dat.y));
        vC=col*b; if(b<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; gl_FragColor=vec4(vC*exp(-r*2.6),1.); }',
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = -999; const size = new THREE.Vector2();
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4();
  return { points: pts, uRot,
    /** lat (rad), lst (local sidereal time, hours): real sky for the place and hour */
    setSky(lat, lst, gain) {
      // equatorial (y = pole, x = RA 0) -> hour angle -> tilt the pole down to the north horizon (-z) by the latitude
      M.makeRotationY(-lst * Math.PI / 12 - Math.PI / 2); M2.makeRotationX(-(Math.PI / 2 - lat)); M3.multiplyMatrices(M2, M); uRot.value.setFromMatrix4(M3); uGain.value = gain;
    },
    update() { uPx.value = Math.max(1, ctx.renderer.getDrawingBufferSize(size).y / 900); },
    dispose() { g.dispose(); m.dispose(); } };
}
