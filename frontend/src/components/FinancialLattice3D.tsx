import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

let cachedSoftwareGl: boolean | null = null;

function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export const FinancialLattice3D: React.FC<{ className?: string }> = ({ className = '' }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareGl();
    const isLowPower =
      typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency <= 4;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isLowPower,
        alpha: true,
        powerPreference: isLowPower ? 'low-power' : 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = Math.max(container.clientWidth || 560, 280);
    const height = Math.max(container.clientHeight || 460, 280);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(
      isSoftwareGl || isLowPower ? 1 : Math.min(window.devicePixelRatio, 1.75)
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl && !isLowPower;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const domCanvas = renderer.domElement;
    domCanvas.style.width = '100%';
    domCanvas.style.height = '100%';
    domCanvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(domCanvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    domCanvas.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070914, 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0.4, 2.3, 6.8);
    camera.lookAt(0, 0.15, 0);

    // Three-point warm/cool studio lighting
    const hemiLight = new THREE.HemisphereLight(0x8bb8ff, 0x0b0e1f, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(4.5, 6.5, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.5);
    rimLight.position.set(-5.0, 2.5, -4.0);
    scene.add(rimLight);

    const violetAccent = new THREE.PointLight(0x8b5cf6, 2.2, 16);
    violetAccent.position.set(-2.5, -1.8, 3.2);
    scene.add(violetAccent);

    // Composite Hero Sculpture Group
    const sculpture = new THREE.Group();
    scene.add(sculpture);

    // 1. Grounded contact shadow disc
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.25)');
      grad.addColorStop(0.55, 'rgba(7, 9, 20, 0.65)');
      grad.addColorStop(1, 'rgba(7, 9, 20, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    const shadowGeo = new THREE.CircleGeometry(2.6, 36);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.75 });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = -1.52;
    scene.add(shadowDisc);

    // 2. Stepped architectural titanium pedestal (LatheGeometry)
    const lathePoints = [
      new THREE.Vector2(0.0, -1.5),
      new THREE.Vector2(1.75, -1.5),
      new THREE.Vector2(1.75, -1.38),
      new THREE.Vector2(1.42, -1.34),
      new THREE.Vector2(1.38, -1.2),
      new THREE.Vector2(0.75, -1.16),
      new THREE.Vector2(0.0, -1.16),
    ];
    const baseGeo = new THREE.LatheGeometry(lathePoints, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x161d3a,
      metalness: 0.82,
      roughness: 0.42,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.receiveShadow = !isSoftwareGl;
    sculpture.add(baseMesh);

    // 3. Central Faceted Champagne Gold Equilibrium Core
    const coreGeo = new THREE.OctahedronGeometry(0.88, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xe5c17b,
      metalness: 0.94,
      roughness: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.y = 0.25;
    coreMesh.castShadow = !isSoftwareGl;
    sculpture.add(coreMesh);

    // Inner obsidian prism cage around core
    const cageGeo = new THREE.IcosahedronGeometry(1.16, 0);
    const cageMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
      metalness: 0.5,
      roughness: 0.3,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    cageMesh.position.y = 0.25;
    sculpture.add(cageMesh);

    // 4. Precision Orbital Liquidity Rings (3 tilted rings)
    const ringMatCyan = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0b4f61,
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.2,
    });
    const ringMatViolet = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x3b1f7a,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.24,
    });
    const ringMatGold = new THREE.MeshStandardMaterial({
      color: 0xe5c17b,
      metalness: 0.92,
      roughness: 0.22,
    });

    const ring1Geo = new THREE.TorusGeometry(1.75, 0.028, 16, 72);
    const ring1 = new THREE.Mesh(ring1Geo, ringMatCyan);
    ring1.position.y = 0.25;
    ring1.rotation.set(Math.PI / 3.1, 0.35, 0);
    sculpture.add(ring1);

    const ring2Geo = new THREE.TorusGeometry(2.05, 0.022, 16, 72);
    const ring2 = new THREE.Mesh(ring2Geo, ringMatViolet);
    ring2.position.y = 0.25;
    ring2.rotation.set(-Math.PI / 2.8, -0.45, 0.2);
    sculpture.add(ring2);

    const ring3Geo = new THREE.TorusGeometry(1.48, 0.018, 14, 64);
    const ring3 = new THREE.Mesh(ring3Geo, ringMatGold);
    ring3.position.y = 0.25;
    ring3.rotation.set(Math.PI / 2.05, 0.1, 0.5);
    sculpture.add(ring3);

    // 5. Radial 24-pillar Financial Equilibrium Crown (InstancedMesh)
    const BAR_COUNT = 24;
    const barGeo = new THREE.BoxGeometry(0.09, 1.0, 0.09);
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.28,
    });
    const barsMesh = new THREE.InstancedMesh(barGeo, barMat, BAR_COUNT);
    barsMesh.frustumCulled = false;
    for (let i = 0; i < BAR_COUNT; i++) {
      if (i % 6 === 0) _color.setHex(0xe5c17b);
      else if (i % 2 === 0) _color.setHex(0x22d3ee);
      else _color.setHex(0x8b5cf6);
      barsMesh.setColorAt(i, _color);
    }
    if (barsMesh.instanceColor) barsMesh.instanceColor.needsUpdate = true;
    sculpture.add(barsMesh);

    // 6. Subtle floating orbital data dust points
    const POINT_COUNT = 64;
    const pPositions = new Float32Array(POINT_COUNT * 3);
    for (let i = 0; i < POINT_COUNT; i++) {
      const a = (i / POINT_COUNT) * Math.PI * 2;
      const r = 2.1 + ((i * 37) % 10) * 0.11;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = (((i * 19) % 14) - 7) * 0.18 + 0.25;
      pPositions[i * 3 + 2] = Math.sin(a) * r;
    }
    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pointsMat = new THREE.PointsMaterial({
      color: 0xcfe8ff,
      size: 0.045,
      transparent: true,
      opacity: 0.6,
    });
    const pointsMesh = new THREE.Points(pointsGeo, pointsMat);
    sculpture.add(pointsMesh);

    // Interactive pointer parallax
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = domCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    domCanvas.addEventListener('pointermove', onPointerMove);

    const updateBars = (elapsed: number) => {
      for (let i = 0; i < BAR_COUNT; i++) {
        const angle = (i / BAR_COUNT) * Math.PI * 2;
        const radius = 1.56;
        const h = 0.28 + 0.22 * (Math.sin(elapsed * 1.4 + i * 0.55) * 0.5 + 0.5);
        _pos.set(Math.cos(angle) * radius, -1.16 + h * 0.5, Math.sin(angle) * radius);
        _quat.setFromAxisAngle(_up, -angle);
        _scale.set(1, h, 1);
        _mat4.compose(_pos, _quat, _scale);
        barsMesh.setMatrixAt(i, _mat4);
      }
      barsMesh.instanceMatrix.needsUpdate = true;
    };

    let lastTimeMs = performance.now();
    const startTimeMs = lastTimeMs;
    let frameId = 0;
    let activeSync: WebGLSync | null = null;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 120);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeSync = sync;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 16);
        } else {
          if (sync) gl.deleteSync(sync);
          if (activeSync === sync) activeSync = null;
          frameId = window.setTimeout(cb, 120);
        }
      };
      frameId = window.setTimeout(poll, 16);
    };

    const renderFrame = (elapsed: number, delta: number) => {
      coreMesh.rotation.y += delta * 0.42;
      coreMesh.rotation.x = Math.sin(elapsed * 0.6) * 0.14;
      cageMesh.rotation.y -= delta * 0.25;
      ring1.rotation.z += delta * 0.35;
      ring2.rotation.x += delta * 0.24;
      ring3.rotation.y -= delta * 0.4;
      pointsMesh.rotation.y += delta * 0.08;

      const dampFactor = 1 - Math.exp(-3.2 * delta);
      sculpture.rotation.y = THREE.MathUtils.lerp(sculpture.rotation.y, pointerX * 0.28, dampFactor);
      sculpture.rotation.x = THREE.MathUtils.lerp(sculpture.rotation.x, pointerY * 0.12, dampFactor);

      updateBars(elapsed);
      renderer.render(scene, camera);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let isVisible = true;
    let isTabActive = typeof document !== 'undefined' ? !document.hidden : true;
    let isLoopRunning = false;

    const scheduleNext = () => {
      if (disposed || prefersReduced || !isVisible || !isTabActive) {
        isLoopRunning = false;
        return;
      }
      isLoopRunning = true;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed || !isVisible || !isTabActive) {
        isLoopRunning = false;
        return;
      }
      const nowMs = performance.now();
      const delta = Math.min((nowMs - lastTimeMs) / 1000, 0.1);
      const elapsed = (nowMs - startTimeMs) / 1000;
      lastTimeMs = nowMs;
      renderFrame(elapsed, delta);
      scheduleNext();
    };

    const resumeIfNeeded = () => {
      if (!disposed && !prefersReduced && isVisible && isTabActive && !isLoopRunning) {
        lastTimeMs = performance.now();
        scheduleNext();
      }
    };

    const onVisibilityChange = () => {
      isTabActive = !document.hidden;
      if (!isTabActive) {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        isLoopRunning = false;
      } else {
        resumeIfNeeded();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isVisible = entry ? entry.isIntersecting : true;
          if (!isVisible) {
            cancelAnimationFrame(frameId);
            clearTimeout(frameId);
            isLoopRunning = false;
          } else {
            resumeIfNeeded();
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(container);
    }

    if (prefersReduced) {
      updateBars(0.8);
      renderer.render(scene, camera);
    } else {
      tick();
    }

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 280);
      const h = Math.max(container.clientHeight, 280);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (prefersReduced || !isVisible) {
        renderer.render(scene, camera);
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (activeSync) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.deleteSync === 'function') gl.deleteSync(activeSync);
        activeSync = null;
      }
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      domCanvas.removeEventListener('pointermove', onPointerMove);
      domCanvas.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      shadowTex.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      baseGeo.dispose();
      baseMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      cageGeo.dispose();
      cageMat.dispose();
      ring1Geo.dispose();
      ring2Geo.dispose();
      ring3Geo.dispose();
      ringMatCyan.dispose();
      ringMatViolet.dispose();
      ringMatGold.dispose();
      barGeo.dispose();
      barMat.dispose();
      pointsGeo.dispose();
      pointsMat.dispose();
      renderer.dispose();
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className={`relative rounded-2xl border border-white/10 bg-gradient-to-br from-[#0e1227] via-[#131937] to-[#070914] flex items-center justify-center p-8 ${className}`}
      >
        <svg viewBox="0 0 240 240" className="w-56 h-56" aria-label="Financial Equilibrium Emblem">
          <circle cx="120" cy="120" r="88" fill="none" stroke="#22D3EE" strokeOpacity="0.35" strokeWidth="1.5" />
          <circle cx="120" cy="120" r="64" fill="none" stroke="#8B5CF6" strokeOpacity="0.45" strokeWidth="1.5" />
          <polygon points="120,46 168,120 120,194 72,120" fill="#E5C17B" fillOpacity="0.22" stroke="#E5C17B" strokeWidth="1.5" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="financial-lattice-3d"
      aria-label="Interactive 3D financial equilibrium visualization"
      className={`relative w-full h-full min-h-[340px] ${className}`}
    />
  );
};
