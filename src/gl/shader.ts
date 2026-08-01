export const VERT = `#version 300 es
layout(location=0) in vec2 a_pos;
out vec2 v_uv;
void main(){
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

// Uniforms + the ink model itself, shared by the composite and separation passes.
const COMMON = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

#define MAXL 6

uniform sampler2D u_img;
uniform vec2 u_imgRes;
uniform int u_count;
uniform int u_only;      // -1 = print every drum; otherwise isolate this one
uniform vec3 u_paper;
uniform float u_paperTex;
uniform float u_bleed;
uniform float u_roller;
uniform float u_grain;
uniform float u_bright;
uniform float u_contrast;
uniform float u_sat;

uniform vec3 u_ink[MAXL];
uniform float u_density[MAXL];
uniform float u_lcon[MAXL];
uniform int u_sep[MAXL];
uniform int u_tex[MAXL];
uniform float u_scale[MAXL];
uniform float u_angle[MAXL];
uniform vec2 u_off[MAXL];
uniform float u_rot[MAXL];
uniform float u_seed[MAXL];

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
    mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 4; i++){ v += a * vnoise(p); p = p * 2.03 + 11.3; a *= 0.5; }
  return v;
}
vec2 rot2(vec2 p, float a){
  float s = sin(a), c = cos(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

vec3 adjust(vec3 c){
  c += u_bright;
  c = (c - 0.5) * u_contrast + 0.5;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, u_sat);
  return clamp(c, 0.0, 1.0);
}

float separate(vec3 c, int mode){
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  float k = 1.0 - max(c.r, max(c.g, c.b));
  float d = max(1.0 - k, 1e-4);
  if(mode == 0) return 1.0 - lum;
  if(mode == 1) return (1.0 - c.r - k) / d;
  if(mode == 2) return (1.0 - c.g - k) / d;
  if(mode == 3) return (1.0 - c.b - k) / d;
  if(mode == 4) return k;
  if(mode == 5) return clamp((c.r - (c.g + c.b) * 0.5) * 1.6, 0.0, 1.0);
  if(mode == 6) return clamp((c.g - (c.r + c.b) * 0.5) * 1.6, 0.0, 1.0);
  if(mode == 7) return clamp((c.b - (c.r + c.g) * 0.5) * 1.6, 0.0, 1.0);
  if(mode == 8) return smoothstep(0.65, 0.10, lum);
  if(mode == 9) return 1.0 - smoothstep(0.0, 0.45, abs(lum - 0.45));
  if(mode == 10) return smoothstep(0.35, 0.95, lum);
  return 1.0;
}

// How much ink this drum asks for at this point, before it meets a screen.
float coverage(int i, vec2 uv){
  vec3 c = adjust(texture(u_img, uv).rgb);
  float cov = separate(c, u_sep[i]);
  cov = clamp((cov - 0.5) * u_lcon[i] + 0.5, 0.0, 1.0);
  return clamp(cov * u_density[i], 0.0, 1.0);
}

// Lay the ink down through a screen. p is in image pixels (registered space).
float screenInk(float cov, vec2 p, int mode, float sc, float ang, float seed){
  cov = clamp(cov, 0.0, 1.0);
  // below this the stencil simply isn't burned — keeps highlights paper-clean
  float open = smoothstep(0.008, 0.06, cov);
  float gain = 1.0 + u_bleed * 0.35;         // dot gain: ink spreads
  float soft = mix(0.03, 0.22, u_bleed);      // edge softness: ink wicks into paper

  if(mode == 6){ // flat wash — still slightly mottled, riso can't do true flat
    float m = vnoise(p / 90.0 + seed) * 0.5 + vnoise(p / 14.0 + seed) * 0.5;
    return open * clamp(cov * gain * (0.92 + 0.16 * m), 0.0, 1.0);
  }
  if(mode == 3){ // halftone dot
    vec2 q = rot2(p, ang) / max(sc, 1.0);
    vec2 cell = floor(q) + 0.5;
    vec2 j = (vec2(hash12(cell + seed), hash12(cell + seed + 7.13)) - 0.5) * 0.24;
    float d = length(q - cell - j);
    float r = sqrt(cov) * 0.75 * gain;
    return open * smoothstep(r + soft, r - soft, d);
  }
  if(mode == 4){ // line screen
    vec2 q = rot2(p, ang) / max(sc, 1.0);
    float s = abs(fract(q.y + (hash12(vec2(floor(q.y), seed)) - 0.5) * 0.1) - 0.5) * 2.0;
    return open * smoothstep(cov * gain + soft, cov * gain - soft, s);
  }
  if(mode == 5){ // diffusion — coverage pushed around by cloudy noise
    float n = fbm(p / max(sc * 2.5, 2.0) + seed * 3.1);
    return open * smoothstep(0.5 - soft - 0.06, 0.5 + soft + 0.06, cov * gain + (n - 0.5) * 0.85);
  }

  // stochastic grains
  float n;
  if(mode == 0){        // fine — sharp per-speck
    n = hash12(floor(p / max(sc * 0.4, 1.0)) + floor(seed * 91.0));
  } else if(mode == 1){ // rough — chunkier clusters
    n = vnoise(p / max(sc, 1.0) + seed * 13.7) * 0.72 + hash12(floor(p / max(sc * 0.5, 1.0)) + seed) * 0.28;
  } else {              // dirty — clumpy blotches
    n = fbm(p / max(sc * 2.2, 2.0) + seed * 5.3) * 0.8 + hash12(floor(p / 2.0) + seed) * 0.2;
  }
  float g = mix(0.06, 0.3, u_bleed);
  return open * smoothstep(n - g, n + g, cov * gain);
}
`

// Composite pass — the proof on the press bed. With u_only >= 0 it prints a
// single drum on bare paper, which is what a proof separation is.
export const FRAG =
  COMMON +
  `
void main(){
  vec2 P = v_uv * u_imgRes;

  // --- paper stock ---
  float fib = fbm(vec2(P.x * 0.021, P.y * 0.13)) * 0.55 + fbm(vec2(P.x * 0.14, P.y * 0.018)) * 0.45;
  vec3 paper = u_paper * (1.0 - u_paperTex * 0.11 * (fib - 0.5) * 2.0);
  // stray flecks in the pulp
  float fleck = step(0.9965 - u_paperTex * 0.002, hash12(floor(P / 2.0) + 3.7));
  paper = mix(paper, paper * 0.78, fleck * u_paperTex);

  vec3 col = paper;

  // --- ink drums, printed one pass at a time ---
  for(int i = 0; i < MAXL; i++){
    if(i >= u_count) break;
    if(u_only >= 0 && i != u_only) continue;
    // registration: each pass lands slightly differently
    vec2 uv = rot2(v_uv - 0.5, u_rot[i]) + 0.5 + u_off[i] / u_imgRes;
    if(uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;

    float cov = coverage(i, uv);

    // uneven roller pressure — soft vertical banding along the feed
    float band = fbm(vec2(uv.y * 2.2, uv.x * 0.9) + u_seed[i]);
    cov *= 1.0 - u_roller * 0.55 * band;

    // Treat screen scale as a visual size rather than a raw source-pixel size.
    // This keeps grain and dots proportionate on typical uploads and makes a
    // high-resolution export match the preview instead of becoming finer.
    float resolutionScale = max(u_imgRes.x, u_imgRes.y) / 1600.0;
    float visualScale = max(1.0, u_scale[i] * resolutionScale);
    float a = screenInk(cov, uv * u_imgRes, u_tex[i], visualScale, u_angle[i], u_seed[i]);

    // paper tooth resists ink on the high fibers
    a *= 1.0 - u_paperTex * 0.3 * smoothstep(0.5, 0.9, fib);

    // translucent soy ink multiplies over what's beneath
    col *= mix(vec3(1.0), u_ink[i], clamp(a, 0.0, 1.0));
  }

  // --- finishing scuff ---
  float g = hash12(P + 17.31);
  col += (g - 0.5) * u_grain * 0.16;
  float g2 = vnoise(P / 3.0 + 51.7);
  col += (g2 - 0.5) * u_grain * 0.07;

  outColor = vec4(col, 1.0);
}`

// Master pass — the plate you actually burn a stencil from: continuous-tone
// black on white, no screen (the Risograph rules its own), no simulated
// misregistration (the real press supplies plenty), no paper, no scuff.
export const MASTER_FRAG =
  COMMON +
  `
void main(){
  float cov = coverage(u_only, v_uv);
  outColor = vec4(vec3(1.0 - cov), 1.0);
}`
