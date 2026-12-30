export const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Volumetric pass, rendered small and accumulated over time. Output is premultiplied. */
export const CLOUD = /* glsl */ `
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 outColor;
uniform sampler3D uNoise;
uniform sampler2D uHistory;
uniform vec2 uRes;      // css px
uniform vec3 uFrame;    // cx, horizon (from bottom), unit px
uniform vec2 uPointer;
uniform vec3 uCover;    // low, mid, high
uniform vec4 uMood;     // storm, fog, night, golden
uniform vec2 uDrift;    // accumulated wind travel, slow evolution
uniform vec3 uLight;    // direction to the light
uniform float uFlash, uFrameIndex, uBlend;
uniform int uSteps;

const vec3 BMIN = vec3(-2.6, -1.0, -1.4);
const vec3 BMAX = vec3( 2.6,  1.5, 1.4);

float sat(float v) { return clamp(v, 0.0, 1.0); }

float density(vec3 p, bool fine) {
  // textureLod, not texture: implicit gradients are undefined inside the march loop, and D3D rejects them.
  vec3 q = p; q.x -= uDrift.x; q.z += uDrift.y;
  // The specimen dissolves toward its rim instead of ending at a wall.
  float r = length(vec2(p.x / 2.55, p.z / 1.35));
  float rim = 1.0 - smoothstep(0.42, 1.0, r);
  float total = 0.0;

  // Low cloud: cumulus when broken, a flat stratus deck when overcast.
  if (uCover.x > 0.02 && p.y < 1.0) {
    float deck = smoothstep(0.75, 1.0, uCover.x);
    // Cloud tops rise and fall with a slow second field, so even an overcast deck has towers.
    float tower = textureLod(uNoise, vec3(q.x * 0.19, 0.62, q.z * 0.23), 0.0).r;
    float h = (p.y + 0.5 - 0.1 * (1.0 - deck) * (tower - 0.5)) / (mix(1.5, 1.45, deck) * (0.62 + 0.72 * tower));
    if (h > 0.0 && h < 1.0) {
      float profile = smoothstep(0.0, 0.14, h) * pow(1.0 - h, mix(1.0, 0.8, deck));
      float n = textureLod(uNoise, q * 0.27 + vec3(0.1, 0.35, 0.2), 0.0).r;
      float cov = mix(0.62, 0.88, uCover.x) * (0.35 + 0.65 * rim) * step(0.001, rim);
      // Height scales the noise itself, not the threshold, so billows end at different heights and never in a flat lid.
      float d = n * profile - (1.0 - cov);
      total += sat(d * 3.4);
    }
  }
  // Mid cloud: a thinner sheet broken into rolls.
  if (uCover.y > 0.02) {
    float h = 1.0 - abs(p.y - 0.88) / 0.2;
    if (h > 0.0) {
      float n = textureLod(uNoise, q * vec3(0.42, 0.6, 0.55) + vec3(0.5, 0.1, 0.7), 0.0).r;
      float d = n - (1.0 - mix(0.42, 0.98, uCover.y) * rim * smoothstep(0.0, 0.6, h));
      total += sat(d * 1.7) * 0.8;
    }
  }
  // High cloud: ice, combed out by the wind.
  if (uCover.z > 0.02) {
    float h = 1.0 - abs(p.y - 1.3 - p.x * 0.03) / 0.14;
    if (h > 0.0) {
      float n = textureLod(uNoise, vec3(q.x * 0.16, p.y * 0.8 + q.x * 0.06, q.z * 0.62) + vec3(0.8, 0.4, 0.3), 0.0).r;
      float d = n - (1.0 - mix(0.42, 0.92, uCover.z) * rim * smoothstep(0.0, 0.8, h));
      total += sat(d) * 0.42;
    }
  }
  if (fine && total > 0.0) {
    float e = textureLod(uNoise, q * 1.15 + vec3(0.0, uDrift.y * 0.5, 0.0), 0.0).g;
    e = e * 0.62 + 0.38 * textureLod(uNoise, q * 2.7 - vec3(0.0, uDrift.y, 0.0), 0.0).g;
    total = sat(total - (1.0 - e) * 0.46 * (1.0 - sat(total * 1.1)));
  }
  // Fog clings to the horizon.
  if (uMood.y > 0.01) {
    float n = textureLod(uNoise, q * vec3(0.3, 0.5, 0.3), 0.0).r;
    total += uMood.y * exp(-(p.y + 1.0) * 2.4) * (0.2 + n) * 0.085 * rim;
  }
  return total;
}

float phase(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }

float toLight(vec3 p) {
  float s = 0.075, sum = 0.0;
  for (int i = 0; i < 5; i++) { p += uLight * s; sum += density(p, false) * s; s *= 1.55; }
  return sum;
}

void main() {
  vec2 px = vUv * uRes;
  vec3 target = vec3((px.x - uFrame.x) / uFrame.z, (px.y - uFrame.y) / uFrame.z - 1.0, 0.0);
  vec3 ro = vec3(uPointer.x * 0.9, uPointer.y * 0.45, 8.0);
  vec3 rd = normalize(target - ro);

  vec3 a = (BMIN - ro) / rd, b = (BMAX - ro) / rd;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), lo.z), t1 = min(min(hi.x, hi.y), hi.z);
  vec4 result = vec4(0.0);

  if (t1 > t0 && target.y > -1.02) {
    // Interleaved gradient noise, moved every frame: banding becomes grain, and history averages the grain away.
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrameIndex, vec2(0.06711056, 0.00583715))));
    float dt = (t1 - t0) / float(uSteps);
    float t = t0 + dt * jitter;
    float cosT = dot(rd, uLight);
    float ph = mix(phase(cosT, 0.55), phase(cosT, -0.25), 0.55) * 0.62 + 0.38;

    float storm = uMood.x, night = uMood.z, golden = uMood.w * (1.0 - night);
    vec3 sunCol = mix(vec3(1.02, 0.995, 0.95), vec3(1.12, 0.74, 0.44), golden * 0.85);
    sunCol = mix(sunCol, vec3(0.42, 0.425, 0.44), night) * (1.0 - storm * 0.45);
    vec3 skyTop = mix(vec3(0.72, 0.735, 0.75), vec3(0.17, 0.176, 0.186), night) * (1.0 - storm * 0.28);
    vec3 skyLow = mix(vec3(0.46, 0.465, 0.47), vec3(0.085, 0.087, 0.092), night) * (1.0 - storm * 0.36);
    float sigma = 9.0 + storm * 5.0;

    float T = 1.0; vec3 L = vec3(0.0);
    for (int i = 0; i < 52; i++) {
      if (i >= uSteps || T < 0.015) break;
      vec3 p = ro + rd * t;
      float d = density(p, true);
      if (d > 0.004) {
        float od = toLight(p) * sigma;
        // Two-term Beer: the second term stands in for multiple scattering in thick cloud.
        float beer = max(exp(-od), 0.38 * exp(-od * 0.22));
        float powder = 1.0 - 0.55 * exp(-d * 7.0);
        vec3 amb = mix(skyLow, skyTop, sat((p.y + 0.55) / 1.3));
        vec3 S = sunCol * beer * ph * powder * 0.92 + amb * 0.62;
        S += uFlash * vec3(0.95, 0.95, 1.0) * exp(-3.5 * length(p - vec3(0.35, 0.0, -0.3)));
        float ext = exp(-d * sigma * dt);
        L += T * S * (1.0 - ext);
        T *= ext;
      }
      t += dt;
    }
    if (T < 0.015) T = 0.0;
    float horizonFade = smoothstep(-1.02, -0.97, target.y);
    result = vec4(L, 1.0 - T) * horizonFade;
  }
  outColor = mix(texture(uHistory, vUv), result, uBlend);
}`;

/** Full-resolution pass: stars, sun and moon behind the cloud buffer. */
export const COMPOSITE = /* glsl */ `
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uCloud;
uniform sampler3D uNoise;
uniform vec2 uRes, uPointer, uSun, uMoon;
uniform vec3 uFrame;
uniform float uPhase, uNight, uGolden, uVeil, uHemisphere;

float sat(float v) { return clamp(v, 0.0, 1.0); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 over(vec4 a, vec4 b) { return a + b * (1.0 - a.a); }

void main() {
  vec2 px = vUv * uRes;
  vec2 p = vec2((px.x - uFrame.x) / uFrame.z, (px.y - uFrame.y) / uFrame.z - 1.0);
  vec2 far = p + uPointer * 0.07;                 // distant bodies barely move
  float aa = 1.5 / uFrame.z;
  float ground = smoothstep(-1.0 - aa * 0.5, -1.0 + aa * 0.5, p.y);
  vec4 bg = vec4(0.0);

  if (uNight > 0.01) {
    vec2 g = far * 9.0, id = floor(g);
    float h = hash(id);
    vec2 c = vec2(hash(id + 3.1), hash(id + 7.7)) * 0.7 + 0.15;
    float mag = pow(hash(id + 11.3), 5.0);
    float star = smoothstep(0.045 + mag * 0.05, 0.0, length(fract(g) - c)) * step(0.6, h) * (0.3 + mag);
    float field = smoothstep(2.9, 1.0, length(p * vec2(0.95, 1.1))) * smoothstep(-1.0, -0.3, p.y);
    float a = star * field * uNight * (1.0 - uVeil);
    bg = vec4(vec3(0.93, 0.92, 0.88) * a, a);
  }

  // Sun: a lit photosphere with limb darkening, reddened as its light crosses more air.
  float clearSun = 1.0 - pow(uVeil, 2.5) * 0.97;
  if (uSun.y > -1.6 && uNight < 0.99) {
    float R = 0.46;
    float d = length(far - uSun);
    vec3 core = mix(vec3(0.995, 0.80, 0.44), vec3(0.965, 0.55, 0.24), uGolden);
    vec3 limb = mix(vec3(0.93, 0.58, 0.19), vec3(0.83, 0.33, 0.12), uGolden);
    float mu = sqrt(max(0.0, 1.0 - (d * d) / (R * R)));
    vec3 n = vec3((far - uSun) / R, mu);
    float grain = texture(uNoise, n * 0.55 + 0.2).g * 0.6 + texture(uNoise, n * 1.4).g * 0.4;
    vec3 col = mix(limb, core, pow(mu, 0.62)) * (0.95 + 0.09 * grain);
    float disc = smoothstep(R + aa, R - aa, d);
    // Aureole: forward scattering by haze, strongest close to the limb.
    float glow = (0.30 * exp(-max(0.0, d - R) * 3.4) + 0.10 * exp(-max(0.0, d - R) * 1.1)) * (0.75 + 0.5 * uGolden);
    glow *= smoothstep(2.4, 0.9, d);
    float a = max(disc, glow) * clearSun * (1.0 - uNight);
    vec3 c = mix(mix(vec3(0.97, 0.79, 0.50), vec3(0.93, 0.56, 0.30), uGolden), col, disc);
    bg = over(vec4(c * a, a), bg);
  }

  // Moon: true phase, lit as a sphere.
  if (uMoon.y > -1.5 && uNight > 0.01) {
    float R = 0.36;
    vec2 m = (far - uMoon) / R;
    float r2 = dot(m, m);
    if (r2 < 1.06) {
      vec3 n = vec3(m, sqrt(max(0.0, 1.0 - r2)));
      float ph = uPhase * 6.2831853;
      vec3 l = vec3(sin(ph) * uHemisphere, 0.0, -cos(ph));
      float lit = smoothstep(-0.03, 0.22, dot(n, l));
      float maria = smoothstep(0.35, 0.7, texture(uNoise, n * 0.21 + vec3(0.3, 0.1, 0.6)).r);
      float rough = texture(uNoise, n * 0.8).g;
      vec3 albedo = vec3(0.90, 0.89, 0.86) * (0.62 + 0.30 * maria + 0.16 * rough);
      float disc = smoothstep(1.0 + aa / R, 1.0 - aa / R, sqrt(r2));
      float a = disc * uNight * (1.0 - pow(uVeil, 2.0) * 0.94);
      bg = over(vec4((albedo * lit + 0.105) * a, a), bg);
    }
  }
  bg *= ground;
  vec4 cloud = texture(uCloud, vUv);
  outColor = over(cloud, bg);
  // Half a code value of noise hides 8-bit banding in the aureole.
  outColor += (hash(gl_FragCoord.xy * 0.013) - 0.5) * (1.6 / 255.0) * step(0.002, outColor.a);
}`;

/** Precipitation: instanced quads placed in the same camera space as the volume. */
export const FALL_VERT = /* glsl */ `
in vec3 position;
in vec4 aSeed;
uniform vec2 uRes, uPointer;
uniform vec3 uFrame;
uniform float uTime, uAmount, uSlant, uSnow;
out vec2 vQ; out float vA; out float vY;
void main() {
  float z = aSeed.z * 2.0 - 1.0;
  float speed = mix(2.3, 0.26, uSnow) * (0.8 + 0.4 * aSeed.w);
  float t = fract(aSeed.y + uTime * speed / 0.95);
  float top = mix(-0.2, -0.42, uSnow), span = 1.02 + top;
  float y = top - t * span;
  float x = (aSeed.x * 2.0 - 1.0) * 1.75 * sqrt(1.0 - z * z * 0.7);
  x += uSlant * t * span + uSnow * sin(uTime * 0.7 + aSeed.w * 40.0) * 0.06;
  float persp = 8.0 / (8.0 - z);
  vec2 c = (vec2(x, y) - uPointer * vec2(0.9, 0.45) * z / 8.0) * persp;
  vec2 dir = normalize(vec2(uSlant, -1.0)), nor = vec2(-dir.y, dir.x);
  float len = mix(0.055 + 0.075 * aSeed.w, 0.006 + 0.013 * aSeed.x * aSeed.w, uSnow);
  float wid = mix(0.0042, 0.006 + 0.013 * aSeed.x * aSeed.w, uSnow);
  vec2 q = position.xy * 2.0;
  vec2 s = c + dir * q.y * len + nor * q.x * wid;
  vec2 px = vec2(uFrame.x, uFrame.y) + vec2(s.x, s.y + 1.0) * uFrame.z;
  vQ = q; vY = s.y;
  float on = step(aSeed.w * 0.97 + 0.02, uAmount);
  float edge = 1.0 - smoothstep(0.7, 1.0, abs(x - uSlant * t * span) / 1.75);
  vA = on * edge * smoothstep(0.0, 0.16, t) * smoothstep(1.0, 0.93, t) * (0.45 + 0.55 * (z * 0.5 + 0.5));
  gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;
export const FALL_FRAG = /* glsl */ `
precision highp float;
in vec2 vQ; in float vA; in float vY;
out vec4 outColor;
uniform float uSnow; uniform vec3 uInk;
void main() {
  float streak = (1.0 - abs(vQ.x)) * smoothstep(-1.0, 0.9, vQ.y) * smoothstep(1.0, 0.85, vQ.y);
  float flake = smoothstep(1.0, 0.25, length(vQ));
  float a = mix(streak, flake, uSnow) * vA * 0.85;
  a *= step(-1.0, vY);
  outColor = vec4(uInk * a, a);
}`;
