import * as THREE from 'three';
import { DocumentTexture, paintBlankSheet } from './doc-texture';

export interface Stage {
  /** Raises the scrim and flies the camera into the document. */
  playExit(): Promise<void>;
  /** 0 at the top of the hero, 1 when it has scrolled away. */
  setScroll(progress: number): void;
  dispose(): void;
}

const SHEET_W = 2.4;
const SHEET_H = 3.1;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);

/** Hands control back to the browser between setup steps so no single task blocks input. */
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A sheet of paper with a soft curl, so light rakes across it like real stock. */
function sheetGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(SHEET_W, SHEET_H, 40, 52);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (SHEET_W / 2);
    const y = pos.getY(i) / (SHEET_H / 2);
    const curl =
      -0.07 * x * x + 0.025 * Math.sin(y * 1.6) + 0.05 * Math.max(0, y - 0.6) * Math.max(0, x);
    pos.setZ(i, curl);
  }
  geo.computeVertexNormals();
  return geo;
}

const CLOTH_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform float uLift;
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    vUv = uv;
    vec3 p = position;
    float wave = sin(p.x * 1.05 + uTime * 0.62) * 0.11
               + sin(p.y * 1.7 - uTime * 0.85 + p.x * 0.45) * 0.06
               + sin((p.x + p.y) * 3.3 + uTime * 1.5) * 0.014;
    vec4 world = modelMatrix * vec4(p, 1.0);
    float d = distance(world.xy, uPointer);
    float push = exp(-d * d * 1.6) * 0.32 * uPointerStrength;
    p.z += wave - push;

    // Curtain rise: the hem travels furthest and billows toward the audience.
    float rise = uLift * uLift;
    p.y += rise * (7.0 - uv.y * 2.5);
    p.z += sin(uv.y * 3.1416) * uLift * 0.9;

    world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const CLOTH_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uGlow;
  uniform float uOpacity;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform float uLift;
  uniform vec3 uSpot;
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    // Weave: two thread directions, anti-aliased with screen-space derivatives.
    vec2 g = vUv * vec2(300.0, 200.0);
    vec2 w = fwidth(g);
    vec2 f = abs(fract(g) - 0.5);
    vec2 threads = smoothstep(vec2(0.5) - w * 1.5, vec2(0.5), f + 0.18);
    float weave = max(threads.x, threads.y);

    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float shade = 0.62 + 0.38 * abs(dot(n, normalize(vec3(-0.45, 0.75, 0.6))));
    float spot = smoothstep(3.6, 0.2, distance(vWorld.xy, uSpot.xy));
    vec3 col = mix(uColor, uGlow, spot * 0.45) * shade;

    float d = distance(vWorld.xy, uPointer);
    float hole = mix(1.0, smoothstep(0.32, 1.25, d), uPointerStrength);
    // Feathered on every side so the panel never shows a hard seam.
    float edges = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.68, vUv.x)
                * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);

    float alpha = uOpacity * (0.45 + 0.55 * weave) * hole * edges * (1.0 - uLift * 0.85);
    gl_FragColor = vec4(col, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y = mod(p.y + uTime * (0.05 + aSeed * 0.08) + 3.0, 6.0) - 3.0;
    p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (1.5 + aSeed * 3.0) * uPixelRatio * (6.0 / -mv.z);
    // Brightest along the light shaft that runs from top left to the sheets.
    float beam = 1.0 - smoothstep(0.0, 1.6, abs(p.x + p.y * 0.55 - 0.4));
    vAlpha = beam * (0.25 + 0.75 * fract(aSeed * 13.7));
  }
`;

const DUST_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vAlpha * 0.55;
    gl_FragColor = vec4(1.0, 0.9, 0.78, a);
  }
`;

export async function createStage(
  container: HTMLElement,
  reducedMotion: boolean,
): Promise<Stage | null> {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  // Canvas text needs the real fonts, not the fallbacks, before it is painted.
  await Promise.allSettled([
    document.fonts.load('600 54px "Fraunces"'),
    document.fonts.load('400 26px "IBM Plex Mono"'),
    document.fonts.load('500 19px "IBM Plex Mono"'),
    document.fonts.load('600 20px "IBM Plex Sans"'),
  ]);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'stage-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const cameraHome = new THREE.Vector3(0, 0.15, 8.4);
  camera.position.copy(cameraHome);

  // Backdrop: a deep navy wall that catches the light pool and the paper shadows.
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 24),
    new THREE.MeshStandardMaterial({ color: '#0c1424', roughness: 1, metalness: 0 }),
  );
  wall.position.set(0, 0, -2.6);
  wall.receiveShadow = true;
  scene.add(wall);

  const spot = new THREE.SpotLight('#ffe6cc', 230, 26, 0.3, 0.75, 1.6);
  spot.position.set(-4.2, 5.6, 6.5);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0003;
  spot.shadow.normalBias = 0.02;
  scene.add(spot);
  scene.add(spot.target);

  const rim = new THREE.PointLight('#f0775d', 26, 14, 1.8);
  rim.position.set(3.4, 0.8, -1.2);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight('#9fb2e8', '#070b14', 0.55));
  // A faint cool fill from the audience side keeps the paper from going muddy in the shadows.
  const fill = new THREE.DirectionalLight('#c8d4ff', 0.35);
  fill.position.set(2, 1, 6);
  scene.add(fill);

  await yieldToBrowser();

  // The stack of sheets.
  const stack = new THREE.Group();
  scene.add(stack);
  const geo = sheetGeometry();

  await yieldToBrowser();
  const doc = new DocumentTexture();
  await yieldToBrowser();
  const docTexture = new THREE.CanvasTexture(doc.canvas);
  docTexture.colorSpace = THREE.SRGBColorSpace;
  docTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const paperMaterial = (map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.86, metalness: 0, side: THREE.DoubleSide });

  const front = new THREE.Mesh(geo, paperMaterial(docTexture));
  front.castShadow = true;
  front.receiveShadow = true;
  stack.add(front);

  const backSheets = [
    { tint: '#efe4cc', pos: [0.24, -0.16, -0.32], rot: 0.07 },
    { tint: '#e7dbbf', pos: [-0.28, 0.12, -0.62], rot: -0.08 },
  ].map(({ tint, pos, rot }) => {
    const tex = new THREE.CanvasTexture(paintBlankSheet(512, 662, tint));
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(geo, paperMaterial(tex));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.z = rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    stack.add(mesh);
    return { mesh, base: new THREE.Vector3(pos[0], pos[1], pos[2]) };
  });

  // The scrim: translucent gauze hung between the audience and the document.
  const clothUniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(99, 99) },
    uPointerStrength: { value: 0 },
    uLift: { value: 0 },
    uColor: { value: new THREE.Color('#d6ccb6') },
    uGlow: { value: new THREE.Color('#ffd2a8') },
    uOpacity: { value: 0 },
    uSpot: { value: new THREE.Vector3(-0.6, 1.0, 0) },
  };
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 5.4, 110, 120),
    new THREE.ShaderMaterial({
      uniforms: clothUniforms,
      vertexShader: CLOTH_VERT,
      fragmentShader: CLOTH_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  cloth.position.set(0, 0.1, 1.35);
  scene.add(cloth);

  // Dust drifting through the light.
  const dustCount = 520;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 7;
    dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 6;
    dustPositions[i * 3 + 2] = (Math.random() - 0.3) * 4;
    dustSeeds[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
  const dustUniforms = { uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() } };
  const dust = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(dust);

  // Layout: the stack sits right of the headline on wide screens, centred on narrow ones.
  let stackX = 1.5;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const wide = w / h > 1.25;
    stackX = wide ? 1.45 : 0;
    camera.fov = wide ? 32 : 40;
    camera.updateProjectionMatrix();
    requestFrame();
  };

  // Pointer: tilt the stack, push the cloth, open the lens on the document.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let pointerInside = false;
  let lens: { u: number; v: number } | null = null;
  let drag: { x: number; yaw: number } | null = null;
  let dragYaw = 0;
  const clothPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -cloth.position.z);
  const hit = new THREE.Vector3();

  const onPointerMove = (e: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    tilt.tx = ndc.x;
    tilt.ty = ndc.y;
    pointerInside = true;
    raycaster.setFromCamera(ndc, camera);
    if (raycaster.ray.intersectPlane(clothPlane, hit))
      clothUniforms.uPointer.value.set(hit.x, hit.y);
    const hits = raycaster.intersectObject(front);
    lens = hits[0]?.uv ? { u: hits[0].uv.x, v: hits[0].uv.y } : null;
    if (drag) dragYaw = drag.yaw + (e.clientX - drag.x) * 0.004;
    requestFrame();
  };
  const onPointerLeave = () => {
    pointerInside = false;
    lens = null;
    tilt.tx = 0;
    tilt.ty = 0;
    requestFrame();
  };
  const onPointerDown = (e: PointerEvent) => {
    drag = { x: e.clientX, yaw: dragYaw };
    container.setPointerCapture(e.pointerId);
  };
  const onPointerUp = () => {
    drag = null;
  };
  // Track the whole hero so the curtain reacts even while the cursor is over the headline.
  const surface = (container.closest('.hero') as HTMLElement | null) ?? container;
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerleave', onPointerLeave);
  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointerup', onPointerUp);
  container.addEventListener('pointercancel', onPointerUp);

  // Render loop. Idle animation runs only while the hero is on screen.
  const clock = new THREE.Clock();
  let elapsed = reducedMotion ? 100 : 0;
  let scroll = 0;
  let exit: { start: number; resolve: () => void } | null = null;
  let visible = true;
  let frame = 0;
  let disposed = false;

  function requestFrame() {
    if (!frame && !disposed) frame = requestAnimationFrame(tick);
  }

  function tick() {
    frame = 0;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!reducedMotion) elapsed += dt;
    const t = elapsed;

    const intro = reducedMotion ? 1 : easeOut(clamp01(t / 1.8));
    tilt.x += (tilt.tx - tilt.x) * 0.07;
    tilt.y += (tilt.ty - tilt.y) * 0.07;
    if (!drag) dragYaw *= 0.92;

    const bob = reducedMotion ? 0 : Math.sin(t * 0.9) * 0.05;
    cloth.position.x = stackX + 0.1;
    stack.position.set(stackX, -0.05 + bob - (1 - intro) * 0.8, 0);
    stack.rotation.set(
      -0.06 - tilt.y * 0.12,
      -0.22 + tilt.x * 0.22 + dragYaw,
      0.03 + (reducedMotion ? 0 : Math.sin(t * 0.6) * 0.015),
    );
    spot.target.position.copy(stack.position);

    // Scrolling fans the sheets apart.
    backSheets.forEach(({ mesh, base }, i) => {
      mesh.position.set(
        base.x * (1 + scroll * 2),
        base.y - scroll * 0.4 * (i + 1),
        base.z * (1 + scroll * 2.5),
      );
    });

    clothUniforms.uTime.value = t;
    clothUniforms.uOpacity.value = 0.26 * easeOut(clamp01((t - 0.3) / 1.4));
    const targetStrength = pointerInside ? 1 : 0;
    clothUniforms.uPointerStrength.value +=
      (targetStrength - clothUniforms.uPointerStrength.value) * 0.08;
    dustUniforms.uTime.value = t;

    camera.position.set(
      cameraHome.x + tilt.x * 0.18,
      cameraHome.y + tilt.y * 0.1,
      cameraHome.z + (1 - intro) * 1.6 + scroll * 1.2,
    );
    const lookAt = new THREE.Vector3(stackX * 0.45, 0, 0);

    if (exit) {
      const p = clamp01((performance.now() - exit.start) / 1100);
      clothUniforms.uLift.value = easeInOut(clamp01(p / 0.75));
      const zoom = easeInOut(clamp01((p - 0.15) / 0.85));
      camera.position.lerp(new THREE.Vector3(stackX, 0, 2.3), zoom);
      lookAt.lerp(new THREE.Vector3(stackX, 0, 0), zoom);
      if (p >= 1) {
        const done = exit.resolve;
        exit = null;
        done();
      }
    }
    camera.lookAt(lookAt);

    if (doc.render(reducedMotion ? doc.duration : t, lens)) docTexture.needsUpdate = true;

    renderer.render(scene, camera);

    const animating =
      !reducedMotion ||
      exit !== null ||
      Math.abs(tilt.tx - tilt.x) > 0.001 ||
      Math.abs(dragYaw) > 0.001;
    if (visible && animating) requestFrame();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && !document.hidden;
    if (visible) {
      clock.getDelta();
      requestFrame();
    }
  });
  visibility.observe(container);
  const onVisibility = () => {
    visible = !document.hidden;
    if (visible) {
      clock.getDelta();
      requestFrame();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  resize();
  await yieldToBrowser();
  // Compile shaders in parallel where the driver supports it, instead of on first draw.
  try {
    await renderer.compileAsync(scene, camera);
  } catch {
    // Older drivers: shaders compile on the first frame instead.
  }
  container.classList.add('is-live');
  requestFrame();

  return {
    playExit() {
      return new Promise<void>((resolve) => {
        if (reducedMotion) return resolve();
        exit = { start: performance.now(), resolve };
        visible = true;
        requestFrame();
      });
    },
    setScroll(progress: number) {
      scroll = clamp01(progress);
      requestFrame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      surface.removeEventListener('pointermove', onPointerMove);
      surface.removeEventListener('pointerleave', onPointerLeave);
      resizeObserver.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.dispose();
    },
  };
}
