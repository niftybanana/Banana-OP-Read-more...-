import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBananaAssembly } from './bananaGeometry';
import { createBananaTextureSet } from './bananaTextures';
import { stepSpring, type SpringState } from '../utils/bananaRules';

export type CameraPreset = 'front' | 'orbit' | 'top';

export interface BananaCanvasHandle {
  triggerPulse: (celebrate: boolean) => void;
  setCameraPreset: (preset: CameraPreset) => void;
}

interface BananaCanvasProps {
  onBananaClick: () => void;
  canClick: boolean;
}

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  front: { pos: new THREE.Vector3(0.42, 2.38, 7.55), target: new THREE.Vector3(0, 1.22, 0) },
  orbit: { pos: new THREE.Vector3(4.6, 2.8, 5.25), target: new THREE.Vector3(0, 1.25, 0) },
  top: { pos: new THREE.Vector3(0.3, 6.2, 3.2), target: new THREE.Vector3(0, 1.15, 0) },
};

const BURST_COUNT = 28;
const MOTES_COUNT = 46;

// Reusable scratch objects outside animation loop (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const BananaCanvas = forwardRef<BananaCanvasHandle, BananaCanvasProps>(
  function BananaCanvas({ onBananaClick, canClick }, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const onClickRef = useRef(onBananaClick);
    const canClickRef = useRef(canClick);
    const [contextLost, setContextLost] = useState(false);

    const actionsRef = useRef<{
      triggerPulse: (celebrate: boolean) => void;
      setCameraPreset: (preset: CameraPreset) => void;
    }>({
      triggerPulse: () => {},
      setCameraPreset: () => {},
    });

    useEffect(() => {
      onClickRef.current = onBananaClick;
    }, [onBananaClick]);

    useEffect(() => {
      canClickRef.current = canClick;
    }, [canClick]);

    useImperativeHandle(ref, () => ({
      triggerPulse: (celebrate: boolean) => actionsRef.current.triggerPulse(celebrate),
      setCameraPreset: (preset: CameraPreset) => actionsRef.current.setCameraPreset(preset),
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          alpha: false,
        });
      } catch {
        setContextLost(true);
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.setAttribute('data-testid', 'banana-webgl-canvas');
      renderer.domElement.setAttribute('aria-label', 'Interactive 3D banana model');
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const bgHex = 0xefe9db;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.036);

      // Studio IBL environment map on every device
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      // Perspective camera framed slightly wide so top counter & bottom dock never touch banana
      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
      camera.position.copy(CAMERA_PRESETS.front.pos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(CAMERA_PRESETS.front.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.minDistance = 3.2;
      controls.maxDistance = 9.5;
      controls.minPolarAngle = 0.25;
      controls.maxPolarAngle = Math.PI / 2 - 0.03;
      controls.update();

      // Balanced 3-point warm/cool studio lighting (calibrated to avoid highlight blowout)
      const hemiLight = new THREE.HemisphereLight(0xd8e5ff, 0xcab286, 0.6);
      hemiLight.position.set(0, 12, 0);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffefc9, 1.6);
      keyLight.position.set(4.5, 7.5, 5.5);
      keyLight.castShadow = !isSoftwareGl;
      if (!isSoftwareGl) {
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 20;
        keyLight.shadow.camera.left = -4;
        keyLight.shadow.camera.right = 4;
        keyLight.shadow.camera.top = 4;
        keyLight.shadow.camera.bottom = -4;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xffdfa0, 0.9);
      rimLight.position.set(-4.8, 3.8, -4.5);
      scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xc8dcf8, 0.36);
      fillLight.position.set(-4.2, 2.0, 3.8);
      scene.add(fillLight);

      // Large seamless studio cyclorama floor disk
      const floorGeom = new THREE.CircleGeometry(28, 64);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0xe6decb,
        roughness: 0.95,
        metalness: 0.0,
      });
      const floorMesh = new THREE.Mesh(floorGeom, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = 0;
      floorMesh.receiveShadow = !isSoftwareGl;
      scene.add(floorMesh);

      // Build procedural textures & composite banana + pedestal
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const textures = createBananaTextureSet(maxAniso);
      const assembly = buildBananaAssembly(textures, !isSoftwareGl);
      scene.add(assembly.pedestalGroup);
      scene.add(assembly.bananaGroup);

      // Ambient warm pollen/gold motes around the pedestal
      const motesGeom = new THREE.BufferGeometry();
      const motesPositions = new Float32Array(MOTES_COUNT * 3);
      const motesBaseY = new Float32Array(MOTES_COUNT);
      const motesPhase = new Float32Array(MOTES_COUNT);
      for (let i = 0; i < MOTES_COUNT; i++) {
        const angle = (i / MOTES_COUNT) * Math.PI * 2 + (i % 5) * 0.4;
        const radius = 1.15 + ((i * 37) % 100) / 48;
        const y = 0.65 + ((i * 53) % 100) / 38;
        motesPositions[i * 3] = Math.cos(angle) * radius;
        motesPositions[i * 3 + 1] = y;
        motesPositions[i * 3 + 2] = Math.sin(angle) * radius;
        motesBaseY[i] = y;
        motesPhase[i] = (i * 1.7) % (Math.PI * 2);
      }
      motesGeom.setAttribute('position', new THREE.BufferAttribute(motesPositions, 3));
      const motesMat = new THREE.PointsMaterial({
        color: 0xffffff,
        map: textures.moteMap,
        size: 0.14,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      });
      const motesPoints = new THREE.Points(motesGeom, motesMat);
      scene.add(motesPoints);

      // Celebratory beveled gold coin burst particles (InstancedMesh)
      const coinGeom = new THREE.CylinderGeometry(0.085, 0.085, 0.024, 14);
      const coinMat = new THREE.MeshStandardMaterial({
        color: 0xf4c430,
        metalness: 0.92,
        roughness: 0.22,
        emissive: new THREE.Color(0x6b4700),
        emissiveIntensity: 0.25,
      });
      const burstMesh = new THREE.InstancedMesh(coinGeom, coinMat, BURST_COUNT);
      burstMesh.frustumCulled = false;
      for (let i = 0; i < BURST_COUNT; i++) {
        burstMesh.setMatrixAt(i, _zeroMatrix);
      }
      burstMesh.instanceMatrix.needsUpdate = true;
      scene.add(burstMesh);

      const particles: BurstParticle[] = Array.from({ length: BURST_COUNT }, () => ({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        life: 0,
        maxLife: 1,
      }));
      let activeBurst = false;

      // Damped spring & transition states
      let scaleSpring: SpringState = { value: 1, velocity: 0 };
      let spinImpulse = 0;
      let extraSpinAngle = 0;
      let flashIntensity = 0;
      let hovered = false;
      let transitionTarget: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
      const baseBananaY = assembly.bananaGroup.position.y;
      const baseBananaRotY = assembly.bananaGroup.rotation.y;

      const spawnBurst = (celebrate: boolean) => {
        const count = celebrate ? BURST_COUNT : 10;
        for (let i = 0; i < count; i++) {
          const p = particles[i];
          const angle = (i / count) * Math.PI * 2 + Math.random() * 0.45;
          const speed = celebrate ? 1.5 + Math.random() * 2.4 : 0.8 + Math.random() * 1.1;
          p.pos.set(0, baseBananaY + 0.1, 0);
          p.vel.set(
            Math.cos(angle) * speed,
            celebrate ? 3.2 + Math.random() * 2.8 : 1.6 + Math.random() * 1.2,
            Math.sin(angle) * speed,
          );
          p.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
          p.rotVel.set(4 + Math.random() * 5, 3 + Math.random() * 4, 2 + Math.random() * 3);
          p.scale = celebrate ? 0.8 + Math.random() * 0.6 : 0.45 + Math.random() * 0.25;
          p.life = 0;
          p.maxLife = celebrate ? 1.35 + Math.random() * 0.6 : 0.7 + Math.random() * 0.25;
        }
        activeBurst = true;
      };

      actionsRef.current = {
        triggerPulse: (celebrate: boolean) => {
          scaleSpring = {
            value: celebrate ? 0.8 : 0.9,
            velocity: celebrate ? 6.2 : 3.2,
          };
          spinImpulse = celebrate ? 9.5 : 2.8;
          flashIntensity = celebrate ? 0.55 : 0.18;
          spawnBurst(celebrate);
        },
        setCameraPreset: (preset: CameraPreset) => {
          const targetPreset = CAMERA_PRESETS[preset];
          transitionTarget = {
            pos: targetPreset.pos.clone(),
            target: targetPreset.target.clone(),
          };
        },
      };

      // Cancel camera preset transition whenever user grabs controls
      const handleControlStart = () => {
        transitionTarget = null;
      };
      controls.addEventListener('start', handleControlStart);

      // Raycasting click vs drag discrimination
      let pointerDownX = 0;
      let pointerDownY = 0;
      let lastHoverCheck = 0;

      const updatePointer = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      };

      const handlePointerDown = (e: PointerEvent) => {
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
      };

      const handlePointerMove = (e: PointerEvent) => {
        const now = performance.now();
        if (now - lastHoverCheck < 50) return;
        lastHoverCheck = now;
        updatePointer(e.clientX, e.clientY);
        _raycaster.setFromCamera(_pointer, camera);
        const hits = _raycaster.intersectObject(assembly.hitProxy, false);
        const isHit = hits.length > 0;
        if (isHit !== hovered) {
          hovered = isHit;
          renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab';
        }
      };

      const handlePointerUp = (e: PointerEvent) => {
        const dx = e.clientX - pointerDownX;
        const dy = e.clientY - pointerDownY;
        if (Math.hypot(dx, dy) > 6) return; // User orbited camera

        updatePointer(e.clientX, e.clientY);
        _raycaster.setFromCamera(_pointer, camera);
        const hits = _raycaster.intersectObject(assembly.hitProxy, false);
        if (hits.length > 0) {
          onClickRef.current();
        }
      };

      renderer.domElement.style.cursor = 'grab';
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      // WebGL context safety
      const handleContextLost = (event: Event) => {
        event.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      // Responsive resize handler
      const handleResize = () => {
        const nextW = container.clientWidth || window.innerWidth;
        const nextH = container.clientHeight || window.innerHeight;
        if (nextW === 0 || nextH === 0) return;
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH);
      };
      window.addEventListener('resize', handleResize);

      // Pre-warm shaders on hardware GPUs
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Animation loop with software-WebGL afterDraw pacing
      let disposed = false;
      let frameId = 0;
      const clock = new THREE.Clock();
      let elapsed = 0;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 90);
        }
      };

      const tick = () => {
        if (disposed) return;

        const dt = Math.min(clock.getDelta(), 0.05);
        elapsed += dt;

        // Gentle museum levitation & soft yaw breathing
        const hoverScale = hovered && canClickRef.current ? 1.045 : hovered ? 1.02 : 1.0;
        scaleSpring = stepSpring(scaleSpring, hoverScale, 210, 15, dt);
        const bobOffset = Math.sin(elapsed * 1.45) * 0.07;

        // Decay spin impulse smoothly
        spinImpulse = THREE.MathUtils.damp(spinImpulse, 0, 5.0, dt);
        extraSpinAngle += spinImpulse * dt;

        assembly.bananaGroup.position.y = baseBananaY + bobOffset;
        assembly.bananaGroup.rotation.y =
          baseBananaRotY + extraSpinAngle + Math.sin(elapsed * 0.55) * 0.14;
        // Squash/stretch subtly preserves visual volume on top of 0.92 base scale
        const sy = scaleSpring.value * 0.92;
        const sxz = (1 / Math.sqrt(Math.max(0.5, scaleSpring.value))) * 0.92;
        assembly.bananaGroup.scale.set(
          THREE.MathUtils.lerp(sxz, sy, 0.35),
          sy,
          THREE.MathUtils.lerp(sxz, sy, 0.35),
        );

        // Contact shadow tracks banana height smoothly
        const shadowScale = 1 - bobOffset * 0.9;
        assembly.shadowDisc.scale.setScalar(shadowScale);

        // Emissive warm highlight decay
        flashIntensity = THREE.MathUtils.damp(flashIntensity, 0, 6.5, dt);
        assembly.peelMaterial.emissiveIntensity =
          flashIntensity + (hovered && canClickRef.current ? 0.05 : 0);

        // Subtle ambient pollen drift
        const posAttr = motesGeom.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < MOTES_COUNT; i++) {
          posAttr.setY(i, motesBaseY[i] + Math.sin(elapsed * 0.9 + motesPhase[i]) * 0.14);
        }
        posAttr.needsUpdate = true;
        motesPoints.rotation.y = elapsed * 0.055;

        // Update coin burst particles
        if (activeBurst) {
          let anyAlive = false;
          for (let i = 0; i < BURST_COUNT; i++) {
            const p = particles[i];
            if (p.life < p.maxLife && p.scale > 0) {
              anyAlive = true;
              p.life += dt;
              const progress = p.life / p.maxLife;
              p.vel.y -= 7.8 * dt;
              p.pos.addScaledVector(p.vel, dt);
              p.rot.x += p.rotVel.x * dt;
              p.rot.y += p.rotVel.y * dt;
              p.rot.z += p.rotVel.z * dt;
              const s = p.scale * Math.max(0, 1 - Math.pow(progress, 2.2));
              _dummy.position.copy(p.pos);
              _dummy.rotation.copy(p.rot);
              _dummy.scale.setScalar(s);
              _dummy.updateMatrix();
              burstMesh.setMatrixAt(i, _dummy.matrix);
            } else {
              burstMesh.setMatrixAt(i, _zeroMatrix);
            }
          }
          burstMesh.instanceMatrix.needsUpdate = true;
          activeBurst = anyAlive;
        }

        // Smooth camera preset transition
        if (transitionTarget) {
          const factor = 1 - Math.exp(-6.5 * dt);
          camera.position.lerp(transitionTarget.pos, factor);
          controls.target.lerp(transitionTarget.target, factor);
          if (
            camera.position.distanceTo(transitionTarget.pos) < 0.02 &&
            controls.target.distanceTo(transitionTarget.target) < 0.02
          ) {
            camera.position.copy(transitionTarget.pos);
            controls.target.copy(transitionTarget.target);
            transitionTarget = null;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        window.removeEventListener('resize', handleResize);
        controls.removeEventListener('start', handleControlStart);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.dispose();
        assembly.dispose();
        textures.dispose();
        floorGeom.dispose();
        floorMat.dispose();
        motesGeom.dispose();
        motesMat.dispose();
        coinGeom.dispose();
        coinMat.dispose();
        envTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    return (
      <div className="relative h-full w-full select-none overflow-hidden">
        <div ref={mountRef} className="h-full w-full" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#f4efe4] px-6 text-center">
            <div className="max-w-sm space-y-3">
              <h2 className="font-display text-2xl font-semibold text-[#262018]">
                3D view paused
              </h2>
              <p className="text-sm text-[#615648]">
                WebGL graphics context is unavailable right now. You can still use the button below to click the global banana.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
