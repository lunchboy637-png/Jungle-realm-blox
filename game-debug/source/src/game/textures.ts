import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface ProceduralTexturePack {
  terrainDetail: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  glowParticle: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  // 1. High-resolution 512x512 organic soil/grass/sand micro-grain albedo texture
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 512;
  tCanvas.height = 512;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.fillStyle = '#e7ebe5';
  tCtx.fillRect(0, 0, 512, 512);
  const rand1 = seededRand(42);
  for (let i = 0; i < 16000; i++) {
    const x = rand1() * 512;
    const y = rand1() * 512;
    const sz = 1 + rand1() * 4.2;
    const v = 188 + Math.floor(rand1() * 64);
    tCtx.fillStyle = `rgba(${v},${v + 6},${v - 6},0.26)`;
    tCtx.fillRect(x, y, sz, sz);
  }
  // Organic grass blades / soft dapple tufts
  for (let i = 0; i < 2400; i++) {
    const x = rand1() * 512;
    const y = rand1() * 512;
    tCtx.strokeStyle = rand1() > 0.5 ? 'rgba(130,175,115,0.22)' : 'rgba(92,126,84,0.18)';
    tCtx.lineWidth = 1.2;
    tCtx.beginPath();
    tCtx.moveTo(x, y);
    tCtx.lineTo(x + (rand1() - 0.5) * 4, y - 4 - rand1() * 5);
    tCtx.stroke();
  }
  const terrainDetail = new THREE.CanvasTexture(tCanvas);
  terrainDetail.wrapS = THREE.RepeatWrapping;
  terrainDetail.wrapT = THREE.RepeatWrapping;
  terrainDetail.repeat.set(52, 52);
  terrainDetail.colorSpace = THREE.SRGBColorSpace;
  terrainDetail.anisotropy = maxAnisotropy;

  // 2. High-res 512x512 terrain bump map
  const tbCanvas = document.createElement('canvas');
  tbCanvas.width = 512;
  tbCanvas.height = 512;
  const tbCtx = tbCanvas.getContext('2d')!;
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 512, 512);
  const rand2 = seededRand(137);
  for (let i = 0; i < 14000; i++) {
    const x = rand2() * 512;
    const y = rand2() * 512;
    const sz = 1.5 + rand2() * 5.0;
    const v = 55 + Math.floor(rand2() * 145);
    tbCtx.fillStyle = `rgba(${v},${v},${v},0.34)`;
    tbCtx.fillRect(x, y, sz, sz);
  }
  const terrainBump = new THREE.CanvasTexture(tbCanvas);
  terrainBump.wrapS = THREE.RepeatWrapping;
  terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(52, 52);
  terrainBump.anisotropy = maxAnisotropy;

  // 3. Carved ancient ruin stone (512x512 weathered masonry + moss)
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 512;
  sCanvas.height = 512;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.fillStyle = '#9c968e';
  sCtx.fillRect(0, 0, 512, 512);
  const rand3 = seededRand(99);
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    const offset = row % 2 === 0 ? 0 : 32;
    for (let col = -1; col < 9; col++) {
      const x = col * 64 + offset;
      const shade = 142 + Math.floor(rand3() * 44);
      sCtx.fillStyle = `rgb(${shade},${shade - 3},${shade - 9})`;
      sCtx.fillRect(x + 2, y + 2, 60, 60);
      if (rand3() > 0.38) {
        sCtx.fillStyle = `rgba(56,118,58,${0.18 + rand3() * 0.28})`;
        sCtx.beginPath();
        sCtx.arc(x + 12 + rand3() * 38, y + 48, 8 + rand3() * 14, 0, Math.PI * 2);
        sCtx.fill();
      }
    }
  }
  const stoneMap = new THREE.CanvasTexture(sCanvas);
  stoneMap.wrapS = THREE.RepeatWrapping;
  stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.colorSpace = THREE.SRGBColorSpace;
  stoneMap.anisotropy = maxAnisotropy;

  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 512;
  sbCanvas.height = 512;
  const sbCtx = sbCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#909090';
  sbCtx.fillRect(0, 0, 512, 512);
  sbCtx.strokeStyle = '#252525';
  sbCtx.lineWidth = 4;
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    sbCtx.beginPath();
    sbCtx.moveTo(0, y);
    sbCtx.lineTo(512, y);
    sbCtx.stroke();
    const offset = row % 2 === 0 ? 0 : 32;
    for (let col = 0; col < 9; col++) {
      const x = col * 64 + offset;
      sbCtx.beginPath();
      sbCtx.moveTo(x, y);
      sbCtx.lineTo(x, y + 64);
      sbCtx.stroke();
    }
  }
  const stoneBump = new THREE.CanvasTexture(sbCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.anisotropy = maxAnisotropy;

  // 4. Palm & jungle bark rings (256x512 crisp fibrous bark)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#634733';
  bCtx.fillRect(0, 0, 256, 512);
  const rand4 = seededRand(211);
  for (let y = 0; y < 512; y += 8) {
    const c = 76 + Math.floor(rand4() * 38);
    bCtx.fillStyle = `rgb(${c},${Math.floor(c * 0.72)},${Math.floor(c * 0.48)})`;
    bCtx.fillRect(0, y, 256, 5);
    bCtx.fillStyle = 'rgba(26,16,10,0.42)';
    bCtx.fillRect(0, y + 5, 256, 2);
  }
  for (let i = 0; i < 650; i++) {
    bCtx.fillStyle = `rgba(38,24,14,${0.12 + rand4() * 0.25})`;
    bCtx.fillRect(rand4() * 256, rand4() * 512, 2, 10 + rand4() * 18);
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.anisotropy = maxAnisotropy;

  // 5. Wooden dock planks
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 256;
  wCanvas.height = 256;
  const wCtx = wCanvas.getContext('2d')!;
  wCtx.fillStyle = '#7c5335';
  wCtx.fillRect(0, 0, 256, 256);
  const rand5 = seededRand(71);
  for (let i = 0; i < 8; i++) {
    const y = i * 32;
    const tone = 112 + Math.floor(rand5() * 34);
    wCtx.fillStyle = `rgb(${tone},${Math.floor(tone * 0.68)},${Math.floor(tone * 0.42)})`;
    wCtx.fillRect(0, y + 1, 256, 29);
    wCtx.fillStyle = '#331f12';
    wCtx.fillRect(0, y + 30, 256, 2);
  }
  const woodMap = new THREE.CanvasTexture(wCanvas);
  woodMap.wrapS = THREE.RepeatWrapping;
  woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.anisotropy = maxAnisotropy;

  // 6. Soft radial contact shadow
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cCtx = cCanvas.getContext('2d')!;
  const grad = cCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6,18,16,0.58)');
  grad.addColorStop(0.55, 'rgba(6,18,16,0.22)');
  grad.addColorStop(1, 'rgba(6,18,16,0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCanvas);

  // 7. Firefly / Starlight particle glow sprite
  const gCanvas = document.createElement('canvas');
  gCanvas.width = 64;
  gCanvas.height = 64;
  const gCtx = gCanvas.getContext('2d')!;
  const gGrad = gCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  gGrad.addColorStop(0, 'rgba(255,255,255,1)');
  gGrad.addColorStop(0.35, 'rgba(167,243,208,0.88)');
  gGrad.addColorStop(1, 'rgba(16,185,129,0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 64, 64);
  const glowParticle = new THREE.CanvasTexture(gCanvas);
  glowParticle.colorSpace = THREE.SRGBColorSpace;

  return {
    terrainDetail,
    terrainBump,
    stoneMap,
    stoneBump,
    barkMap,
    woodMap,
    contactShadow,
    glowParticle,
    dispose: () => {
      terrainDetail.dispose();
      terrainBump.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
      barkMap.dispose();
      woodMap.dispose();
      contactShadow.dispose();
      glowParticle.dispose();
    },
  };
}
