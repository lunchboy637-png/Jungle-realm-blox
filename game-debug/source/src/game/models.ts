import * as THREE from 'three';
import type { AvatarPreset } from './types';

export interface ExplorerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  cloak: THREE.Mesh;
  gliderGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  applyPreset: (preset: AvatarPreset) => void;
}

export function createExplorerRig(
  preset: AvatarPreset,
  contactShadowTex: THREE.CanvasTexture,
): ExplorerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const tunicMat = new THREE.MeshStandardMaterial({
    color: preset.tunicColor,
    roughness: 0.72,
    metalness: 0.05,
  });
  const cloakMat = new THREE.MeshStandardMaterial({
    color: preset.cloakColor,
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: preset.hairColor,
    roughness: 0.55,
    metalness: 0.1,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#fde6d2',
    roughness: 0.65,
    metalness: 0.0,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.42,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: preset.accentColor,
    emissive: preset.accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.75,
  });
  const wingMat = new THREE.MeshPhysicalMaterial({
    color: preset.wingColor,
    emissive: preset.accentColor,
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.2,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });

  // Legs pivoted from hip
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.42, 6, 10);
  legGeo.translate(0, -0.25, 0);
  const leftLeg = new THREE.Mesh(legGeo, bootMat);
  leftLeg.position.set(-0.15, 0.68, 0);
  leftLeg.castShadow = true;
  body.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, bootMat);
  rightLeg.position.set(0.15, 0.68, 0);
  rightLeg.castShadow = true;
  body.add(rightLeg);

  // Torso (tapered anime-explorer tunic)
  const torsoGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.72, 12);
  const torso = new THREE.Mesh(torsoGeo, tunicMat);
  torso.position.y = 1.0;
  torso.castShadow = true;
  body.add(torso);

  // Belt + Resonance Emblem
  const belt = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.045, 8, 18),
    bootMat,
  );
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.78;
  body.add(belt);

  const buckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), accentMat);
  buckle.position.set(0, 0.78, 0.29);
  body.add(buckle);

  // Shoulder mantle / scarf collar
  const mantle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.39, 0.22, 12),
    cloakMat,
  );
  mantle.position.y = 1.32;
  mantle.castShadow = true;
  body.add(mantle);

  // Flowing cape / cloak trailing behind
  const cloakShape = new THREE.Shape();
  cloakShape.moveTo(-0.24, 0);
  cloakShape.lineTo(0.24, 0);
  cloakShape.lineTo(0.36, -0.88);
  cloakShape.quadraticCurveTo(0, -1.02, -0.36, -0.88);
  cloakShape.closePath();
  const cloakGeo = new THREE.ExtrudeGeometry(cloakShape, { depth: 0.025, bevelEnabled: false });
  cloakGeo.translate(0, 0, -0.012);
  const cloak = new THREE.Mesh(cloakGeo, cloakMat);
  cloak.position.set(0, 1.34, -0.22);
  cloak.rotation.x = 0.18;
  cloak.castShadow = true;
  body.add(cloak);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.085, 0.4, 5, 8);
  armGeo.translate(0, -0.2, 0);
  const leftArm = new THREE.Mesh(armGeo, tunicMat);
  leftArm.position.set(-0.33, 1.28, 0);
  leftArm.rotation.z = 0.12;
  leftArm.castShadow = true;
  body.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, tunicMat);
  rightArm.position.set(0.33, 1.28, 0);
  rightArm.rotation.z = -0.12;
  rightArm.castShadow = true;
  body.add(rightArm);

  // Star Resonance backpack crystal housing
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.16), bootMat);
  pack.position.set(0, 1.12, -0.26);
  pack.castShadow = true;
  body.add(pack);

  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
  coreGem.position.set(0, 1.12, -0.37);
  body.add(coreGem);

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 14), skinMat);
  skull.castShadow = true;
  head.add(skull);

  // Stylized anime hair cap + swept back tuft + bangs
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.275, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCap.rotation.x = -0.22;
  hairCap.position.set(0, 0.03, -0.02);
  hairCap.castShadow = true;
  head.add(hairCap);

  const hairTail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 8), hairMat);
  hairTail.position.set(0, -0.06, -0.26);
  hairTail.rotation.x = -0.58;
  head.add(hairTail);

  // Expressive eyes (subtle dark + starlight highlight)
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
  leftEye.scale.set(0.85, 1.25, 0.5);
  leftEye.position.set(-0.09, -0.01, 0.235);
  head.add(leftEye);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.09;
  head.add(rightEye);

  // Explorer headband + crystal leaf pin
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.265, 0.024, 6, 20),
    accentMat,
  );
  band.rotation.x = Math.PI / 2 - 0.16;
  band.position.y = 0.12;
  head.add(band);

  // Deployable Astral Glider Wings
  const gliderGroup = new THREE.Group();
  gliderGroup.position.set(0, 1.26, -0.28);
  gliderGroup.scale.set(0.01, 0.01, 0.01);
  gliderGroup.visible = false;
  body.add(gliderGroup);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(1.75, 0.36);
  wingShape.lineTo(2.05, -0.18);
  wingShape.lineTo(1.15, -0.52);
  wingShape.lineTo(0.25, -0.35);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.02,
    bevelSegments: 2,
  });

  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.rotation.y = Math.PI;
  leftWing.rotation.x = -0.3;
  gliderGroup.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.rotation.x = -0.3;
  gliderGroup.add(rightWing);

  const spar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 3.2, 8),
    accentMat,
  );
  spar.rotation.z = Math.PI / 2;
  spar.position.set(0, 0.16, 0);
  gliderGroup.add(spar);

  // Soft contact shadow grounded at y=0
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  const applyPreset = (next: AvatarPreset) => {
    tunicMat.color.set(next.tunicColor);
    cloakMat.color.set(next.cloakColor);
    hairMat.color.set(next.hairColor);
    accentMat.color.set(next.accentColor);
    accentMat.emissive.set(next.accentColor);
    wingMat.color.set(next.wingColor);
    wingMat.emissive.set(next.accentColor);
  };

  return {
    root,
    body,
    head,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    cloak,
    gliderGroup,
    leftWing,
    rightWing,
    contactShadow,
    applyPreset,
  };
}

/**
 * Multi-part curved tropical palm tree
 */
export function createPalmTree(
  barkMat: THREE.Material,
  frondMat: THREE.Material,
  height = 8.5,
  lean = 1.6,
): THREE.Group {
  const g = new THREE.Group();

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.35, height * 0.38, lean * 0.2),
    new THREE.Vector3(lean * 0.85, height * 0.75, lean * 0.35),
    new THREE.Vector3(lean, height, lean * 0.45),
  ]);
  const trunk = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 10, 0.28, 7, false),
    barkMat,
  );
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const crown = new THREE.Group();
  crown.position.set(lean, height, lean * 0.45);
  g.add(crown);

  // Coconut cluster
  const nutMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.85 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 7), nutMat);
    nut.position.set(Math.cos(a) * 0.32, -0.2, Math.sin(a) * 0.32);
    crown.add(nut);
  }

  // 7 arched palm fronds
  const frondGeo = new THREE.ConeGeometry(0.75, 4.4, 4);
  frondGeo.scale(1, 1, 0.16);
  frondGeo.translate(0, 2.0, 0);

  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.rotation.order = 'YXZ';
    frond.rotation.y = angle;
    frond.rotation.x = 1.05 + (i % 2) * 0.22;
    frond.castShadow = true;
    crown.add(frond);
  }

  return g;
}

/**
 * Multi-part lush broadleaf jungle canopy tree
 */
export function createCanopyTree(
  barkMat: THREE.Material,
  canopyMatA: THREE.Material,
  canopyMatB: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.85, 5.2, 8), barkMat);
  trunk.position.y = 2.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Root buttresses
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.2, 5), barkMat);
    root.position.set(Math.cos(a) * 0.65, 0.8, Math.sin(a) * 0.65);
    root.rotation.z = -Math.cos(a) * 0.48;
    root.rotation.x = Math.sin(a) * 0.48;
    g.add(root);
  }

  // Layered canopy clusters
  const puffs = [
    [0, 5.8, 0, 2.9, canopyMatA],
    [-1.8, 5.1, 0.8, 2.1, canopyMatB],
    [1.7, 5.0, -0.7, 2.0, canopyMatB],
    [0.4, 6.7, -0.6, 1.8, canopyMatA],
  ] as const;

  for (const [px, py, pz, r, mat] of puffs) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    puff.scale.set(1.15, 0.62, 1.08);
    puff.position.set(px, py, pz);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Multi-tier highland rainforest conifer / cypress tree for ridge silhouettes
 */
export function createRidgeConifer(
  barkMat: THREE.Material,
  needleMatA: THREE.Material,
  needleMatB: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 4.6, 7), barkMat);
  trunk.position.y = 2.3;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const tiers = [
    [3.8, 3.1, 3.6, needleMatA],
    [6.1, 2.55, 3.3, needleMatB],
    [8.2, 1.95, 2.9, needleMatA],
    [10.0, 1.25, 2.4, needleMatB],
  ] as const;

  for (const [ty, radius, height, mat] of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 7), mat);
    cone.position.y = ty;
    cone.rotation.y = ty * 0.4;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);
  }

  g.scale.setScalar(scale);
  return g;
}

