import * as THREE from 'three';

export interface DeerRig {
  kind: 'deer';
  name: string;
  group: THREE.Group;
  neckPivot: THREE.Group;
  legs: THREE.Mesh[];
  tail: THREE.Mesh;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  speed: number;
  phase: number;
}

export interface TigerRig {
  kind: 'tiger';
  name: string;
  group: THREE.Group;
  legs: THREE.Mesh[];
  tail: THREE.Mesh;
  head: THREE.Group;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  speed: number;
  phase: number;
}

export interface TurtleRig {
  kind: 'turtle';
  name: string;
  group: THREE.Group;
  flippers: THREE.Mesh[];
  centerX: number;
  centerZ: number;
  radius: number;
  speed: number;
  phase: number;
  depthOffset: number;
}

export interface FlamingoRig {
  kind: 'flamingo';
  name: string;
  group: THREE.Group;
  neckPivot: THREE.Group;
  phase: number;
  x: number;
  z: number;
}

export interface FishRig {
  kind: 'fish';
  group: THREE.Group;
  tail: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  speed: number;
  phase: number;
  depthOffset: number;
}

export interface ButterflyRig {
  kind: 'butterfly';
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  baseY: number;
  radius: number;
  speed: number;
  phase: number;
}

export type WildlifeEntity = DeerRig | TigerRig | TurtleRig | FlamingoRig;

export function createDeer(
  withAntlers: boolean,
  homeX: number,
  homeZ: number,
  phase: number,
): DeerRig {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: '#a86b3a', roughness: 0.85, metalness: 0.02 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: '#e8d6be', roughness: 0.88, metalness: 0.02 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: '#2b2018', roughness: 0.72, metalness: 0.08 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: '#d7cab2', roughness: 0.7, metalness: 0.05 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.92, 6, 12), coatMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.y = 1.12;
  torso.castShadow = true;
  group.add(torso);

  // Cream underbelly accent
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), bellyMat);
  belly.scale.set(0.95, 0.55, 1.55);
  belly.position.set(0, 0.94, -0.02);
  group.add(belly);

  // Soft spotted fur patches along back
  const spotMat = new THREE.MeshStandardMaterial({ color: '#f3e5d0', roughness: 0.88 });
  [
    [-0.22, 1.38, 0.16],
    [0.24, 1.36, -0.06],
    [-0.18, 1.34, -0.28],
    [0.2, 1.4, 0.25],
    [0, 1.44, -0.14],
  ].forEach(([sx, sy, sz]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), spotMat);
    spot.scale.set(1, 0.45, 1.2);
    spot.position.set(sx, sy, sz);
    group.add(spot);
  });

  // Neck + Head pivot (so deer dips down to graze!)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 1.24, 0.56);
  group.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.78, 8), coatMat);
  neck.position.set(0, 0.32, 0.12);
  neck.rotation.x = 0.34;
  neck.castShadow = true;
  neckPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), coatMat);
  head.scale.set(0.88, 0.92, 1.25);
  head.position.set(0, 0.68, 0.28);
  head.castShadow = true;
  neckPivot.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.26), bellyMat);
  snout.position.set(0, 0.62, 0.52);
  neckPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), hoofMat);
  nose.position.set(0, 0.64, 0.64);
  neckPivot.add(nose);

  const le = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
  le.position.set(-0.15, 0.73, 0.4);
  neckPivot.add(le);
  const re = le.clone();
  re.position.x = 0.15;
  neckPivot.add(re);

  // Ears
  const earGeo = new THREE.ConeGeometry(0.08, 0.28, 5);
  const lear = new THREE.Mesh(earGeo, coatMat);
  lear.position.set(-0.18, 0.85, 0.2);
  lear.rotation.z = 0.62;
  neckPivot.add(lear);
  const rear = lear.clone();
  rear.position.x = 0.18;
  rear.rotation.z = -0.62;
  neckPivot.add(rear);

  if (withAntlers) {
    [-1, 1].forEach((side) => {
      const mainBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.042, 0.62, 5), antlerMat);
      mainBranch.position.set(side * 0.16, 1.06, 0.22);
      mainBranch.rotation.z = -side * 0.42;
      mainBranch.rotation.x = -0.22;
      neckPivot.add(mainBranch);

      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.34, 5), antlerMat);
      tine.position.set(side * 0.28, 1.15, 0.3);
      tine.rotation.x = 0.55;
      tine.rotation.z = -side * 0.2;
      neckPivot.add(tine);
    });
  }

  // Slender articulated legs pivoted at hip
  const legGeo = new THREE.CylinderGeometry(0.08, 0.048, 0.96, 6);
  legGeo.translate(0, -0.48, 0);
  const legs: THREE.Mesh[] = [];
  const legCoords: Array<[number, number]> = [
    [-0.22, 0.44],
    [0.22, 0.44],
    [-0.22, -0.44],
    [0.22, -0.44],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, coatMat);
    leg.position.set(lx, 0.98, lz);
    leg.castShadow = true;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 6), hoofMat);
    hoof.position.y = -0.94;
    leg.add(hoof);
    group.add(leg);
    legs.push(leg);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 5), bellyMat);
  tail.position.set(0, 1.14, -0.68);
  tail.rotation.x = -0.7;
  group.add(tail);

  return {
    kind: 'deer',
    name: withAntlers ? 'Jungle Stag' : 'Spotted Deer',
    group,
    neckPivot,
    legs,
    tail,
    homeX,
    homeZ,
    x: homeX,
    z: homeZ,
    yaw: phase,
    targetX: homeX + Math.cos(phase) * 9,
    targetZ: homeZ + Math.sin(phase) * 9,
    waitTimer: (phase % 3) + 0.5,
    speed: 2.3,
    phase,
  };
}

export function createTiger(homeX: number, homeZ: number, phase: number): TigerRig {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: '#d9771d', roughness: 0.78, metalness: 0.04 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#1f1914', roughness: 0.85, metalness: 0.04 });
  const ruffMat = new THREE.MeshStandardMaterial({ color: '#f3e7d3', roughness: 0.88, metalness: 0.02 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#fde047' });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 1.48), furMat);
  body.position.y = 0.88;
  body.castShadow = true;
  group.add(body);

  // Dark tiger stripes wrapping across back
  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.42, 0.11), stripeMat);
    stripe.position.set(0, 0.96, i * 0.25);
    group.add(stripe);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.06, 0.86);
  group.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.52), furMat);
  skull.castShadow = true;
  head.add(skull);

  const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.28), ruffMat);
  cheekL.position.set(-0.26, -0.08, 0.04);
  head.add(cheekL);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.26;
  head.add(cheekR);

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.2), ruffMat);
  muzzle.position.set(0, -0.1, 0.28);
  head.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), stripeMat);
  nose.position.set(0, -0.03, 0.38);
  head.add(nose);

  const le = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
  le.position.set(-0.15, 0.09, 0.25);
  head.add(le);
  const re = le.clone();
  re.position.x = 0.15;
  head.add(re);

  const earGeo = new THREE.ConeGeometry(0.09, 0.18, 5);
  const lear = new THREE.Mesh(earGeo, stripeMat);
  lear.position.set(-0.22, 0.28, -0.02);
  head.add(lear);
  const rear = lear.clone();
  rear.position.x = 0.22;
  head.add(rear);

  const legGeo = new THREE.BoxGeometry(0.22, 0.72, 0.22);
  legGeo.translate(0, -0.36, 0);
  const legs: THREE.Mesh[] = [];
  [
    [-0.25, 0.5],
    [0.25, 0.5],
    [-0.25, -0.5],
    [0.25, -0.5],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(lx, 0.72, lz);
    leg.castShadow = true;
    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.28), ruffMat);
    paw.position.set(0, -0.68, 0.03);
    leg.add(paw);
    group.add(leg);
    legs.push(leg);
  });

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.92, 6), furMat);
  tail.position.set(0, 0.94, -1.04);
  tail.rotation.x = -0.95;
  group.add(tail);

  return {
    kind: 'tiger',
    name: 'Emerald Tiger',
    group,
    legs,
    tail,
    head,
    homeX,
    homeZ,
    x: homeX,
    z: homeZ,
    yaw: phase,
    targetX: homeX + Math.cos(phase) * 14,
    targetZ: homeZ + Math.sin(phase) * 14,
    waitTimer: 0.4,
    speed: 3.1,
    phase,
  };
}

export function createSeaTurtle(
  centerX: number,
  centerZ: number,
  radius: number,
  speed: number,
  phase: number,
): TurtleRig {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: '#2b5e42', roughness: 0.52, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#5c7c48', roughness: 0.6, metalness: 0.06 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#4d7a46', roughness: 0.65, metalness: 0.05 });

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), shellMat);
  shell.scale.set(0.95, 0.55, 1.25);
  group.add(shell);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 6, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(0.96, 1.25, 1);
  group.add(rim);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), skinMat);
  head.scale.set(0.85, 0.72, 1.25);
  head.position.set(0, -0.02, 1.02);
  group.add(head);

  const flipperGeo = new THREE.BoxGeometry(0.78, 0.08, 0.34);
  flipperGeo.translate(0.38, 0, 0);
  const fl = new THREE.Mesh(flipperGeo, skinMat);
  fl.position.set(-0.62, -0.05, 0.44);
  fl.rotation.y = Math.PI - 0.32;
  group.add(fl);
  const fr = new THREE.Mesh(flipperGeo, skinMat);
  fr.position.set(0.62, -0.05, 0.44);
  fr.rotation.y = 0.32;
  group.add(fr);

  const backGeo = new THREE.BoxGeometry(0.45, 0.07, 0.24);
  backGeo.translate(0.22, 0, 0);
  const bl = new THREE.Mesh(backGeo, skinMat);
  bl.position.set(-0.46, -0.06, -0.68);
  bl.rotation.y = Math.PI + 0.6;
  group.add(bl);
  const br = new THREE.Mesh(backGeo, skinMat);
  br.position.set(0.46, -0.06, -0.68);
  br.rotation.y = -0.6;
  group.add(br);

  return {
    kind: 'turtle',
    name: 'Lagoon Sea Turtle',
    group,
    flippers: [fl, fr, bl, br],
    centerX,
    centerZ,
    radius,
    speed,
    phase,
    depthOffset: -0.22,
  };
}

export function createFlamingo(x: number, z: number, phase: number): FlamingoRig {
  const group = new THREE.Group();
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#f4729a', roughness: 0.68, metalness: 0.04 });
  const wingMat = new THREE.MeshStandardMaterial({ color: '#fb9bb8', roughness: 0.65, metalness: 0.02 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#f9a8c4', roughness: 0.62 });
  const beakTipMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.45 });

  // Long slender wading legs
  const legGeo = new THREE.CylinderGeometry(0.032, 0.028, 1.15, 5);
  const l1 = new THREE.Mesh(legGeo, legMat);
  l1.position.set(-0.1, 0.58, 0);
  group.add(l1);
  const l2 = new THREE.Mesh(legGeo, legMat);
  l2.position.set(0.1, 0.58, 0.06);
  l2.rotation.x = 0.08;
  group.add(l2);

  // Body + folded wings
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), pinkMat);
  body.scale.set(0.85, 0.78, 1.35);
  body.position.set(0, 1.22, 0);
  body.castShadow = true;
  group.add(body);

  const wingL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), wingMat);
  wingL.scale.set(0.45, 0.68, 1.25);
  wingL.position.set(-0.24, 1.25, -0.05);
  group.add(wingL);
  const wingR = wingL.clone();
  wingR.position.x = 0.24;
  group.add(wingR);

  // Neck + curved beak
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 1.34, 0.34);
  group.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.082, 0.85, 6), pinkMat);
  neck.position.set(0, 0.42, 0.05);
  neck.rotation.x = -0.14;
  neckPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), pinkMat);
  head.position.set(0, 0.85, 0.02);
  neckPivot.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.24, 5), beakTipMat);
  beak.position.set(0, 0.8, 0.16);
  beak.rotation.x = Math.PI * 0.68;
  neckPivot.add(beak);

  return {
    kind: 'flamingo',
    name: 'Lagoon Flamingo',
    group,
    neckPivot,
    phase,
    x,
    z,
  };
}

export function createLagoonFish(
  centerX: number,
  centerZ: number,
  radius: number,
  speed: number,
  phase: number,
  colorHex: string,
): FishRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.2,
    roughness: 0.3,
    metalness: 0.25,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bodyMat);
  body.scale.set(0.42, 0.72, 1.65);
  group.add(body);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4), bodyMat);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(0.22, 1, 1);
  tail.position.set(0, 0, -0.44);
  group.add(tail);

  return {
    kind: 'fish',
    group,
    tail,
    centerX,
    centerZ,
    radius,
    speed,
    phase,
    depthOffset: -0.35 - (phase % 3) * 0.18,
  };
}

export function createButterfly(
  centerX: number,
  centerZ: number,
  baseY: number,
  phase: number,
  colorHex: string,
): ButterflyRig {
  const group = new THREE.Group();
  const wingMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
  });
  const wGeo = new THREE.PlaneGeometry(0.28, 0.22);
  wGeo.translate(0.14, 0, 0);

  const leftWing = new THREE.Mesh(wGeo, wingMat);
  leftWing.rotation.y = Math.PI;
  group.add(leftWing);

  const rightWing = new THREE.Mesh(wGeo, wingMat);
  group.add(rightWing);

  return {
    kind: 'butterfly',
    group,
    leftWing,
    rightWing,
    centerX,
    centerZ,
    baseY,
    radius: 3.5 + (phase % 4) * 1.4,
    speed: 0.75 + (phase % 3) * 0.25,
    phase,
  };
}
