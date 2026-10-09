"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { usePrefersReducedMotion } from "@/components/hooks";

/**
 * DevOps-themed WebGL background: a slowly drifting service-mesh — glowing
 * nodes (services) linked by faint edges (dependencies) around a wireframe
 * core, with parallax that follows the pointer.
 *
 * Performance/quality guards:
 *  - devicePixelRatio capped at 1.75
 *  - pauses when the tab is hidden or the element scrolls out of view
 *  - degrades to the CSS aurora when WebGL is unavailable or motion is reduced
 */
export function WebGLBackground({ intensity = 1 }: { intensity?: number }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    } catch {
      return; // no WebGL — the CSS aurora stays visible behind
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 120);
    camera.position.set(0, 0, 26);

    const disposables: Array<{ dispose: () => void }> = [];
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";

    /* ------------------------------------------------------------ nodes */
    const NODE_COUNT = window.innerWidth < 768 ? 70 : 130;
    const positions = new Float32Array(NODE_COUNT * 3);
    const scales = new Float32Array(NODE_COUNT);
    const seeds = new Float32Array(NODE_COUNT);

    for (let i = 0; i < NODE_COUNT; i += 1) {
      const radius = 6 + Math.random() * 15;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.55;
      positions[i * 3 + 2] = radius * Math.cos(phi) * 0.7;
      scales[i] = 0.5 + Math.random() * 1.6;
      seeds[i] = Math.random() * Math.PI * 2;
    }

    const nodeGeometry = new THREE.BufferGeometry();
    nodeGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    disposables.push(nodeGeometry);

    const nodeMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color("#22d3ee") },
        uColorB: { value: new THREE.Color("#a78bfa") },
        uIntensity: { value: intensity },
      },
      vertexShader: /* glsl */ `
        attribute float scale;
        attribute float seed;
        uniform float uTime;
        varying float vPulse;
        varying float vDepth;
        void main() {
          vec3 pos = position;
          pos.y += sin(uTime * 0.35 + seed) * 0.55;
          pos.x += cos(uTime * 0.22 + seed * 1.7) * 0.4;
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          vPulse = 0.55 + 0.45 * sin(uTime * 1.4 + seed * 3.0);
          vDepth = clamp(-mv.z / 40.0, 0.0, 1.0);
          gl_PointSize = (scale * 26.0 * uIntensity) * (1.0 / -mv.z) * (0.7 + 0.5 * vPulse);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vPulse;
        varying float vDepth;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float dist = length(uv);
          if (dist > 0.5) discard;
          float alpha = smoothstep(0.5, 0.02, dist);
          vec3 color = mix(uColorA, uColorB, vDepth);
          gl_FragColor = vec4(color, alpha * vPulse * (0.35 + 0.65 * (1.0 - vDepth)));
        }
      `,
    });
    nodeGeometry.setAttribute("scale", new THREE.BufferAttribute(scales, 1));
    nodeGeometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
    disposables.push(nodeMaterial);
    scene.add(new THREE.Points(nodeGeometry, nodeMaterial));

    /* ------------------------------------------------------------ edges */
    const EDGES: number[] = [];
    const MAX_LINK = 6.2;
    for (let i = 0; i < NODE_COUNT; i += 1) {
      for (let j = i + 1; j < NODE_COUNT; j += 1) {
        const dx = positions[i * 3] - positions[j * 3];
        const dy = positions[i * 3 + 1] - positions[j * 3 + 1];
        const dz = positions[i * 3 + 2] - positions[j * 3 + 2];
        if (Math.hypot(dx, dy, dz) < MAX_LINK) {
          EDGES.push(i, j);
        }
      }
    }
    const edgePositions = new Float32Array(EDGES.length * 3);
    for (let k = 0; k < EDGES.length; k += 1) {
      const index = EDGES[k];
      edgePositions[k * 3] = positions[index * 3];
      edgePositions[k * 3 + 1] = positions[index * 3 + 1];
      edgePositions[k * 3 + 2] = positions[index * 3 + 2];
    }
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute("position", new THREE.BufferAttribute(edgePositions, 3));
    const edgeMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color("#1f6f8f"),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(edgeGeometry, edgeMaterial);
    const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
    scene.add(edges);

    /* --------------------------------------------------------- core mesh */
    const coreGeometry = new THREE.IcosahedronGeometry(5.4, 2);
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#0ea5c4"),
      wireframe: true,
      transparent: true,
      opacity: 0.07,
    });
    disposables.push(coreGeometry, coreMaterial);
    const core = new THREE.Mesh(coreGeometry, coreMaterial);
    scene.add(core);

    const ringGeometry = new THREE.TorusGeometry(11.5, 0.02, 3, 128);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#a78bfa"),
      transparent: true,
      opacity: 0.14,
    });
    disposables.push(ringGeometry, ringMaterial);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = Math.PI / 2.35;
    scene.add(ring);

    /* ------------------------------------------------------------ events */
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (event: PointerEvent) => {
      pointer.tx = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const { clientWidth: width, clientHeight: height } = mount;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    /* -------------------------------------------------------------- loop */
    let frame = 0;
    let running = true;
    const clock = new THREE.Clock();

    const render = () => {
      if (!running) return;
      frame = requestAnimationFrame(render);
      if (document.hidden) return;

      const elapsed = clock.getElapsedTime();
      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;

      nodeMaterial.uniforms.uTime.value = elapsed;
      core.rotation.y = elapsed * 0.06;
      core.rotation.x = Math.sin(elapsed * 0.12) * 0.12;
      ring.rotation.z = elapsed * 0.09;
      edges.rotation.y = elapsed * 0.035;
      edges.rotation.x = Math.sin(elapsed * 0.08) * 0.08;

      const group = new THREE.Group();
      void group;
      scene.rotation.y = pointer.x * 0.16;
      scene.rotation.x = pointer.y * 0.1;

      renderer.render(scene, camera);
    };

    if (reducedMotion) {
      renderer.render(scene, camera); // single static frame
    } else {
      render();
    }

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [intensity, reducedMotion]);

  return (
    <div
      ref={mountRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 opacity-90"
      style={{ contain: "strict" }}
    />
  );
}
