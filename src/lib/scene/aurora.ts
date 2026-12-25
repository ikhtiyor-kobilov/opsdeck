import { Color, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Northern light built the way the real one stands in the sky. Thin folded sheets
 * hang along the magnetic field: a sharp lower edge near 100 km, oxygen green above
 * it, violet where the air gets thin. Two passes: the first draws the sheets as
 * seen from above, the second looks up at them from the ground and adds up the
 * light along every line of sight. Loaded on demand and only where the device can
 * afford it.
 */
export type SceneOptions = {
  theme: "day" | "night";
  /** Draw one frame and stop: the reader asked for less motion. */
  still: boolean;
  /** Where the lower edge of the light stands on the canvas, from 0 (top) to 1 (bottom). */
  edge: number;
  /** 1 is full light, less where people work on top of it. */
  light: number;
  /** Faint stars behind the light. Night only. */
  stars: boolean;
  /** Shape of the whole picture, width over height. A wider canvas gets a strip of it. */
  widest: number;
  onFailure: () => void;
};

/** `fringe` is the thin lower border, `low` the body, `high` the top of the rays. */
const PALETTE = {
  night: { fringe: "#d0508c", low: "#2fe884", high: "#6c50e0", strength: 1 },
  day: { fringe: "#a0608c", low: "#0c9a68", high: "#5c60c8", strength: 1 },
} as const;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** Shared by both passes: the map is stored by viewing angle and by the logarithm of distance, so what is near gets the detail. */
const mapping = /* glsl */ `
  const float LOG_NEAR = -0.4;
  const float LOG_FAR = 3.3;
`;

/** The sheets from above. Red: the thin sheet with its rays. Green: the haze around it. Blue: how high the rays reach. */
const mapShader = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uHalf;
  ${mapping}
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /** Smooth noise around zero (x) and its slope (y). */
  vec2 swell(float x, float seed) {
    float i = floor(x);
    float f = x - i;
    float a = hash(vec2(i, seed));
    float b = hash(vec2(i + 1.0, seed));
    return vec2(mix(a, b, f * f * f * (f * (f * 6.0 - 15.0) + 10.0)) - 0.5, (b - a) * 30.0 * f * f * (f - 1.0) * (f - 1.0));
  }
  vec3 sheet(vec2 p, float at, float seed, float share) {
    float t = uTime * 0.045;
    // One shear after another: the sheet folds back over itself, yet can never tear into islands.
    vec2 a = swell(p.y * 0.95 + t * 1.3 + seed, seed + 1.0) * vec2(2.3, 2.3 * 0.95) + swell(p.y * 2.3 - t * 1.9, seed + 2.0) * vec2(0.5, 0.5 * 2.3);
    float x = p.x + a.x + seed * 11.0;
    vec2 b = swell(x * 0.42 - t, seed + 3.0) * vec2(3.2, 3.2 * 0.42) + swell(x * 1.25 + t * 1.6, seed + 4.0) * vec2(0.95, 0.95 * 1.25);
    // Divided by the slope, so a sheet is equally thin wherever it bends.
    vec2 slope = vec2(b.y, 1.0 + a.y * b.y);
    float off = (p.y + b.x - at) / length(slope);
    // Rays belong to the middle of the sheet: taken across its thickness they would turn into grain.
    x -= clamp(off, -0.4, 0.4) * dot(normalize(slope), vec2(1.0, a.y));
    off = abs(off);
    float thick = 0.035 + 0.024 * p.y;
    float patches = smoothstep(0.25, 0.85, noise(vec2(x * 0.5 - t * 1.5, seed + t)));
    float rays = 0.5 * noise(vec2(x * 4.0 + t * 3.0, seed + uTime * 0.10)) + 0.5 * noise(vec2(x * 11.0 - t * 5.0, seed + uTime * 0.16));
    float bright = share * (0.1 + patches);
    float core = exp(-off * off / (thick * thick)) * (0.18 + 2.0 * rays * rays) * 0.075 / thick;
    float haze = exp(-off * 2.4);
    return vec3(core * bright, haze * bright, core * (0.3 + 1.1 * rays) * bright);
  }
  void main() {
    float z = exp(mix(LOG_NEAR, LOG_FAR, vUv.y));
    vec2 p = vec2((vUv.x * 2.0 - 1.0) * uHalf * z, z);
    vec3 sum = sheet(p, 2.9, 1.0, 1.0) + sheet(p / 1.35, 4.0, 2.0, 0.8) + sheet(p / 1.75, 5.1, 3.0, 0.6);
    gl_FragColor = vec4(sum.r, sum.g, sum.b / max(sum.r, 0.001), 1.0);
  }
`;

const skyShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uHalf;
  uniform float uStrength;
  uniform float uDay;
  uniform float uStars;
  uniform float uEdge;
  uniform float uLean;
  uniform vec2 uFrame;
  uniform vec2 uPixels;
  uniform vec2 uLook;
  uniform vec3 uFringe;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  ${mapping}
  const int STEPS = 64;
  /** Top of the light over its lower edge, as a logarithm. */
  const float TOP = 1.5;
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float star(vec2 at) {
    vec2 cell = floor(at / 46.0);
    float pick = hash(cell);
    if (pick < 0.62) return 0.0;
    vec2 centre = (cell + 0.15 + 0.7 * vec2(hash(cell + 7.1), hash(cell + 3.7))) * 46.0;
    float size = 0.45 + 0.5 * hash(cell + 1.3);
    float twinkle = 0.8 + 0.2 * sin(uTime * (0.5 + pick) + pick * 90.0);
    return exp(-dot(at - centre, at - centre) / (size * size)) * twinkle * (0.12 + 0.55 * pow(hash(cell + 5.9), 3.0));
  }
  void main() {
    // The camera is tilted up, so upright rays lean together towards the zenith.
    const float PITCH = 0.42;
    vec2 screen = vec2((vUv.x - 0.5) * uFrame.x, (vUv.y - 1.0 + uEdge) * uFrame.y);
    vec2 lens = vec2(screen.x * 1.25 + uLook.x * 0.05, screen.y * 1.25 - 0.3 - uLook.y * 0.02);
    vec3 dir = vec3(lens.x, sin(PITCH) + lens.y * cos(PITCH), cos(PITCH) - lens.y * sin(PITCH) * uLean);
    float rise = max(dir.y / max(dir.z, 0.05), 0.0001);
    float u = dir.x / max(dir.z, 0.05) / uHalf * 0.5 + 0.5;
    // Even grain: neighbours differ as much as they can, so the eye averages it away.
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light = vec3(0.0);
    float start = -log(rise);
    for (int i = 0; i < STEPS; i++) {
      // Short steps by the lower edge, where the light changes fast; long ones up in the faint part.
      float s = (float(i) + dither) / float(STEPS);
      float rose = TOP * s * (0.3 + 0.7 * s);
      float stride = TOP * (0.3 + 1.4 * s) / float(STEPS);
      float far = rose + start;
      if (far > LOG_FAR) break;
      vec4 map = texture2D(uMap, vec2(u, (far - LOG_NEAR) / (LOG_FAR - LOG_NEAR)));
      float up = exp(rose) - 1.0;
      float reach = up / max(0.35 + map.b, 0.35);
      float z = exp(far);
      // Air near the horizon swallows the light, and the map ends there.
      float seen = exp(-z * 0.075) * smoothstep(LOG_FAR, LOG_FAR - 0.9, far) * smoothstep(LOG_NEAR, LOG_NEAR + 0.5, far) * smoothstep(TOP, TOP * 0.55, rose);
      float body = smoothstep(0.0, 0.05, up) * exp(-reach * 2.7);
      float crown = smoothstep(0.1, 0.8, reach) * exp(-reach * 1.25);
      float border = smoothstep(0.0, 0.02, up) * exp(-up * up / 0.0035);
      vec3 tint = uLow * body + uHigh * crown * 0.75 + uFringe * border * 0.6;
      float mist = smoothstep(0.0, 0.35, up) * exp(-up * 1.7);
      light += (tint * map.r * 5.5 + mix(uLow, uHigh, 0.25) * mist * map.g * 0.13) * seen * z * stride;
    }
    light *= uStrength;
    vec4 color;
    if (uDay > 0.5) {
      // On paper light cannot be added, so the same picture is laid on as ink.
      float amount = max(light.r, max(light.g, light.b));
      float cover = 1.0 - exp(-amount * 2.6);
      color = vec4(light / max(amount, 0.0001) * max(max(uLow.r, uLow.g), uLow.b) * cover, cover);
    } else {
      vec3 lit = 1.0 - exp(-light * 1.6);
      float sky = uStars * star(vUv * uPixels) * smoothstep(0.02, 0.35, rise) * (1.0 - max(lit.g, lit.b));
      lit += vec3(0.86, 0.92, 1.0) * sky;
      lit = max(lit + (dither - 0.5) / 255.0, 0.0);
      color = vec4(lit, clamp(max(lit.r, max(lit.g, lit.b)), 0.0, 1.0));
    }
    // The canvas is premultiplied: colour already carries its own cover.
    gl_FragColor = color;
  }
`;

const MAP_SIZE = { width: 1024, height: 384 };
/** The picture is soft, so more pixels than this cost battery and show nothing. */
const SHARPEST = 1;
const FRAME_BUDGET_MS = 26;
/** The light drifts slowly: thirty pictures a second look the same as sixty. */
const REDRAW_MS = 30;

export function mountAurora(canvas: HTMLCanvasElement, { theme, still, edge, light, stars, widest, onFailure }: SceneOptions): () => void {
  const colors = PALETTE[theme];
  // Software rendering would burn a CPU core for decoration; the CSS light takes over then.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  const camera = new OrthographicCamera();
  const geometry = new PlaneGeometry(2, 2);
  const map = new WebGLRenderTarget(MAP_SIZE.width, MAP_SIZE.height, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

  // Shader colours are mixed as they appear on screen, not in linear light.
  const paint = (hex: string) => ({ value: new Color().setStyle(hex, "srgb-linear") });
  const shared = { uTime: { value: 0 }, uHalf: { value: 1 } };
  const frameSize = new Vector2(1, 1);
  const pixels = new Vector2(1, 1);
  const lookAt = new Vector2();
  const lean = { value: 1 };
  const pass = (fragmentShader: string, uniforms: ShaderMaterial["uniforms"]) => {
    const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.add(mesh);
    return { scene, material };
  };
  const above = pass(mapShader, shared);
  const below = pass(skyShader, {
    ...shared,
    uMap: { value: map.texture },
    uStrength: { value: colors.strength * light },
    uDay: { value: theme === "day" ? 1 : 0 },
    uStars: { value: stars && theme === "night" ? 1 : 0 },
    uEdge: { value: edge },
    uLean: lean,
    uFrame: { value: frameSize },
    uPixels: { value: pixels },
    uLook: { value: lookAt },
    uFringe: paint(colors.fringe),
    uLow: paint(colors.low),
    uHigh: paint(colors.high),
  });

  let ratio = Math.min(window.devicePixelRatio || 1, SHARPEST);
  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    const whole = Math.max(height, width / widest);
    frameSize.set(width / whole, height / whole);
    pixels.set(width, height);
    // Seen whole, a wide sky would have its far rays lying down.
    lean.value = Math.min(1, 1.4 / frameSize.x);
    // The map is as wide as the widest line of sight, which is the one highest up.
    shared.uHalf.value = Math.max(0.6, frameSize.x * 1.25);
    draw();
  };

  const aim = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  const onPointer = (event: PointerEvent) => {
    aim.x = (event.clientX / window.innerWidth) * 2 - 1;
    aim.y = (event.clientY / window.innerHeight) * 2 - 1;
  };

  // Not from zero: the first frame should already show the sheets unfolded.
  let clock = 12;
  function draw() {
    shared.uTime.value = clock;
    lookAt.set(look.x, look.y);
    renderer.setRenderTarget(map);
    renderer.render(above.scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(below.scene, camera);
  }

  let frame = 0;
  let last = 0;
  let slow = 0;
  let counted = 0;
  let drawn = 0;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    const delta = last ? now - last : 16;
    last = now;
    // A tab that was hidden comes back with one huge gap; that is not slowness.
    if (delta < 250) {
      slow += delta;
      counted += 1;
    }
    if (counted === 90) {
      // Too heavy for this machine: fewer pixels first, a still picture as the last step.
      if (slow / counted > FRAME_BUDGET_MS) {
        if (ratio > 0.5) {
          ratio *= 0.7;
          resize();
        } else {
          tired = true;
          return stop();
        }
      }
      slow = 0;
      counted = 0;
    }
    clock += Math.min(delta, 60) / 1000;
    look.x += (aim.x - look.x) * 0.03;
    look.y += (aim.y - look.y) * 0.03;
    if (now - drawn < REDRAW_MS) return;
    drawn = now;
    draw();
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  };
  let tired = false;
  let onScreen = true;
  const schedule = () => {
    const wanted = !still && !tired && onScreen && !document.hidden;
    if (wanted && !frame) frame = requestAnimationFrame(loop);
    if (!wanted && frame) stop();
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    schedule();
  });
  seen.observe(canvas);
  const onLost = (event: Event) => {
    event.preventDefault();
    stop();
    onFailure();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  document.addEventListener("visibilitychange", schedule);
  if (!still) window.addEventListener("pointermove", onPointer, { passive: true });

  resize();
  schedule();

  return () => {
    stop();
    sizes.disconnect();
    seen.disconnect();
    canvas.removeEventListener("webglcontextlost", onLost);
    document.removeEventListener("visibilitychange", schedule);
    window.removeEventListener("pointermove", onPointer);
    geometry.dispose();
    above.material.dispose();
    below.material.dispose();
    map.dispose();
    renderer.dispose();
  };
}
