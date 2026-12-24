import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineSegments, NormalBlending, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderer } from "three";

/**
 * Northern light drawn as an instrument would plot it: folded curtains made of
 * thin vertical lines, standing in real depth. One hue family, slow movement, no
 * objects. Loaded on demand and only where the device can afford it.
 */
export type SceneOptions = {
  theme: "day" | "night";
  /** Draw one frame and stop: the reader asked for less motion. */
  still: boolean;
  /** Where the lower edge of the light stands on the canvas, from 0 (top) to 1 (bottom). */
  edge: number;
  /** 1 is full light, less where people work on top of it. */
  light: number;
  onFailure: () => void;
};

const PALETTE = {
  night: { low: "#6fe0b4", high: "#3d8fc4", strength: 2.6 },
  day: { low: "#147a61", high: "#2f78a8", strength: 1.9 },
} as const;

/** From the back to the front. */
const CURTAINS = [
  { depth: -7.5, lift: 0.9, tall: 4.6, seed: 13.9, share: 0.4 },
  { depth: -4, lift: 0.35, tall: 4.1, seed: 7.3, share: 0.62 },
  { depth: -0.5, lift: -0.15, tall: 3.5, seed: 0, share: 1 },
];

const MAX_LINES = 1100;
/** Steps on one line. The light fades along it, so two ends are not enough. */
const STEPS = 7;
const PIXELS_PER_LINE = 3;

const vertexShader = /* glsl */ `
  attribute vec2 place;
  uniform float uTime;
  uniform float uSeed;
  uniform float uLines;
  uniform float uSpan;
  uniform float uTall;
  uniform float uStrength;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  varying vec3 vColor;
  varying float vAlpha;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    float along = place.x / uLines;
    float up = place.y;
    float t = uTime * 0.11 + uSeed;
    float x = (along - 0.5) * uSpan;
    // Folds: the curtain turns back on itself in depth, so the lines gather where it bends.
    float bend = sin(x * 0.62 + t * 1.3) * 1.35 + sin(x * 1.25 - t * 0.9 + uSeed) * 0.6;
    float curl = cos(x * 0.62 + t * 1.3) * 0.95 + cos(x * 1.25 - t * 0.9 + uSeed) * 0.5;
    float foot = sin(x * 0.3 - t * 0.7) * 0.34 + sin(x * 0.8 + t) * 0.12;
    float reach = uTall * (0.5 + 0.7 * noise(x * 0.7 + t * 0.8)) * (0.82 + 0.3 * noise(x * 7.0 - t * 1.6));
    vec4 p = modelViewMatrix * vec4(x + curl, foot + up * reach, bend + up * 0.5, 1.0);
    float rays = 0.07 + 1.6 * pow(noise(x * 2.6 + t * 1.9), 1.6) * noise(x * 0.75 - t * 0.7 + 4.0);
    float edge = smoothstep(0.0, 0.16, along) * smoothstep(1.0, 0.84, along);
    vColor = mix(uLow, uHigh, smoothstep(0.0, 0.85, up));
    vAlpha = smoothstep(0.0, 0.1, up) * pow(1.0 - up, 1.5) * rays * edge * uStrength;
    gl_Position = projectionMatrix * p;
  }
`;
const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vColor, vAlpha);
    #include <colorspace_fragment>
  }
`;

const CAMERA_Z = 9;
/** The lower edge in the full picture, from -1 (bottom) to 1 (top). */
const HORIZON = -0.32;
/** A wider canvas gets a strip of a picture of this shape. Seen whole, its far ends would lean outwards. */
const WIDEST = 1.7;
const FRAME_BUDGET_MS = 26;

/** Every line as pairs of neighbouring steps, in order, so fewer lines is a shorter draw range. */
function lines() {
  const places = new Float32Array(MAX_LINES * STEPS * 2 * 2);
  let at = 0;
  for (let line = 0; line < MAX_LINES; line++) {
    for (let step = 0; step < STEPS; step++) {
      places.set([line, step / STEPS, line, (step + 1) / STEPS], at);
      at += 4;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("place", new BufferAttribute(places, 2));
  // three.js counts vertices by this attribute; the shader works out the position itself.
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(MAX_LINES * STEPS * 2 * 3), 3));
  return geometry;
}

export function mountAurora(canvas: HTMLCanvasElement, { theme, still, edge, light, onFailure }: SceneOptions): () => void {
  const colors = PALETTE[theme];
  // Software rendering would burn a CPU core for decoration; the CSS light takes over then.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.z = CAMERA_Z;
  const halfHeight = Math.tan((camera.fov * Math.PI) / 360) * CAMERA_Z;

  const shared = { uTime: { value: 0 }, uLines: { value: MAX_LINES }, uLow: { value: new Color(colors.low) }, uHigh: { value: new Color(colors.high) } };
  const geometry = lines();
  const curtains = CURTAINS.map(({ depth, lift, tall, seed, share }) => {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...shared, uSeed: { value: seed }, uSpan: { value: 1 }, uTall: { value: tall }, uStrength: { value: colors.strength * share * light } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: theme === "night" ? AdditiveBlending : NormalBlending,
    });
    const mesh = new LineSegments(geometry, material);
    mesh.frustumCulled = false;
    mesh.position.set(0, HORIZON * halfHeight + lift, depth);
    scene.add(mesh);
    return { material, depth };
  });

  let ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    const whole = Math.max(height, width / WIDEST);
    camera.aspect = width / whole;
    camera.setViewOffset(width, whole, 0, whole * (0.5 - HORIZON / 2) - height * edge, width, height);
    const count = Math.round(Math.min(MAX_LINES, Math.max(180, width / PIXELS_PER_LINE)));
    shared.uLines.value = count;
    geometry.setDrawRange(0, count * STEPS * 2);
    // What stands further back has to be wider to reach the same edges.
    for (const { material, depth } of curtains) material.uniforms.uSpan!.value = 2.5 * halfHeight * camera.aspect * ((CAMERA_Z - depth) / CAMERA_Z);
    draw();
  };

  const aim = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  const onPointer = (event: PointerEvent) => {
    aim.x = (event.clientX / window.innerWidth) * 2 - 1;
    aim.y = (event.clientY / window.innerHeight) * 2 - 1;
  };

  // Not from zero: the first frame should already show the curtains unfolded.
  let clock = 12;
  function draw() {
    shared.uTime.value = clock;
    camera.position.x = look.x * 0.5;
    camera.position.y = -look.y * 0.18;
    camera.lookAt(0, 0, -3);
    renderer.render(scene, camera);
  }

  let frame = 0;
  let last = 0;
  let slow = 0;
  let counted = 0;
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
        if (ratio > 0.8) {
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
    for (const { material } of curtains) material.dispose();
    renderer.dispose();
  };
}
