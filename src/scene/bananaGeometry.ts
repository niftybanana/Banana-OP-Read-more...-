import * as THREE from 'three';
import type { BananaTextureSet } from './bananaTextures';

/**
 * Defines the cross-section radius envelope of a classic Cavendish banana.
 * t = 0 is the blossom tip (bottom), t = 1 is the shoulder joining the stem (top).
 */
function bananaRadiusAt(t: number): number {
  if (t <= 0.0) return 0.018;
  if (t >= 1.0) return 0.088;
  // Smooth plump body tapering into a snug neck and rounded tip
  const body = Math.sin(Math.pow(t, 0.86) * Math.PI);
  const tipFill = Math.pow(Math.min(t / 0.14, 1), 0.52);
  const neckLift = t > 0.72 ? Math.pow((t - 0.72) / 0.28, 1.8) * 0.07 : 0;
  return 0.02 + Math.pow(body, 0.52) * 0.345 * tipFill + neckLift;
}

/**
 * Builds a realistic curved 5-lobed banana peel BufferGeometry with clean UVs
 * aligned longitudinally from blossom end (v = 0) to stem crown (v = 1).
 */
function createBananaPeelGeometry(curve: THREE.CatmullRomCurve3): THREE.BufferGeometry {
  const tubularSegments = 56;
  const radialSegments = 30;
  const frames = curve.computeFrenetFrames(tubularSegments, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const baseRadius = bananaRadiusAt(t);
    // Ridges are strongest along the plump body and soften at the very ends
    const ribStrength = 0.075 * Math.sin(t * Math.PI);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      // 5 rounded ridges matching a real Cavendish banana cross-section
      const lobe = 1 + ribStrength * Math.cos(5 * theta);
      // Slight gentle oval flattening along the curve plane
      const ovalX = 0.94;
      const ovalY = 1.05;
      const r = baseRadius * lobe;

      const cosT = Math.cos(theta) * ovalX;
      const sinT = Math.sin(theta) * ovalY;

      vertex.copy(center).addScaledVector(N, r * cosT).addScaledVector(B, r * sinT);
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(u, t);
    }
  }

  const rowStride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * rowStride + j;
      const b = (i + 1) * rowStride + j;
      const c = (i + 1) * rowStride + (j + 1);
      const d = i * rowStride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a small curved patch geometry flush on the front (+Z) banana cheek for the "$1 GLOBAL" sticker.
 */
function createStickerPatchGeometry(curve: THREE.CatmullRomCurve3): THREE.BufferGeometry {
  const segU = 12;
  const segV = 12;
  const tMin = 0.455;
  const tMax = 0.585;
  const frames = curve.computeFrenetFrames(56, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertex = new THREE.Vector3();
  const sample = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);

  // Pick whichever angle around the curve cross-section points most strongly toward +Z
  const midIdx = Math.round(0.52 * 56);
  const midN = frames.normals[midIdx];
  const midB = frames.binormals[midIdx];
  const thetaCenter = Math.atan2(midB.dot(zAxis), midN.dot(zAxis));
  const thetaSpan = 1.24;

  for (let i = 0; i <= segV; i++) {
    const v = i / segV;
    const t = tMin + (tMax - tMin) * v;
    const frameIndex = Math.round(t * 56);
    const center = curve.getPointAt(t);
    const N = frames.normals[frameIndex];
    const B = frames.binormals[frameIndex];
    const baseRadius = bananaRadiusAt(t);
    const ribStrength = 0.075 * Math.sin(t * Math.PI);

    for (let j = 0; j <= segU; j++) {
      const u = j / segU;
      const theta = thetaCenter + (u - 0.5) * thetaSpan;
      const lobe = 1 + ribStrength * Math.cos(5 * theta);
      const r = baseRadius * lobe + 0.012; // clear outward offset above peel

      const cosT = Math.cos(theta) * 0.94;
      const sinT = Math.sin(theta) * 1.05;
      sample.copy(N).multiplyScalar(r * cosT).addScaledVector(B, r * sinT);
      vertex.copy(center).add(sample);
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let i = 0; i < segV; i++) {
    for (let j = 0; j < segU; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export interface BananaAssembly {
  bananaGroup: THREE.Group;
  peelMaterial: THREE.MeshPhysicalMaterial;
  hitProxy: THREE.Mesh;
  pedestalGroup: THREE.Group;
  shadowDisc: THREE.Mesh;
  dispose: () => void;
}

export function buildBananaAssembly(
  textures: BananaTextureSet,
  castShadows: boolean,
): BananaAssembly {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const bananaGroup = new THREE.Group();
  bananaGroup.name = 'HeroBanana';

  // Iconic graceful standing banana crescent curve
  const bodyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.92, 0.0),
    new THREE.Vector3(0.08, -0.58, 0.0),
    new THREE.Vector3(0.32, -0.1, 0.0),
    new THREE.Vector3(0.28, 0.44, 0.0),
    new THREE.Vector3(0.02, 0.88, 0.0),
    new THREE.Vector3(-0.2, 1.12, 0.0),
  ]);

  // 1. Primary sculpted banana peel
  const peelGeom = createBananaPeelGeometry(bodyCurve);
  geometries.push(peelGeom);
  const peelMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.peelMap,
    roughnessMap: textures.peelRoughnessMap,
    bumpMap: textures.peelBumpMap,
    bumpScale: 0.011,
    roughness: 0.68,
    metalness: 0.0,
    clearcoat: 0.08,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.42,
    emissive: new THREE.Color(0xffc81a),
    emissiveIntensity: 0.0,
  });
  materials.push(peelMaterial);

  const peelMesh = new THREE.Mesh(peelGeom, peelMaterial);
  peelMesh.castShadow = castShadows;
  peelMesh.receiveShadow = castShadows;
  bananaGroup.add(peelMesh);

  // 2. Sculpted transition collar at the top neck
  const topPoint = bodyCurve.getPointAt(1.0);
  const topTangent = bodyCurve.getTangentAt(1.0).normalize();
  const collarProfile = [
    new THREE.Vector2(0.0, -0.04),
    new THREE.Vector2(0.089, -0.03),
    new THREE.Vector2(0.095, 0.01),
    new THREE.Vector2(0.072, 0.065),
    new THREE.Vector2(0.066, 0.09),
    new THREE.Vector2(0.0, 0.09),
  ];
  const collarGeom = new THREE.LatheGeometry(collarProfile, 18);
  geometries.push(collarGeom);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x6e6a2e,
    roughness: 0.78,
    metalness: 0.0,
  });
  materials.push(collarMat);
  const collarMesh = new THREE.Mesh(collarGeom, collarMat);
  collarMesh.position.copy(topPoint);
  collarMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), topTangent);
  collarMesh.castShadow = castShadows;
  bananaGroup.add(collarMesh);

  // 3. Woody curved fibrous stem (pedicel)
  const stemStart = topPoint.clone().addScaledVector(topTangent, 0.06);
  const stemCurve = new THREE.CatmullRomCurve3([
    stemStart,
    stemStart.clone().add(new THREE.Vector3(-0.08, 0.14, 0.0)),
    stemStart.clone().add(new THREE.Vector3(-0.18, 0.25, 0.01)),
    stemStart.clone().add(new THREE.Vector3(-0.29, 0.31, 0.02)),
  ]);
  const stemGeom = new THREE.TubeGeometry(stemCurve, 18, 0.056, 12, false);
  geometries.push(stemGeom);
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stemMap,
    roughness: 0.9,
    metalness: 0.0,
  });
  materials.push(stemMat);
  const stemMesh = new THREE.Mesh(stemGeom, stemMat);
  stemMesh.castShadow = castShadows;
  bananaGroup.add(stemMesh);

  // 4. Flat woody cut cap at end of stem
  const stemEnd = stemCurve.getPointAt(1.0);
  const stemEndDir = stemCurve.getTangentAt(1.0).normalize();
  const capGeom = new THREE.CylinderGeometry(0.059, 0.056, 0.035, 12);
  geometries.push(capGeom);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x2e2214,
    roughness: 0.96,
    metalness: 0.0,
  });
  materials.push(capMat);
  const capMesh = new THREE.Mesh(capGeom, capMat);
  capMesh.position.copy(stemEnd);
  capMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), stemEndDir);
  capMesh.castShadow = castShadows;
  bananaGroup.add(capMesh);

  // 5. Dark blossom scar tip (perianth remnant)
  const bottomPoint = bodyCurve.getPointAt(0.0);
  const bottomTangent = bodyCurve.getTangentAt(0.0).normalize().negate();
  const tipProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.048, 0.032),
    new THREE.Vector2(0.032, 0.068),
    new THREE.Vector2(0.0, 0.072),
  ];
  const tipGeom = new THREE.LatheGeometry(tipProfile, 12);
  geometries.push(tipGeom);
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x2d1f14,
    roughness: 0.95,
    metalness: 0.0,
  });
  materials.push(tipMat);
  const tipMesh = new THREE.Mesh(tipGeom, tipMat);
  tipMesh.position.copy(bottomPoint);
  tipMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bottomTangent);
  tipMesh.castShadow = castShadows;
  bananaGroup.add(tipMesh);

  // 6. Iconic oval "$1 GLOBAL" produce sticker flush on the front cheek
  const stickerGeom = createStickerPatchGeometry(bodyCurve);
  geometries.push(stickerGeom);
  const stickerMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.stickerMap,
    transparent: true,
    alphaTest: 0.45,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.35,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(stickerMat);
  const stickerMesh = new THREE.Mesh(stickerGeom, stickerMat);
  bananaGroup.add(stickerMesh);

  // Center banana cleanly above pedestal with generous top/bottom margin
  bananaGroup.rotation.y = -0.22;
  bananaGroup.rotation.z = 0.06;
  bananaGroup.scale.setScalar(0.92);
  bananaGroup.position.set(0, 1.54, 0);

  // 7. Invisible generous raycast hit proxy attached to bananaGroup
  const proxyGeom = new THREE.CapsuleGeometry(0.56, 1.65, 6, 12);
  geometries.push(proxyGeom);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  materials.push(proxyMat);
  const hitProxy = new THREE.Mesh(proxyGeom, proxyMat);
  hitProxy.position.set(0.08, 0.14, 0);
  hitProxy.rotation.z = -0.06;
  bananaGroup.add(hitProxy);

  // 8. Grounded collector's travertine & brushed brass pedestal (bottom-center at y = 0)
  const pedestalGroup = new THREE.Group();
  pedestalGroup.name = 'CollectorPedestal';

  // Dark walnut plinth base
  const walnutGeom = new THREE.CylinderGeometry(1.52, 1.58, 0.12, 48);
  geometries.push(walnutGeom);
  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0x3b2d20,
    roughness: 0.62,
    metalness: 0.05,
  });
  materials.push(walnutMat);
  const walnutBase = new THREE.Mesh(walnutGeom, walnutMat);
  walnutBase.position.y = 0.06;
  walnutBase.receiveShadow = castShadows;
  walnutBase.castShadow = castShadows;
  pedestalGroup.add(walnutBase);

  // Honed travertine lathe-turned plinth (top flush at y = 0.36)
  const plinthPoints = [
    new THREE.Vector2(0.0, 0.12),
    new THREE.Vector2(1.42, 0.12),
    new THREE.Vector2(1.42, 0.18),
    new THREE.Vector2(1.36, 0.24),
    new THREE.Vector2(1.36, 0.33),
    new THREE.Vector2(1.32, 0.36),
    new THREE.Vector2(0.0, 0.36),
  ];
  const plinthGeom = new THREE.LatheGeometry(plinthPoints, 56);
  geometries.push(plinthGeom);
  const travertineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.travertineMap,
    bumpMap: textures.travertineBumpMap,
    bumpScale: 0.006,
    roughness: 0.82,
    metalness: 0.0,
  });
  materials.push(travertineMat);
  const plinthMesh = new THREE.Mesh(plinthGeom, travertineMat);
  plinthMesh.receiveShadow = castShadows;
  plinthMesh.castShadow = castShadows;
  pedestalGroup.add(plinthMesh);

  // Brushed brass trim ring wrapped around upper shoulder
  const brassGeom = new THREE.TorusGeometry(1.365, 0.022, 16, 64);
  geometries.push(brassGeom);
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4aa45,
    metalness: 0.92,
    roughness: 0.24,
    anisotropy: 0.7,
    clearcoat: 0.2,
  });
  materials.push(brassMat);
  const brassRing = new THREE.Mesh(brassGeom, brassMat);
  brassRing.rotation.x = Math.PI / 2;
  brassRing.position.y = 0.305;
  brassRing.castShadow = castShadows;
  pedestalGroup.add(brassRing);

  // Inner brass inlay circle on top face (offset >= 0.005 to avoid z-fighting)
  const inlayGeom = new THREE.RingGeometry(0.94, 0.965, 64);
  geometries.push(inlayGeom);
  const inlayMat = new THREE.MeshStandardMaterial({
    color: 0xc99f3c,
    metalness: 0.9,
    roughness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(inlayMat);
  const inlayRing = new THREE.Mesh(inlayGeom, inlayMat);
  inlayRing.rotation.x = -Math.PI / 2;
  inlayRing.position.y = 0.365;
  pedestalGroup.add(inlayRing);

  // Soft radial contact shadow disc directly beneath the levitating banana
  const shadowGeom = new THREE.CircleGeometry(1.15, 32);
  geometries.push(shadowGeom);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  materials.push(shadowMat);
  const shadowDisc = new THREE.Mesh(shadowGeom, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.376; // >= 0.015 above top surface
  pedestalGroup.add(shadowDisc);

  return {
    bananaGroup,
    peelMaterial,
    hitProxy,
    pedestalGroup,
    shadowDisc,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
