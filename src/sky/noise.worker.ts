/**
 * Builds the tileable 64³ noise volume off the main thread.
 *   R: Perlin-Worley - billowy cloud mass
 *   G: high-frequency Worley fBm - erodes the edges into wisps
 */
const N = 64;

function hash(x: number, y: number, z: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const mod = (a: number, n: number) => ((a % n) + n) % n;

function worley(freq: number, seed: number) {
  const pts = new Float32Array(freq ** 3 * 3);
  for (let z = 0, i = 0; z < freq; z++) for (let y = 0; y < freq; y++) for (let x = 0; x < freq; x++)
    for (let c = 0; c < 3; c++) pts[i++] = hash(x, y, z, seed + c * 17);
  return (u: number, v: number, w: number) => {
    const x = u * freq, y = v * freq, z = w * freq;
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let best = 9;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = 3 * (mod(ix + dx, freq) + freq * (mod(iy + dy, freq) + freq * mod(iz + dz, freq)));
      const a = ix + dx + pts[k] - x, b = iy + dy + pts[k + 1] - y, c = iz + dz + pts[k + 2] - z;
      const d = a * a + b * b + c * c;
      if (d < best) best = d;
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
}

function perlin(freq: number, seed: number) {
  const grad = new Float32Array(freq ** 3 * 3);
  for (let z = 0, i = 0; z < freq; z++) for (let y = 0; y < freq; y++) for (let x = 0; x < freq; x++) {
    const t = hash(x, y, z, seed) * Math.PI * 2, c = hash(x, y, z, seed + 5) * 2 - 1, r = Math.sqrt(1 - c * c);
    grad[i++] = Math.cos(t) * r; grad[i++] = Math.sin(t) * r; grad[i++] = c;
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u: number, v: number, w: number) => {
    const x = u * freq, y = v * freq, z = w * freq;
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz, a = fade(fx), b = fade(fy), c = fade(fz);
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const dx = k & 1, dy = (k >> 1) & 1, dz = k >> 2;
      const g = 3 * (mod(ix + dx, freq) + freq * (mod(iy + dy, freq) + freq * mod(iz + dz, freq)));
      sum += (dx ? a : 1 - a) * (dy ? b : 1 - b) * (dz ? c : 1 - c) * (grad[g] * (fx - dx) + grad[g + 1] * (fy - dy) + grad[g + 2] * (fz - dz));
    }
    return sum;
  };
}

const p = [perlin(4, 1), perlin(8, 2), perlin(16, 3)];
const w = [worley(4, 11), worley(8, 12), worley(16, 13)];
const data = new Uint8Array(N ** 3 * 2);
for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N, t = z / N;
  const w1 = w[0](u, v, t), w2 = w[1](u, v, t), w3 = w[2](u, v, t);
  const pn = 0.5 + 0.5 * (p[0](u, v, t) + 0.5 * p[1](u, v, t) + 0.25 * p[2](u, v, t)) * 1.3;
  const wf = w1 * 0.625 + w2 * 0.25 + w3 * 0.125;
  // Dilate Perlin by Worley: Perlin's connectedness with Worley's cauliflower edges.
  const pw = wf + (1 - wf) * pn * 0.62;
  data[i++] = Math.max(0, Math.min(255, (pw - 0.3) * 1.45 * 255));
  data[i++] = Math.max(0, Math.min(255, (w2 * 0.6 + w3 * 0.4) * 255));
}
(self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ size: N, data }, [data.buffer]);
