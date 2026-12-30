import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BananaTextureSet {
  peelMap: THREE.CanvasTexture;
  peelRoughnessMap: THREE.CanvasTexture;
  peelBumpMap: THREE.CanvasTexture;
  stemMap: THREE.CanvasTexture;
  stickerMap: THREE.CanvasTexture;
  travertineMap: THREE.CanvasTexture;
  travertineBumpMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  moteMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createBananaTextureSet(maxAnisotropy: number): BananaTextureSet {
  const textures: THREE.CanvasTexture[] = [];
  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeat = false) => {
    tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 8));
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Banana peel albedo (v = 0 blossom bottom -> v = 1 stem top)
  const peelCanvas = document.createElement('canvas');
  peelCanvas.width = 512;
  peelCanvas.height = 512;
  const pCtx = peelCanvas.getContext('2d')!;
  const grad = pCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#362712');
  grad.addColorStop(0.04, '#6b7a29');
  grad.addColorStop(0.11, '#c8ae18');
  grad.addColorStop(0.24, '#f0be0a');
  grad.addColorStop(0.55, '#f2b800');
  grad.addColorStop(0.8, '#dda200');
  grad.addColorStop(0.9, '#93962a');
  grad.addColorStop(0.96, '#4c431b');
  grad.addColorStop(1.0, '#2e2212');
  pCtx.fillStyle = grad;
  pCtx.fillRect(0, 0, 512, 512);

  // Crisp longitudinal ridge shading (5 banana lobes around u)
  for (let i = 0; i < 5; i++) {
    const center = ((i + 0.5) / 5) * 512;
    const ridgeGrad = pCtx.createLinearGradient(center - 51, 0, center + 51, 0);
    ridgeGrad.addColorStop(0, 'rgba(110, 68, 0, 0.28)');
    ridgeGrad.addColorStop(0.32, 'rgba(255, 224, 64, 0.08)');
    ridgeGrad.addColorStop(0.5, 'rgba(255, 232, 92, 0.20)');
    ridgeGrad.addColorStop(0.68, 'rgba(255, 224, 64, 0.06)');
    ridgeGrad.addColorStop(1, 'rgba(110, 68, 0, 0.28)');
    pCtx.fillStyle = ridgeGrad;
    pCtx.fillRect(center - 52, 0, 104, 512);
  }

  // Fine organic vertical fibers
  const rand = mulberry32(4217);
  for (let i = 0; i < 280; i++) {
    const x = rand() * 512;
    const y = rand() * 440 + 36;
    const h = rand() * 95 + 30;
    const alpha = 0.02 + rand() * 0.07;
    pCtx.fillStyle = rand() > 0.45 ? `rgba(110, 72, 4, ${alpha})` : `rgba(255, 235, 110, ${alpha})`;
    pCtx.fillRect(x, y, 1 + rand() * 1.4, h);
  }

  // Tiny natural ripe sugar speckles / lenticels
  for (let i = 0; i < 460; i++) {
    const x = rand() * 512;
    const y = 36 + rand() * 440;
    const r = 0.7 + rand() * 2.1;
    const alpha = 0.16 + rand() * 0.42;
    pCtx.beginPath();
    pCtx.fillStyle = `rgba(68, 42, 12, ${alpha})`;
    pCtx.ellipse(x, y, r, r * (0.7 + rand() * 0.9), rand() * Math.PI, 0, Math.PI * 2);
    pCtx.fill();
  }

  // Slightly darker scuff patches near the ridge peaks
  for (let i = 0; i < 18; i++) {
    const lobe = Math.floor(rand() * 5);
    const x = (lobe / 5) * 512 + (rand() - 0.5) * 14;
    const y = 90 + rand() * 330;
    const rx = 5 + rand() * 10;
    const ry = 10 + rand() * 24;
    const scuff = pCtx.createRadialGradient(x, y, 1, x, y, ry);
    scuff.addColorStop(0, 'rgba(92, 62, 22, 0.24)');
    scuff.addColorStop(1, 'rgba(92, 62, 22, 0)');
    pCtx.fillStyle = scuff;
    pCtx.beginPath();
    pCtx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
    pCtx.fill();
  }

  const peelMap = register(new THREE.CanvasTexture(peelCanvas), true);

  // 2. Banana peel roughness & bump maps (linear space)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = 'rgb(112,112,112)'; // ~0.44 base waxy peel
  rCtx.fillRect(0, 0, 256, 256);
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, 256, 256);

  const rand2 = mulberry32(9912);
  for (let i = 0; i < 1800; i++) {
    const x = rand2() * 256;
    const y = rand2() * 256;
    const rad = 0.8 + rand2() * 2.2;
    const vR = Math.floor(96 + rand2() * 48);
    rCtx.fillStyle = `rgba(${vR},${vR},${vR},0.45)`;
    rCtx.fillRect(x, y, rad, rad * 1.4);

    const vB = Math.floor(110 + rand2() * 36);
    bCtx.fillStyle = `rgba(${vB},${vB},${vB},0.5)`;
    bCtx.beginPath();
    bCtx.arc(x, y, rad * 0.65, 0, Math.PI * 2);
    bCtx.fill();
  }
  // Rougher matte tips
  const tipRoughTop = rCtx.createLinearGradient(0, 0, 0, 24);
  tipRoughTop.addColorStop(0, 'rgb(215,215,215)');
  tipRoughTop.addColorStop(1, 'rgba(215,215,215,0)');
  rCtx.fillStyle = tipRoughTop;
  rCtx.fillRect(0, 0, 256, 24);
  const tipRoughBot = rCtx.createLinearGradient(0, 232, 0, 256);
  tipRoughBot.addColorStop(0, 'rgba(215,215,215,0)');
  tipRoughBot.addColorStop(1, 'rgb(215,215,215)');
  rCtx.fillStyle = tipRoughBot;
  rCtx.fillRect(0, 232, 256, 24);

  const peelRoughnessMap = register(new THREE.CanvasTexture(roughCanvas), false);
  const peelBumpMap = register(new THREE.CanvasTexture(bumpCanvas), false);

  // 3. Woody fibrous stem texture
  const stemCanvas = document.createElement('canvas');
  stemCanvas.width = 128;
  stemCanvas.height = 128;
  const sCtx = stemCanvas.getContext('2d')!;
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 128);
  sGrad.addColorStop(0, '#5a5027');
  sGrad.addColorStop(0.45, '#4b3b22');
  sGrad.addColorStop(1, '#2f2213');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const rand3 = mulberry32(1337);
  for (let i = 0; i < 160; i++) {
    sCtx.fillStyle = rand3() > 0.5 ? 'rgba(30,20,10,0.28)' : 'rgba(128,108,62,0.18)';
    sCtx.fillRect(rand3() * 128, 0, 1 + rand3() * 2, 128);
  }
  const stemMap = register(new THREE.CanvasTexture(stemCanvas), true);

  // 4. Produce sticker texture ("$1 GLOBAL")
  const stCanvas = document.createElement('canvas');
  stCanvas.width = 256;
  stCanvas.height = 192;
  const stCtx = stCanvas.getContext('2d')!;
  stCtx.clearRect(0, 0, 256, 192);
  stCtx.fillStyle = '#183b72';
  stCtx.beginPath();
  stCtx.ellipse(128, 96, 118, 86, 0, 0, Math.PI * 2);
  stCtx.fill();
  stCtx.lineWidth = 7;
  stCtx.strokeStyle = '#f2c938';
  stCtx.beginPath();
  stCtx.ellipse(128, 96, 108, 76, 0, 0, Math.PI * 2);
  stCtx.stroke();
  stCtx.fillStyle = '#f2c938';
  stCtx.font = 'bold 54px Georgia, serif';
  stCtx.textAlign = 'center';
  stCtx.textBaseline = 'middle';
  stCtx.fillText('$1', 128, 79);
  stCtx.fillStyle = '#f7f3ea';
  stCtx.font = '600 23px sans-serif';
  stCtx.fillText('GLOBAL', 128, 128);
  const stickerMap = register(new THREE.CanvasTexture(stCanvas), true);

  // 5. Honed travertine stone texture for pedestal
  const trCanvas = document.createElement('canvas');
  trCanvas.width = 512;
  trCanvas.height = 512;
  const tCtx = trCanvas.getContext('2d')!;
  tCtx.fillStyle = '#e6ddd0';
  tCtx.fillRect(0, 0, 512, 512);
  const trBump = document.createElement('canvas');
  trBump.width = 512;
  trBump.height = 512;
  const tbCtx = trBump.getContext('2d')!;
  tbCtx.fillStyle = 'rgb(132,132,132)';
  tbCtx.fillRect(0, 0, 512, 512);
  const rand4 = mulberry32(7711);
  for (let i = 0; i < 480; i++) {
    const y = rand4() * 512;
    const x = rand4() * 512;
    const w = 18 + rand4() * 140;
    const h = 1 + rand4() * 5;
    const tone = rand4();
    tCtx.fillStyle =
      tone > 0.55
        ? `rgba(210, 198, 180, ${0.14 + rand4() * 0.22})`
        : `rgba(246, 241, 232, ${0.18 + rand4() * 0.22})`;
    tCtx.fillRect(x, y, w, h);

    const bVal = tone > 0.55 ? 102 : 148;
    tbCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.3)`;
    tbCtx.fillRect(x, y, w, h);
  }
  // Tiny natural stone pores
  for (let i = 0; i < 900; i++) {
    const x = rand4() * 512;
    const y = rand4() * 512;
    const w = 1 + rand4() * 6;
    tCtx.fillStyle = `rgba(176, 162, 142, ${0.08 + rand4() * 0.14})`;
    tCtx.fillRect(x, y, w, 1.2);
    tbCtx.fillStyle = 'rgba(72,72,72,0.4)';
    tbCtx.fillRect(x, y, w, 1.2);
  }
  const travertineMap = register(new THREE.CanvasTexture(trCanvas), true, true);
  const travertineBumpMap = register(new THREE.CanvasTexture(trBump), false, true);

  // 6. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(128, 128, 8, 128, 128, 120);
  shGrad.addColorStop(0, 'rgba(46, 34, 18, 0.58)');
  shGrad.addColorStop(0.45, 'rgba(46, 34, 18, 0.24)');
  shGrad.addColorStop(1, 'rgba(46, 34, 18, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = register(new THREE.CanvasTexture(shCanvas), true);

  // 7. Soft circular bokeh mote sprite
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 64;
  mCanvas.height = 64;
  const mCtx = mCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  mGrad.addColorStop(0, 'rgba(218, 166, 38, 0.95)');
  mGrad.addColorStop(0.5, 'rgba(218, 166, 38, 0.35)');
  mGrad.addColorStop(1, 'rgba(218, 166, 38, 0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 64, 64);
  const moteMap = register(new THREE.CanvasTexture(mCanvas), true);

  return {
    peelMap,
    peelRoughnessMap,
    peelBumpMap,
    stemMap,
    stickerMap,
    travertineMap,
    travertineBumpMap,
    contactShadowMap,
    moteMap,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
