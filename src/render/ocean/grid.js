import * as THREE from 'three';
import { TAU, wrapPi } from '../../core/math.js';
// Camera-following polar wedge: columns sit at fixed world angles (so a rotating view never makes them swim), rows are log-spaced in distance.
// The wedge narrows with the field of view, so a 6 degree periscope still gets metre-sized cells at 1 km.
export function makeGrid(rows, cols) {
  const g = new THREE.BufferGeometry(), p = new Float32Array((rows + 1) * (cols + 1) * 3), idx = new Uint32Array(rows * cols * 6);
  for (let i = 0, k = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { p[k++] = j - cols / 2; p[k++] = i / rows; p[k++] = i; }
  for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
const v = new THREE.Vector3(), f = new THREE.Vector3(), c0 = new THREE.Vector3();
/** visible azimuth range and nearest visible distance on the sea for a camera. out = {az, half, rMin, h} */
export function viewWedge(cam, hs, out) {
  const e = cam.matrixWorld.elements; c0.set(e[12], e[13], e[14]); f.set(-e[8], -e[9], -e[10]).normalize();
  const under = c0.y < 0, az = Math.atan2(f.x, -f.z); let half = 0, down = 0, minDot = 1;
  for (let i = 0; i < 9; i++) { // corners, edge middles, centre
    v.set((i % 3) - 1, Math.floor(i / 3) - 1, 0.5).applyMatrix4(cam.projectionMatrixInverse).transformDirection(cam.matrixWorld);
    minDot = Math.min(minDot, v.dot(f)); down = Math.max(down, Math.abs(v.y) > 1e-4 && (under || Math.abs(c0.y) < hs * 2 ? true : v.y < 0) ? Math.asin(Math.min(1, Math.abs(v.y))) : 0);
    half = Math.max(half, Math.abs(wrapPi(Math.atan2(v.x, -v.z) - az)));
  }
  if (Math.abs(f.y) > Math.min(minDot, 0.94)) { half = Math.PI; down = Math.PI / 2; }
  const h = Math.max(0.25, Math.abs(c0.y) - hs * 0.9), rm = down > 1.5 ? 0 : h / Math.tan(Math.max(down, 0.002));
  out.az = az; out.half = Math.min(Math.PI, half * 1.05 + 0.01); out.rMin = Math.min(400, Math.max(0.06, rm * 0.65 - hs)); out.x = c0.x; out.y = c0.y; out.z = c0.z; return out;
}
/** pick a column step from a fixed ladder so that zooming does not make the columns crawl */
export function columnStep(half, cols) { if (half > 2.6) return TAU / cols; const need = 2 * half / (cols - 2); return TAU / cols / Math.max(1, Math.floor(TAU / cols / need * 4) / 4); }
