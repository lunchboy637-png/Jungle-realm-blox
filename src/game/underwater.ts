import * as THREE from 'three';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _c = new THREE.Color();

export interface SchoolFishEntity {
  name: string;
  group: THREE.Group;
  tail: THREE.Mesh;
  schoolX: number;
  schoolZ: number;
  baseDepth: number;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  posX: number;
  posY: number;
  posZ: number;
  avoidX: number;
  avoidZ: number;
}

export interface MantaRayEntity {
  name: string;
  group: THREE.Group;
  leftWingPivot: THREE.Group;
  rightWingPivot: THREE.Group;
  tail: THREE.Mesh;
  centerX: number;
  centerZ: number;
  depth: number;
  radius: number;
  speed: number;
  phase: number;
}

export interface UnderwaterWorldHandles {
  swayTimeUniform: { value: number };
  godRaysGroup: THREE.Group;
  godRayMat: THREE.ShaderMaterial;
  fishSchools: SchoolFishEntity[];
  mantaRays: MantaRayEntity[];
}

/**
 * Shared vertex-sway PBR material for underwater seagrass & kelp blades.
 * Uses Three.js onBeforeCompile so blades sway smoothly in ocean currents
 * while still receiving sunlight, hemisphere fill, and shadows.
 */
function createSwayingFloraMaterial(
  baseColor: string,
  swayAmp: number,
  swaySpeed: number,
  swayTimeUniform: { value: number },
  roughness = 0.65,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = swayTimeUniform;
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.uniforms.uSwaySpeed = { value: swaySpeed };
    shader.vertexShader =
      `uniform float uSwayTime;\nuniform float uSwayAmp;\nuniform float uSwaySpeed;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float hFactor = clamp(position.y, 0.0, 6.0);
      vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        instOrigin = instanceMatrix * instOrigin;
      #endif
      float phase = instOrigin.x * 0.21 + instOrigin.z * 0.17;
      float bend = hFactor * hFactor * 0.18 * uSwayAmp;
      transformed.x += sin(uSwayTime * uSwaySpeed + phase + hFactor * 0.9) * bend;
      transformed.z += cos(uSwayTime * (uSwaySpeed * 0.78) + phase * 1.2 + hFactor * 0.7) * bend * 0.72;
      `,
    );
  };
  mat.customProgramCacheKey = () => `uw-sway-${baseColor}-${swayAmp}-${swaySpeed}`;
  return mat;
}

/**
 * Multi-blade curved seagrass tuft geometry pivoted cleanly at root (y = 0)
 */
function buildSeagrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const blades = 5;
  const segs = 4;
  let vertOffset = 0;

  for (let b = 0; b < blades; b++) {
    const angle = (b / blades) * Math.PI * 2 + (b % 2) * 0.25;
    const rad = 0.08 + (b % 2) * 0.07;
    const bladeH = 1.0 + (b % 3) * 0.34;
    const halfW = 0.095;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = t * bladeH;
      const w = halfW * (1 - t * 0.78);
      const lean = t * t * 0.26;
      const cx = dx * (rad + lean);
      const cz = dz * (rad + lean);

      positions.push(cx - px * w, y, cz - pz * w);
      positions.push(cx + px * w, y, cz + pz * w);
      normals.push(dx, 0.25, dz, dx, 0.25, dz);
      uvs.push(0, t, 1, t);

      if (s < segs) {
        const i0 = vertOffset + s * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tall undulating ribbon kelp stalk geometry pivoted at seabed root (y = 0)
 */
function buildKelpStalkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.42, 5.8, 2, 10);
  geo.translate(0, 2.9, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / 5.8;
    const ripple = Math.sin(t * Math.PI * 5.0) * 0.14;
    const widthScale = 0.65 + Math.sin(t * Math.PI) * 0.55;
    pos.setX(i, x * widthScale + ripple);
    pos.setZ(i, Math.cos(t * Math.PI * 4.0) * 0.08);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds underwater seagrass beds, tall kelp forests, coral reef formations,
 * sandy beach corner shells/pebbles/starfish/driftwood, and volumetric god-rays.
 */
export function buildUnderwaterEcosystem(
  scene: THREE.Scene,
  terrainHeightAt: (x: number, z: number) => number,
  isSoftwareGl: boolean,
): UnderwaterWorldHandles {
  const swayTimeUniform = { value: 0 };

  let seed = 7717;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Lush Underwater Seagrass / Aquatic Grass Meadows (~1,050 tufts)
  const grassGeo = buildSeagrassTuftGeometry();
  const grassMat = createSwayingFloraMaterial('#ffffff', 0.55, 1.55, swayTimeUniform, 0.68);
  const grassPts: Array<{ x: number; y: number; z: number; s: number; ry: number }> = [];
  for (let i = 0; i < 3600 && grassPts.length < 1050; i++) {
    const a = rand() * Math.PI * 2;
    const r = 10 + Math.sqrt(rand()) * 170;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = terrainHeightAt(x, z);
    if (y > -8.6 && y < -0.45) {
      grassPts.push({ x, y: y - 0.08, z, s: 0.75 + rand() * 1.15, ry: rand() * Math.PI * 2 });
    }
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassPts.length);
  grassMesh.receiveShadow = false;
  grassPts.forEach((p, idx) => {
    _v.set(p.x, p.y, p.z);
    _e.set((rand() - 0.5) * 0.14, p.ry, (rand() - 0.5) * 0.14);
    _q.setFromEuler(_e);
    _s.set(p.s, p.s * (0.85 + rand() * 0.45), p.s);
    _m.compose(_v, _q, _s);
    grassMesh.setMatrixAt(idx, _m);
    _c.setHSL(0.32 + rand() * 0.11, 0.56 + rand() * 0.18, 0.24 + rand() * 0.18);
    grassMesh.setColorAt(idx, _c);
  });
  grassMesh.computeBoundingSphere();
  scene.add(grassMesh);

  // 2. Tall Deep-Water Kelp Forest (~210 undulating stalks in trenches & lagoon drops)
  const kelpGeo = buildKelpStalkGeometry();
  const kelpMat = createSwayingFloraMaterial('#ffffff', 0.22, 1.15, swayTimeUniform, 0.62);
  const kelpPts: Array<{ x: number; y: number; z: number; s: number; ry: number }> = [];
  for (let i = 0; i < 1600 && kelpPts.length < 210; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 185;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = terrainHeightAt(x, z);
    if (y > -18.5 && y < -4.2) {
      const hScale = Math.min(2.1, Math.max(0.65, Math.abs(y) / 7.2));
      kelpPts.push({ x, y: y - 0.2, z, s: hScale, ry: rand() * Math.PI * 2 });
    }
  }
  const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpPts.length);
  kelpPts.forEach((p, idx) => {
    _v.set(p.x, p.y, p.z);
    _e.set(0, p.ry, 0);
    _q.setFromEuler(_e);
    _s.set(0.9 + rand() * 0.5, p.s, 0.9 + rand() * 0.5);
    _m.compose(_v, _q, _s);
    kelpMesh.setMatrixAt(idx, _m);
    _c.setHSL(0.28 + rand() * 0.1, 0.52, 0.2 + rand() * 0.14);
    kelpMesh.setColorAt(idx, _c);
  });
  kelpMesh.computeBoundingSphere();
  scene.add(kelpMesh);

  // 3. Vibrant Coral Reef Formations (table corals, bulbous brain corals & branching horns)
  const brainGeo = new THREE.DodecahedronGeometry(0.9, 1);
  const tableGeo = new THREE.CylinderGeometry(1.35, 0.38, 0.8, 9);
  tableGeo.translate(0, 0.4, 0);
  const hornGeo = new THREE.ConeGeometry(0.28, 1.85, 6);
  hornGeo.translate(0, 0.92, 0);

  const coralMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.06,
  });

  const brainPts: Array<{ x: number; y: number; z: number; s: number }> = [];
  const tablePts: Array<{ x: number; y: number; z: number; s: number }> = [];
  const hornPts: Array<{ x: number; y: number; z: number; s: number; rx: number; rz: number }> = [];

  for (let i = 0; i < 1400 && brainPts.length < 75; i++) {
    const a = rand() * Math.PI * 2;
    const r = 12 + Math.sqrt(rand()) * 165;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = terrainHeightAt(x, z);
    if (y > -12.5 && y < -1.0) {
      brainPts.push({ x, y: y - 0.15, z, s: 0.65 + rand() * 1.15 });
      if (tablePts.length < 55 && rand() > 0.35) {
        tablePts.push({
          x: x + (rand() - 0.5) * 4.5,
          y: terrainHeightAt(x + 1.2, z + 1.2) - 0.15,
          z: z + (rand() - 0.5) * 4.5,
          s: 0.75 + rand() * 1.1,
        });
      }
      const stalks = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < stalks && hornPts.length < 150; k++) {
        const ox = x + (rand() - 0.5) * 2.5;
        const oz = z + (rand() - 0.5) * 2.5;
        const oy = terrainHeightAt(ox, oz);
        if (oy < -0.9 && oy > -13) {
          hornPts.push({
            x: ox,
            y: oy - 0.1,
            z: oz,
            s: 0.65 + rand() * 0.95,
            rx: (rand() - 0.5) * 0.5,
            rz: (rand() - 0.5) * 0.5,
          });
        }
      }
    }
  }

  const coralPalette = ['#f472b6', '#fb923c', '#a78bfa', '#facc15', '#2dd4bf', '#f87171'];
  const populateCoral = (
    geo: THREE.BufferGeometry,
    pts: Array<{ x: number; y: number; z: number; s: number; rx?: number; rz?: number }>,
    yScale = 1,
  ) => {
    if (pts.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, coralMat, pts.length);
    pts.forEach((p, idx) => {
      _v.set(p.x, p.y, p.z);
      _e.set(p.rx ?? 0, rand() * Math.PI * 2, p.rz ?? 0);
      _q.setFromEuler(_e);
      _s.set(p.s, p.s * yScale, p.s);
      _m.compose(_v, _q, _s);
      mesh.setMatrixAt(idx, _m);
      _c.set(coralPalette[idx % coralPalette.length]);
      mesh.setColorAt(idx, _c);
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
  };
  populateCoral(brainGeo, brainPts, 0.72);
  populateCoral(tableGeo, tablePts, 0.9);
  populateCoral(hornGeo, hornPts, 1.25);

  // 4. Sandy Beach Corners: Smooth Coastal Pebbles, Seashells, Starfish & Driftwood
  const pebbleGeo = new THREE.SphereGeometry(0.32, 7, 6);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.42, // damp sunlit shore sheen
    metalness: 0.08,
  });
  const pebblePts: Array<{ x: number; y: number; z: number; s: number }> = [];
  const shellPts: Array<{ x: number; y: number; z: number; s: number }> = [];

  for (let i = 0; i < 2200 && pebblePts.length < 220; i++) {
    const a = rand() * Math.PI * 2;
    const r = 10 + Math.sqrt(rand()) * 165;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = terrainHeightAt(x, z);
    if (y > -1.3 && y < 1.35) {
      pebblePts.push({ x, y: y + 0.04, z, s: 0.65 + rand() * 1.45 });
      if (shellPts.length < 70 && rand() > 0.55) {
        shellPts.push({ x: x + (rand() - 0.5) * 1.8, y: terrainHeightAt(x, z) + 0.08, z: z + (rand() - 0.5) * 1.8, s: 0.8 + rand() * 0.6 });
      }
    }
  }

  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebblePts.length);
  pebbleMesh.receiveShadow = !isSoftwareGl;
  pebblePts.forEach((p, idx) => {
    _v.set(p.x, p.y, p.z);
    _e.set(rand() * 0.3, rand() * Math.PI * 2, rand() * 0.3);
    _q.setFromEuler(_e);
    _s.set(p.s * 1.35, p.s * 0.5, p.s);
    _m.compose(_v, _q, _s);
    pebbleMesh.setMatrixAt(idx, _m);
    _c.setHSL(0.08 + rand() * 0.08, 0.14, 0.42 + rand() * 0.25);
    pebbleMesh.setColorAt(idx, _c);
  });
  pebbleMesh.computeBoundingSphere();
  scene.add(pebbleMesh);

  // Coastal Starfish & Seashells resting along sandy corners
  const shellGeo = new THREE.OctahedronGeometry(0.24, 0);
  const shellMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.48,
    metalness: 0.05,
  });
  const shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, shellPts.length);
  const shellPalette = ['#fda4af', '#fb923c', '#fef3c7', '#f5d0fe'];
  shellPts.forEach((p, idx) => {
    _v.set(p.x, p.y, p.z);
    _e.set(0, rand() * Math.PI * 2, 0);
    _q.setFromEuler(_e);
    _s.set(p.s * 1.4, p.s * 0.35, p.s * 1.4);
    _m.compose(_v, _q, _s);
    shellMesh.setMatrixAt(idx, _m);
    _c.set(shellPalette[idx % shellPalette.length]);
    shellMesh.setColorAt(idx, _c);
  });
  shellMesh.computeBoundingSphere();
  scene.add(shellMesh);

  // Scattered sun-bleached driftwood logs on sandy cove edges
  const woodMat = new THREE.MeshStandardMaterial({ color: '#8f7b62', roughness: 0.9, metalness: 0.02 });
  const driftSpots: Array<[number, number, number]> = [
    [-3, 30, 0.4],
    [32, 20, -0.8],
    [-28, 10, 1.1],
    [68, -14, -0.35],
    [-46, -24, 0.7],
  ];
  for (const [dx, dz, rot] of driftSpots) {
    const dy = terrainHeightAt(dx, dz);
    if (dy > -0.2 && dy < 1.8) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.6, 7), woodMat);
      log.position.set(dx, dy + 0.14, dz);
      log.rotation.z = Math.PI * 0.48;
      log.rotation.y = rot;
      log.castShadow = !isSoftwareGl;
      log.receiveShadow = true;
      scene.add(log);
    }
  }

  // 5. Volumetric Sunbeam / God-Ray Shafts slicing through turquoise water
  const godRaysGroup = new THREE.Group();
  const godRayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.14 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float verticalFade = smoothstep(0.0, 0.65, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float shimmer = 0.65 + 0.35 * sin(vUv.x * 18.8 + uTime * 1.4);
        vec3 col = vec3(0.45, 0.96, 1.0);
        gl_FragColor = vec4(col, verticalFade * shimmer * uIntensity);
      }
    `,
  });

  const shaftCenters: Array<[number, number]> = [
    [-20, 32], [-14, 28], [-26, 36], [-22, -22], [-16, -18],
    [54, -22], [62, -28], [48, -18], [-16, -38], [66, 34],
    [-8, 58], [0, 64], [28, 40], [-36, 18], [80, 12],
    [-34, -46], [42, -46], [10, 74],
  ];
  for (let i = 0; i < shaftCenters.length; i++) {
    const [sx, sz] = shaftCenters[i];
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 4.4, 17, 10, 1, true),
      godRayMat,
    );
    shaft.position.set(sx, -8.2, sz);
    shaft.rotation.z = 0.2;
    shaft.rotation.x = 0.12;
    shaft.renderOrder = 3;
    godRaysGroup.add(shaft);
  }
  scene.add(godRaysGroup);

  // 6. Vibrant Multi-Depth Schooling Tropical Fish (72 fish across 6 species!)
  const speciesDefs: Array<{ name: string; color: string; accent: string; scale: number }> = [
    { name: 'Coral Reef Fish', color: '#facc15', accent: '#0ea5e9', scale: 0.95 }, // Yellow Tang
    { name: 'Coral Reef Fish', color: '#fb923c', accent: '#f8fafc', scale: 0.82 }, // Clownfish
    { name: 'Coral Reef Fish', color: '#38bdf8', accent: '#1d4ed8', scale: 0.85 }, // Cobalt Damselfish
    { name: 'Coral Reef Fish', color: '#2dd4bf', accent: '#f472b6', scale: 1.05 }, // Emerald Parrotfish
    { name: 'Coral Reef Fish', color: '#fb7185', accent: '#fde047', scale: 0.88 }, // Ruby Anthias
    { name: 'Coral Reef Fish', color: '#cbd5e1', accent: '#38bdf8', scale: 0.78 }, // Silver Chromis
  ];

  const schoolCenters: Array<[number, number, number]> = [
    [-20, 32, -2.6],
    [-16, 26, -1.6],
    [-22, -22, -3.5],
    [56, -24, -3.2],
    [50, -18, -2.0],
    [-18, -38, -2.8],
    [68, 34, -2.4],
    [-8, 60, -3.8],
  ];

  const fishSchools: SchoolFishEntity[] = [];
  for (let i = 0; i < 72; i++) {
    const sp = speciesDefs[i % speciesDefs.length];
    const [scx, scz, baseDepth] = schoolCenters[Math.floor(i / 9) % schoolCenters.length];

    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: sp.color,
      emissive: sp.color,
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.3,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: sp.accent,
      roughness: 0.38,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bodyMat);
    body.scale.set(0.38, 0.72, 1.72);
    group.add(body);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 3), finMat);
    dorsal.scale.set(0.22, 1, 1.25);
    dorsal.position.set(0, 0.2, -0.05);
    dorsal.rotation.x = -0.35;
    group.add(dorsal);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 4), finMat);
    tail.rotation.x = -Math.PI / 2;
    tail.scale.set(0.2, 1, 1.1);
    tail.position.set(0, 0, -0.45);
    group.add(tail);

    group.scale.setScalar(sp.scale * (0.85 + rand() * 0.35));

    const offsetX = (rand() - 0.5) * 4.5;
    const offsetY = (rand() - 0.5) * 2.2;
    const offsetZ = (rand() - 0.5) * 4.5;
    const orbitRadius = 4.5 + rand() * 7.5;
    const orbitSpeed = 0.38 + rand() * 0.32;
    const phase = rand() * Math.PI * 2;
    const px = scx + Math.cos(phase) * orbitRadius + offsetX;
    const pz = scz + Math.sin(phase) * orbitRadius + offsetZ;
    group.position.set(px, baseDepth + offsetY, pz);
    scene.add(group);

    fishSchools.push({
      name: sp.name,
      group,
      tail,
      schoolX: scx,
      schoolZ: scz,
      baseDepth,
      orbitRadius,
      orbitSpeed,
      phase,
      offsetX,
      offsetY,
      offsetZ,
      posX: px,
      posY: baseDepth + offsetY,
      posZ: pz,
      avoidX: 0,
      avoidZ: 0,
    });
  }

  // 7. Graceful Gliding Manta Rays cruising over deeper ocean basins & trenches
  const mantaConfigs: Array<[number, number, number, number, number]> = [
    [-22, 34, -5.8, 16, 0.2],
    [58, -26, -6.5, 19, 0.18],
    [-22, -24, -6.2, 11, 0.24],
    [-6, 62, -7.2, 21, 0.16],
  ];
  const mantaRays: MantaRayEntity[] = mantaConfigs.map(([cx, cz, depth, rad, speed], idx) => {
    const group = new THREE.Group();
    const topMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.38, metalness: 0.25 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5, metalness: 0.08 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), topMat);
    body.scale.set(1.2, 0.22, 1.55);
    group.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.82, 8, 6), bellyMat);
    belly.scale.set(1.12, 0.12, 1.38);
    belly.position.y = -0.11;
    group.add(belly);

    // Swept flapping triangular wings
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.85);
    wingShape.lineTo(2.9, -0.35);
    wingShape.lineTo(0, -1.15);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    wingGeo.rotateX(Math.PI / 2);

    const leftWingPivot = new THREE.Group();
    leftWingPivot.position.set(-0.55, 0, 0);
    const lw = new THREE.Mesh(wingGeo, topMat);
    lw.scale.x = -1;
    leftWingPivot.add(lw);
    group.add(leftWingPivot);

    const rightWingPivot = new THREE.Group();
    rightWingPivot.position.set(0.55, 0, 0);
    const rw = new THREE.Mesh(wingGeo, topMat);
    rightWingPivot.add(rw);
    group.add(rightWingPivot);

    // Slender whip tail
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.015, 2.8, 5), topMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0, -2.55);
    group.add(tail);

    group.position.set(cx + rad, depth, cz);
    scene.add(group);

    return {
      name: 'Manta Ray',
      group,
      leftWingPivot,
      rightWingPivot,
      tail,
      centerX: cx,
      centerZ: cz,
      depth,
      radius: rad,
      speed,
      phase: idx * 1.65,
    };
  });

  return {
    swayTimeUniform,
    godRaysGroup,
    godRayMat,
    fishSchools,
    mantaRays,
  };
}
