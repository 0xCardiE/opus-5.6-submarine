// Bilge water: stays level while the boat tilts, mirrors the room (half-res planar reflection) and ripples from drips, leaks and shocks.
// Mirror camera with oblique near plane as in three.js examples/jsm/objects/Reflector.js (MIT).
import * as THREE from 'three';
import { ROOM_GLSL } from './material.js';
export function createWater(U, quality) {
  const rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 0 }), cam = new THREE.PerspectiveCamera(), tm = new THREE.Matrix4();
  const u = { ...U, tR: { value: rt.texture }, uTM: { value: tm }, uSlosh: { value: 0 }, uLeak: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, vertexShader: 'varying vec3 vW; varying vec4 vR; uniform mat4 uTM; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=uTM*w; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`${ROOM_GLSL} varying vec3 vW; varying vec4 vR; uniform sampler2D tR; uniform float uSlosh; uniform vec4 uLeak[4];
    vec2 grad(vec2 p){ vec2 a=texture2D(uNoise,p*.33+uT*vec2(.021,.013)).yz*2.-1., b=texture2D(uNoise,p.yx*.61-uT*vec2(.017,.026)).yz*2.-1.; return a+b.yx*.8; }
    void main(){ vec2 g=grad(vW.xz)*(.22+uSlosh*.9);
      for(int i=0;i<4;i++){ vec2 q=vW.xz-uLeak[i].xy; float r=length(q)+1e-3, a=uLeak[i].z*exp(-r*2.6); g+=q/r*sin(r*46.-uT*17.+float(i))*a*.9; }
      // rare drip rings
      for(int i=0;i<3;i++){ float tt=uT*.55+float(i)*.37, k=floor(tt), f=fract(tt); vec2 c=vec2(fract(sin(k*12.9+float(i)*7.)*43758.5)*2.4-1.2,fract(sin(k*78.2+float(i)*3.)*2358.5)*4.-2.8); vec2 q=vW.xz-c; float r=length(q)+1e-3; g+=q/r*sin((r-f*.9)*60.)*exp(-pow((r-f*.9)*9.,2.))*(1.-f)*.55; }
      vec3 n=normalize(uUp+vec3(-g.x,0.,-g.y)*.16), v=normalize(cameraPosition-vW); float nv=max(dot(n,v),0.); float F=.03+.97*pow(1.-nv,5.);
      vec2 uv=vR.xy/vR.w+vec2(-g.x,g.y)*.035; vec3 refl=texture2D(tR,uv).rgb;
      vec3 spec=vec3(0.), dif=vec3(0.); vec3 r=reflect(-v,n);
      for(int i=0;i<${4};i++){ vec3 l=uLPos[i].xyz-vW; float d=length(l); l/=d; vec3 c=uLCol[i]/(d*d+.05); spec+=c*pow(max(dot(r,l),0.),260.)*9.; dif+=c*max(dot(n,l),0.); }
      { vec3 l=uSpPos-vW; float d=length(l); l/=d; float w=smoothstep(uSpCos.x,uSpCos.y,dot(-l,uSpDir)); vec3 c=uSpCol*w/(d*d+.05); spec+=c*pow(max(dot(r,l),0.),260.)*9.; dif+=c*max(dot(n,l),0.); }
      float oil=texture2D(uNoise,vW.xz*.45+uT*.004).r; vec3 body=(dif*.022+uAmb*.02)*mix(vec3(.55,.75,.62),vec3(.5,.42,.25),smoothstep(.45,.6,oil));
      vec3 ro=.5+.5*cos(6.283*(oil*5.+nv+vec3(0.,.33,.67))); refl*=mix(vec3(1.),.7+.5*ro,.30*smoothstep(.48,.62,oil));
      vec3 col=body+refl*F*1.25+spec*F; float al=clamp(.62+F*.5,0.,.96);
      gl_FragColor=vec4(roomHaze(col,vW,gl_FragCoord.xy),al); }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.4).rotateX(-Math.PI / 2), mat); mesh.renderOrder = 5; mesh.visible = false; mesh.frustumCulled = false;
  const N = new THREE.Vector3(), P = new THREE.Vector3(), V = new THREE.Vector3(), L = new THREE.Vector3(), Tg = new THREE.Vector3(), plane = new THREE.Plane(), cp = new THREE.Vector4(), q = new THREE.Vector4(), rot = new THREE.Matrix4(), sz = new THREE.Vector2(), vp = new THREE.Vector4(); let busy = false;
  mesh.onBeforeRender = (r, scene, camera) => { if (busy || camera.isOrthographicCamera) return; P.setFromMatrixPosition(mesh.matrixWorld); const C = V.setFromMatrixPosition(camera.matrixWorld).clone(); rot.extractRotation(mesh.matrixWorld); N.set(0, 1, 0).applyMatrix4(rot); V.subVectors(P, C); if (V.dot(N) > 0) return;
    V.reflect(N).negate().add(P); rot.extractRotation(camera.matrixWorld); L.set(0, 0, -1).applyMatrix4(rot).add(C); Tg.subVectors(P, L).reflect(N).negate().add(P); cam.position.copy(V); cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(N); cam.lookAt(Tg); cam.far = camera.far; cam.near = camera.near; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(N, P).applyMatrix4(cam.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const pm = cam.projectionMatrix, e = pm.elements; q.x = (Math.sign(cp.x) + e[8]) / e[0]; q.y = (Math.sign(cp.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; cam.projectionMatrixInverse.copy(pm).invert();
    r.getDrawingBufferSize(sz); const k = quality === 'low' ? 0.25 : 0.5, w = Math.max(8, (sz.x * k) | 0), h = Math.max(8, (sz.y * k) | 0); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const cur = r.getRenderTarget(), sa = r.shadowMap.autoUpdate; busy = true; mesh.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = sa; r.setRenderTarget(cur); mesh.visible = true; busy = false; };
  return { mesh, u, dispose() { rt.dispose(); mat.dispose(); mesh.geometry.dispose(); } };
}
