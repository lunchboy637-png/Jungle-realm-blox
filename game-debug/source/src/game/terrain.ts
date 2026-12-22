import { WATER_LEVEL } from './catalog';

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.03;
    amp *= 0.5;
  }
  return value;
}

function radialBump(x: number, z: number, cx: number, cz: number, r: number, power = 1.55): number {
  const dx = x - cx;
  const dz = z - cz;
  const d = Math.sqrt(dx * dx + dz * dz) / r;
  if (d >= 1) return 0;
  const t = 1 - d * d;
  return Math.pow(t, power);
}

/**
 * Shared analytical wave height synced 1:1 with the GLSL water vertex shader
 * so player buoyancy, diving, and underwater camera waterline match rendered swells.
 */
export function sampleWaveHeight(x: number, z: number, t: number, depth = 6): number {
  const shoreAtten = Math.min(1, Math.max(0, (depth + 0.25) / 1.4));
  const smooth = shoreAtten * shoreAtten * (3 - 2 * shoreAtten);
  let w = 0;
  w += Math.sin(x * 0.16 + z * 0.09 + t * 1.45) * 0.18;
  w += Math.sin(-x * 0.11 + z * 0.19 + t * 1.25) * 0.15;
  w += Math.sin(x * 0.28 - z * 0.22 + t * 1.95) * 0.08;
  w += Math.cos(-x * 0.34 - z * 0.17 + t * 2.15) * 0.06;
  return w * smooth;
}

/**
 * Expanded continuous heightfield for the Emerald Resonance jungle archipelago:
 * - Broad Central Emerald Sanctuary landmass around (8, 8)
 * - Towering Ancient Canopy Ridge plateau around (-74, -68) with waterfall cliffs
 * - Large Eastern Mistwood Atoll around (108, -52)
 * - Southern Coral Bay & sandy corner coves around (-52, 48) and (36, 62)
 * - Deep turquoise-to-sapphire ocean trenches (-14m to -21m) & deep waterfall plunge pool
 */
export function terrainHeightAt(x: number, z: number): number {
  // Deep ocean trench floor below sea level for real diving depth
  let h = -13.8;

  // 1. Broad Central Emerald Sanctuary continent
  const mainIsland = radialBump(x, z, 8, 8, 76, 1.32);
  h += mainIsland * 20.6;

  // East & south lush wings extending central jungle land
  h += radialBump(x, z, 42, 40, 48, 1.45) * 18.2;
  h += radialBump(x, z, -24, -14, 42, 1.45) * 16.5;
  h += radialBump(x, z, 36, -18, 36, 1.5) * 15.4;

  // Gently sloping golden sandy corner beaches & cove spits
  h += radialBump(x, z, -4, 34, 24, 1.9) * 12.6;
  h += radialBump(x, z, 34, 22, 22, 1.9) * 11.4;
  h += radialBump(x, z, -30, 12, 22, 1.85) * 11.6;
  h += radialBump(x, z, 72, -16, 22, 1.85) * 11.8;
  h += radialBump(x, z, -48, -26, 22, 1.85) * 11.2;

  // Smooth central arrival plaza around (4,5) -> (18,14)
  const plazaFlat = radialBump(x, z, 8, 8, 22, 2.1);
  h = h * (1 - plazaFlat * 0.68) + 4.8 * (plazaFlat * 0.68);

  // 2. Massive Ancient Canopy Ridge highlands (scenic waterfall & gliding ridge)
  const canopyRidge = radialBump(x, z, -74, -68, 78, 1.32);
  h += canopyRidge * 35.8;
  h += radialBump(x, z, -110, -28, 52, 1.48) * 26.2;
  h += radialBump(x, z, -36, -104, 56, 1.42) * 27.6;

  // Canopy summit plateau
  const canopyTop = radialBump(x, z, -74, -68, 20, 2.2);
  h = h * (1 - canopyTop * 0.72) + 19.5 * (canopyTop * 0.72);

  // 3. Large Eastern Mistwood Atoll
  const mistwood = radialBump(x, z, 108, -52, 68, 1.36);
  h += mistwood * 23.6;
  h += radialBump(x, z, 134, -8, 46, 1.42) * 20.4;
  const mistwoodFlat = radialBump(x, z, 108, -52, 18, 2.1);
  h = h * (1 - mistwoodFlat * 0.68) + 7.2 * (mistwoodFlat * 0.68);

  // 4. Southern Coral Sandbar Archipelago
  const southIslet = radialBump(x, z, -52, 48, 42, 1.45);
  h += southIslet * 17.6;
  const farSouth = radialBump(x, z, 6, 86, 46, 1.44);
  h += farSouth * 19.2;
  const southEast = radialBump(x, z, 96, 68, 54, 1.4);
  h += southEast * 21.8;

  // 5. Distant panoramic ridge-peaks framing ultra-wide 16:4 horizon
  h += radialBump(x, z, 28, -148, 62, 1.38) * 33.0;
  h += radialBump(x, z, 165, -95, 58, 1.42) * 30.0;
  h += radialBump(x, z, -158, 58, 62, 1.42) * 29.0;
  h += radialBump(x, z, -110, 118, 54, 1.45) * 25.0;
  h += radialBump(x, z, 145, 118, 52, 1.45) * 26.0;

  // Deep Turquoise Lagoon coves & Grand Canopy Falls plunge pool carved right between islands
  const lagoonCarve1 = radialBump(x, z, -20, 32, 32, 1.78);
  const lagoonCarve2 = radialBump(x, z, 56, -24, 36, 1.75);
  const lagoonCarve3 = radialBump(x, z, -18, -38, 30, 1.82);
  const lagoonCarve4 = radialBump(x, z, 68, 34, 26, 1.82);
  const lagoonCarve5 = radialBump(x, z, -8, 60, 28, 1.8);
  const plungePool = radialBump(x, z, -22, -22, 19, 1.9);
  h -=
    lagoonCarve1 * 14.5 +
    lagoonCarve2 * 16.2 +
    lagoonCarve3 * 13.8 +
    lagoonCarve4 * 12.6 +
    lagoonCarve5 * 13.4 +
    plungePool * 12.5;

  // Rich organic topography detail across hills & seabed dunes
  const detail =
    fbm(x * 0.018, z * 0.018, 5) * 3.8 +
    fbm(x * 0.052, z * 0.052, 3) * 1.15 +
    fbm(x * 0.11, z * 0.11, 2) * 0.3;
  const detailMask = Math.max(
    0.22,
    1 - plazaFlat * 0.88 - mistwoodFlat * 0.72 - canopyTop * 0.78,
  );
  h += detail * detailMask;

  // Smoothly soften beach slopes near waterline so shorelines feel sandy and walkable
  if (h > -2.4 && h < 1.65) {
    const t = 1 - Math.abs(h + 0.35) / 2.05;
    if (t > 0) {
      h = h * (1 - t * 0.28) + -0.05 * (t * 0.28);
    }
  }

  // Smoothly sink outer horizon boundary into deep sapphire abyssal ocean
  const r = Math.sqrt(x * x + z * z);
  if (r > 195) {
    const t = Math.min(1, (r - 195) / 90);
    h = h * (1 - t) + -21.0 * t;
  }

  return h;
}

/**
 * Elevated arched stone sky-bridges linking the expanded landmasses seamlessly
 */
export const BRIDGE_SPANS = [
  {
    id: 'mistwood-bridge',
    ax: 38,
    az: -12,
    bx: 74,
    bz: -34,
    width: 5.4,
    baseY: 6.0,
    archHeight: 5.5,
  },
  {
    id: 'canopy-bridge',
    ax: -24,
    az: -18,
    bx: -52,
    bz: -48,
    width: 5.2,
    baseY: 6.8,
    archHeight: 6.8,
  },
  {
    id: 'lagoon-bridge',
    ax: -14,
    az: 24,
    bx: -40,
    bz: 40,
    width: 4.8,
    baseY: 3.5,
    archHeight: 4.2,
  },
];

export const PIER_SPAN = {
  ax: -4,
  az: 20,
  bx: -20,
  bz: 32,
  width: 4.2,
  y: 1.65,
};

function pointToSegmentHeight(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
): { on: boolean; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq === 0) return { on: false, t: 0 };
  const t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < -0.02 || t > 1.02) return { on: false, t: 0 };
  const clampedT = Math.max(0, Math.min(1, t));
  const cx = ax + vx * clampedT;
  const cz = az + vz * clampedT;
  const distSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  return { on: distSq <= halfWidth * halfWidth, t: clampedT };
}

export function groundHeightAt(x: number, z: number): number {
  let h = terrainHeightAt(x, z);

  for (const b of BRIDGE_SPANS) {
    const hit = pointToSegmentHeight(x, z, b.ax, b.az, b.bx, b.bz, b.width * 0.56);
    if (hit.on) {
      const aH = Math.max(WATER_LEVEL + 1.8, terrainHeightAt(b.ax, b.az));
      const bH = Math.max(WATER_LEVEL + 1.8, terrainHeightAt(b.bx, b.bz));
      const deckY = aH * (1 - hit.t) + bH * hit.t + Math.sin(hit.t * Math.PI) * b.archHeight;
      if (deckY > h) h = deckY;
    }
  }

  const pierHit = pointToSegmentHeight(
    x,
    z,
    PIER_SPAN.ax,
    PIER_SPAN.az,
    PIER_SPAN.bx,
    PIER_SPAN.bz,
    PIER_SPAN.width * 0.56,
  );
  if (pierHit.on && PIER_SPAN.y > h) {
    h = PIER_SPAN.y;
  }

  return h;
}

export function getBiomeAt(x: number, z: number): string {
  const th = terrainHeightAt(x, z);
  const dxMist = x - 108;
  const dzMist = z + 52;
  if (dxMist * dxMist + dzMist * dzMist < 68 * 68 && th > WATER_LEVEL - 0.5) {
    return 'Mistwood Atoll';
  }
  const dxRidge = x + 74;
  const dzRidge = z + 68;
  if (dxRidge * dxRidge + dzRidge * dzRidge < 76 * 76 && th > 4.2) {
    return 'Ancient Canopy Ridge';
  }
  if (th < WATER_LEVEL + 0.75) {
    return 'Turquoise Lagoon';
  }
  const dxSouth = x + 52;
  const dzSouth = z - 48;
  if (dxSouth * dxSouth + dzSouth * dzSouth < 44 * 44) {
    return 'Turquoise Lagoon';
  }
  return 'Emerald Sanctuary';
}
