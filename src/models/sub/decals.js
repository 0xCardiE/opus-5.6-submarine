// Painted tower markings (neutral, boat-specific): emblem and hull number on a canvas, wrapped on the tower plating.
import * as THREE from 'three';
export function markingTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.lineJoin = x.lineCap = 'round'; const W = '#d8d6cc', K = '#14171a';
  if (kind === 'bull') { // charging, snorting bull, head down to the left
    const blob = (p) => { x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) x.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); x.closePath(); x.fill(); };
    x.fillStyle = W; x.strokeStyle = W;
    blob([150, 196, 176, 128, 232, 134, 268, 140, 300, 172, 350, 188, 404, 176, 446, 184, 450, 226, 454, 268, 424, 292, 372, 300, 330, 282, 286, 282, 252, 300, 214, 330, 186, 316, 156, 300, 146, 262, 138, 226, 150, 196]); // hump, back, rump, tucked belly
    blob([170, 180, 128, 186, 104, 226, 84, 262, 62, 312, 54, 336, 74, 344, 98, 350, 116, 326, 140, 304, 176, 300, 210, 240, 170, 180]); // lowered head
    blob([166, 296, 150, 340, 116, 352, 96, 372, 108, 408, 88, 420, 96, 430, 128, 430, 130, 408, 132, 384, 160, 370, 204, 350, 212, 300, 190, 280, 166, 296]); blob([206, 296, 214, 344, 196, 372, 190, 400, 212, 428, 236, 432, 234, 420, 218, 396, 224, 380, 250, 340, 250, 290, 228, 280, 206, 296]); // fore legs
    blob([372, 276, 366, 316, 392, 344, 396, 380, 372, 418, 370, 430, 404, 428, 412, 400, 432, 372, 430, 350, 422, 330, 446, 262, 410, 250, 372, 276]); blob([410, 262, 416, 306, 452, 330, 466, 366, 456, 404, 464, 416, 488, 408, 482, 380, 492, 352, 478, 322, 456, 300, 452, 236, 430, 230, 410, 262]); // hind legs
    x.lineWidth = 9; x.beginPath(); x.moveTo(444, 196); x.bezierCurveTo(500, 190, 496, 120, 452, 104); x.stroke(); blob([458, 112, 424, 108, 414, 78, 446, 74, 466, 96, 464, 106, 458, 112]); // tail
    blob([128, 206, 88, 196, 72, 156, 66, 128, 78, 112, 80, 150, 104, 168, 128, 178, 146, 190, 138, 200, 128, 206]); blob([108, 226, 66, 230, 36, 204, 22, 184, 26, 168, 42, 194, 70, 200, 96, 202, 118, 206, 116, 218, 108, 226]); // horns
    x.strokeStyle = K; x.lineWidth = 6; x.beginPath(); x.moveTo(104, 250); x.lineTo(126, 258); x.moveTo(66, 318); x.lineTo(76, 324); x.moveTo(192, 208); x.quadraticCurveTo(214, 256, 184, 296); x.moveTo(378, 204); x.quadraticCurveTo(354, 244, 376, 284); x.stroke();
    x.strokeStyle = W; x.lineWidth = 7; for (const [a, b, r] of [[36, 356, 12], [16, 382, 9], [48, 384, 7]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); }
  } else if (kind === 'swordfish') { // laughing swordfish
    x.fillStyle = W; x.beginPath(); x.moveTo(6, 262); x.lineTo(168, 226); x.bezierCurveTo(230, 170, 330, 168, 402, 226); x.lineTo(486, 142); x.bezierCurveTo(470, 212, 470, 272, 492, 352); x.lineTo(402, 272); x.bezierCurveTo(350, 330, 240, 352, 176, 306); x.bezierCurveTo(160, 292, 158, 280, 162, 270); x.closePath(); x.fill(); x.beginPath(); x.moveTo(238, 188); x.bezierCurveTo(256, 128, 300, 104, 344, 108); x.bezierCurveTo(322, 140, 326, 168, 338, 192); x.fill();
    x.strokeStyle = K; x.lineWidth = 9; x.beginPath(); x.moveTo(166, 272); x.bezierCurveTo(196, 320, 240, 312, 256, 262); x.stroke(); x.beginPath(); x.arc(208, 232, 14, 0, 7); x.stroke(); x.fillStyle = K; x.beginPath(); x.arc(204, 234, 6, 0, 7); x.fill();
  } else if (kind === 'horseshoe') { x.strokeStyle = '#c8a24a'; x.lineWidth = 62; x.lineCap = 'butt'; x.beginPath(); x.moveTo(140, 120); x.bezierCurveTo(70, 300, 140, 420, 256, 420); x.bezierCurveTo(372, 420, 442, 300, 372, 120); x.stroke(); x.fillStyle = K; for (const [a, b] of [[118, 190], [116, 258], [142, 330], [394, 190], [396, 258], [370, 330]]) x.fillRect(a - 7, b - 9, 14, 18);
  } else if (kind) { x.fillStyle = W; x.font = 'bold 230px "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(kind), 256, 262, 480); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** patch on both sides of the tower outline O between s0..s1 (|s|) and y0..y1 */
export function markingGeometry(O, { s0, s1, y0, y1 }, mirror = true) {
  const P = [], N = [], U = [], I = [], n = 24, k = 4; for (const q of [-1, 1]) { const o = P.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) { const p = O(q * (s0 + (s1 - s0) * i / n), 0.007); P.push(p[0], y0 + (y1 - y0) * j / k, p[1]); N.push(p[2], 0, p[3]); U.push(mirror || q < 0 ? i / n : 1 - i / n, j / k); }
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = o + i * (k + 1) + j, b = a + k + 1; q > 0 ? I.push(a, a + 1, b, b, a + 1, b + 1) : I.push(a, b, a + 1, b, b + 1, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
