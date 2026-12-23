import * as THREE from 'three';
// Half-resolution planar reflection of the ships about y = 0. Mirror pose and oblique clip plane after three.js examples/jsm/objects/Reflector.js (MIT).
// Alpha marks ship pixels; the sky part of the reflection is analytic in the water shader, so sky domes and sprites are skipped here.
export class Mirror {
  constructor(ctx) {
    this.ctx = ctx; this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = true; this.matrix = new THREE.Matrix4(); this.n = 0; this.skip = [];
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    this.s = new THREE.Vector2(); this.pl = new THREE.Plane(); this.v4 = new THREE.Vector4(); this.q = new THREE.Vector4(); this.f = new THREE.Vector3(); this.up = new THREE.Vector3();
  }
  render(ocean) {
    const { renderer: r, scene, camera } = this.ctx, c = this.cam; r.getDrawingBufferSize(this.s); const w = Math.max(4, this.s.x >> 1), h = Math.max(4, this.s.y >> 1); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    if (this.n++ % 45 === 0) { this.skip.length = 0; scene.traverse((o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && (m.depthWrite === false || o.renderOrder < 0)) this.skip.push(o); }); this.skip.push(ocean); }
    const e = camera.matrixWorld.elements; c.position.set(e[12], -e[13], e[14]); this.f.set(-e[8], e[9], -e[10]).add(c.position); c.up.set(-e[4], e[5], -e[6]); c.up.set(e[4], -e[5], e[6]).negate(); c.lookAt(this.f); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.pl.setComponents(0, 1, 0, 0.15).applyMatrix4(c.matrixWorldInverse); const p = this.v4.set(this.pl.normal.x, this.pl.normal.y, this.pl.normal.z, this.pl.constant), P = c.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(p.x) + P[8]) / P[0], (Math.sign(p.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); p.multiplyScalar(2 / p.dot(q)); P[2] = p.x; P[6] = p.y; P[10] = p.z + 1; P[14] = p.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = this.skip.map((o) => o.visible); for (const o of this.skip) o.visible = false; const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt); r.render(scene, c);
    r.shadowMap.autoUpdate = sm; this.skip.forEach((o, i) => (o.visible = vis[i]));
  }
  dispose() { this.rt.dispose(); }
}
