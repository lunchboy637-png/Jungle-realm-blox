import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameAudio } from './audio';
import {
  AVATAR_PRESETS,
  LANDMARKS,
  WATER_LEVEL,
  WORLD_RADIUS,
} from './catalog';
import {
  createCanopyTree,
  createExplorerRig,
  createPalmTree,
  createRidgeConifer,
  type ExplorerRig,
} from './models';
import {
  BRIDGE_SPANS,
  PIER_SPAN,
  getBiomeAt,
  groundHeightAt,
  sampleWaveHeight,
  terrainHeightAt,
} from './terrain';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  AvatarPreset,
  CameraPreset,
  GameSaveState,
  LiveHudSnapshot,
  TimeCyclePreset,
  TraversalMode,
} from './types';
import {
  buildUnderwaterEcosystem,
  type UnderwaterWorldHandles,
} from './underwater';
import {
  createButterfly,
  createDeer,
  createFlamingo,
  createSeaTurtle,
  createTiger,
  type ButterflyRig,
  type WildlifeEntity,
} from './wildlife';

// Pre-allocated scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

const DAY_CYCLE_DURATION = 300;
const WF_POS = new THREE.Vector3(LANDMARKS.waterfall.x, 0, LANDMARKS.waterfall.z);

interface ShardEntity {
  mesh: THREE.Mesh;
  baseY: number;
  x: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
  phase: number;
}

interface BirdEntity {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  altitude: number;
}

interface MistParticle {
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseX: number;
  baseZ: number;
}

interface SplashRipple {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface DynamicParticle {
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: LiveHudSnapshot) => void;
  onShardCollected: (amountCash: number, amountSpeed: number) => void;
  onTravelSpeedGain: (speedDelta: number) => void;
  onWebglLost?: () => void;
}

export class EmeraldWorldEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver | null = null;
  private textures!: ProceduralTexturePack;
  private isSoftwareGl = false;
  private audio = new GameAudio();

  private explorer!: ExplorerRig;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private waterMaterial!: THREE.ShaderMaterial;
  private skyMaterial!: THREE.ShaderMaterial;
  private fireflies!: THREE.Points;
  private waterfallMat!: THREE.ShaderMaterial;
  private rainbowMat!: THREE.ShaderMaterial;
  private rippleRings: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  private mistPoints!: THREE.Points;
  private mistData: MistParticle[] = [];
  private cloudGroup = new THREE.Group();
  private birds: BirdEntity[] = [];
  private wildlife: WildlifeEntity[] = [];
  private butterflies: ButterflyRig[] = [];
  private shards: ShardEntity[] = [];
  private underwaterWorld!: UnderwaterWorldHandles;
  private terrainCausticsUniform = { value: 0 };

  // Dynamic splash rings, water droplets, and underwater bubbles
  private splashRipples: SplashRipple[] = [];
  private wakeAccum = 0;
  private sprayPoints!: THREE.Points;
  private sprayData: DynamicParticle[] = [];
  private bubblePoints!: THREE.Points;
  private bubbleData: DynamicParticle[] = [];
  private bubbleEmitAccum = 0;
  private bubbleAudioAccum = 0;

  // Player physics & diving state
  private playerPos = new THREE.Vector3(6, 5.2, 6);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI * 0.78;
  private targetYaw = Math.PI * 0.78;
  private isGrounded = true;
  private inWater = false;
  private wasInWater = false;
  private isDiving = false;
  private isCamUnderwater = false;
  private isGliding = false;
  private jumpQueued = false;
  private walkAnimPhase = 0;
  private currentWaterDepth = 0;

  // Camera state (panoramic 16:4 ready!)
  private camYaw = Math.PI * 0.76;
  private camPitch = 0.26;
  private camDist = 15.0;
  private autoRotate = true;
  private cameraPreset: CameraPreset = 'scenic';
  private pointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeCamPos = new THREE.Vector3(20, 12, 26);
  private activeCamLook = new THREE.Vector3(6, 6.2, 6);

  // Input state
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private touchJump = false;
  private touchDive = false;
  private diveToggleActive = false;

  // Cached sky/fog colors for smooth underwater transitions
  private skyHorizonCol = new THREE.Color('#c8eef8');
  private uwShallowFogCol = new THREE.Color('#0c7b96');
  private uwDeepFogCol = new THREE.Color('#042847');
  private targetFogCol = new THREE.Color('#9bd7ec');

  // Game state synced from React
  private saveState: GameSaveState;
  private timeCyclePreset: TimeCyclePreset = 'auto';
  private cycleTime = 42;
  private hudEmitAccum = 0;
  private travelAccum = 0;
  private lastTime = 0;
  private elapsed = 0;
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialSave: GameSaveState,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.saveState = initialSave;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initScene();
    this.bindEvents();
    this.syncSaveState(initialSave);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initRenderer(): void {
    this.isSoftwareGl = this.detectSoftwareGl();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onWebglLost?.();
    });
  }

  private initScene(): void {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x9bd7ec, 0.0023);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(46, w / Math.max(h, 1), 0.3, 980);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.buildSkyAndClouds();
    this.buildLighting();
    this.buildTerrain();
    this.buildWater();
    this.buildWaterEffects();
    this.buildBridgesAndPier();
    this.buildRealisticWaterfall();
    this.buildFoliage();
    this.underwaterWorld = buildUnderwaterEcosystem(
      this.scene,
      terrainHeightAt,
      this.isSoftwareGl,
    );
    this.buildWildlife();
    this.buildBirds();
    this.buildLotusAndRuins();
    this.buildShards();
    this.buildFireflies();

    const preset =
      AVATAR_PRESETS.find((p) => p.id === this.saveState.avatarPresetId) ??
      AVATAR_PRESETS[0];
    this.explorer = createExplorerRig(preset, this.textures.contactShadow);
    this.playerPos.set(6, groundHeightAt(6, 6), 6);
    this.explorer.root.position.copy(this.playerPos);
    this.scene.add(this.explorer.root);

    this.activeCamPos.set(20, this.playerPos.y + 8.5, 24);
    this.activeCamLook.set(6, this.playerPos.y + 2.0, 6);
    this.camera.position.copy(this.activeCamPos);
    this.camera.lookAt(this.activeCamLook);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildSkyAndClouds(): void {
    const skyGeo = new THREE.SphereGeometry(780, 40, 24);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#1d6fd1') },
        uMidColor: { value: new THREE.Color('#66b8eb') },
        uHorizonColor: { value: new THREE.Color('#c8eef8') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.58, 0.45).normalize() },
        uSunColor: { value: new THREE.Color('#fff5d6') },
        uNightFactor: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 lowToMid = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          vec3 col = mix(lowToMid, uTopColor, smoothstep(0.22, 0.92, h));
          float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 12.0) * 0.26;
          col += uSunColor * smoothstep(0.9965, 0.9994, sunAmt) * 1.15;

          vec3 p = floor(vWorldDir * 220.0);
          float n = fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          if (n > 0.9935 && vWorldDir.y > 0.06) {
            col += vec3(0.84, 0.94, 1.0) * uNightFactor * smoothstep(0.06, 0.35, vWorldDir.y) * 0.95;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMaterial));

    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 32; i++) {
      const cluster = new THREE.Group();
      const angle = (i / 32) * Math.PI * 2 + Math.sin(i * 2.1) * 0.16;
      const dist = 160 + (i % 5) * 65;
      cluster.position.set(
        Math.cos(angle) * dist,
        58 + (i % 6) * 12,
        Math.sin(angle) * dist,
      );
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(9 + (p % 2) * 5, 1),
          cloudMat,
        );
        puff.scale.set(2.1, 0.55, 1.25);
        puff.position.set((p - puffs * 0.5) * 10.5, (p % 2) * 2.2, (p % 3) * 2.5);
        cluster.add(puff);
      }
      this.cloudGroup.add(cluster);
    }
    this.scene.add(this.cloudGroup);
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xbbeeff, 0x2c5c3a, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0cc, 2.35);
    this.sunLight.position.set(68, 92, 62);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 105;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 310;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    this.rimLight.position.set(-75, 42, -85);
    this.scene.add(this.rimLight);
  }

  private buildTerrain(): void {
    const size = 540;
    const segs = 216;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cAbyss = new THREE.Color('#062a42');
    const cDeep = new THREE.Color('#0d5972');
    const cReef = new THREE.Color('#3ca69c');
    const cWetSand = new THREE.Color('#9c8051');
    const cSand = new THREE.Color('#f0dda8');
    const cDryDune = new THREE.Color('#f7eac1');
    const cGrass = new THREE.Color('#2f9446');
    const cLush = new THREE.Color('#196638');
    const cMeadow = new THREE.Color('#52a64b');
    const cRock = new THREE.Color('#6c716a');
    const cHigh = new THREE.Color('#3f8249');

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, terrainHeightAt(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const patch = Math.sin(x * 0.055) * Math.cos(z * 0.048) * 0.5 + 0.5;
      const micro = Math.sin(x * 0.14 + z * 0.11) * 0.5 + 0.5;
      const ripple = Math.sin(x * 0.55 + Math.cos(z * 0.42) * 1.4) * 0.5 + 0.5;

      if (y < -10.0) {
        _color.copy(cAbyss).lerp(cDeep, THREE.MathUtils.clamp((y + 19.0) / 9.0, 0, 1));
      } else if (y < -4.2) {
        _color.copy(cDeep).lerp(cReef, THREE.MathUtils.clamp((y + 10.0) / 5.8, 0, 1));
      } else if (y < -1.2) {
        _color.copy(cReef).lerp(cWetSand, THREE.MathUtils.clamp((y + 4.2) / 3.0, 0, 1));
      } else if (y < 0.35) {
        _color.copy(cWetSand).lerp(cSand, THREE.MathUtils.clamp((y + 1.2) / 1.55, 0, 1));
      } else if (y < 1.85) {
        _color.copy(cSand).lerp(cDryDune, ripple * 0.35).lerp(cMeadow, THREE.MathUtils.clamp((y - 0.85) / 1.55, 0, 1));
      } else if (ny < 0.74) {
        _color.copy(cRock).lerp(cLush, THREE.MathUtils.clamp((ny - 0.5) / 0.24, 0, 1));
      } else if (y > 16.0) {
        _color.copy(cHigh).lerp(cMeadow, patch * 0.42);
      } else {
        _color.copy(cGrass).lerp(cLush, patch * 0.52).lerp(cMeadow, micro * 0.22);
      }

      const ao = THREE.MathUtils.clamp(0.76 + ny * 0.24, 0.72, 1.0);
      _color.multiplyScalar(ao);

      const pd = Math.hypot(x - 6, z - 6);
      if (pd < 15) {
        const pt = Math.pow(1 - pd / 15, 2);
        _color.r = THREE.MathUtils.lerp(_color.r, 0.76, pt * 0.45);
        _color.g = THREE.MathUtils.lerp(_color.g, 0.74, pt * 0.45);
        _color.b = THREE.MathUtils.lerp(_color.b, 0.67, pt * 0.45);
      }

      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.terrainDetail,
      bumpMap: this.textures.terrainBump,
      bumpScale: 0.42,
      roughness: 0.84,
      metalness: 0.02,
    });

    // Inject dancing sunlight caustics onto submerged sandbars, coves & deep reef floor!
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCausticTime = this.terrainCausticsUniform;
      shader.vertexShader = `varying vec3 vWorldPosC;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vWorldPosC = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );
      shader.fragmentShader =
        `uniform float uCausticTime;\nvarying vec3 vWorldPosC;\n` +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        if (vWorldPosC.y < 0.05) {
          float uwDepth = -vWorldPosC.y;
          vec2 cu = vWorldPosC.xz * 0.34;
          float cA = sin(cu.x * 2.1 + uCausticTime * 1.15 + cos(cu.y * 1.7 - uCausticTime * 0.85));
          float cB = cos(cu.y * 2.4 - uCausticTime * 1.05 + sin(cu.x * 1.9 + uCausticTime * 0.92));
          float caust = pow(clamp(1.0 - abs(cA + cB) * 0.55, 0.0, 1.0), 3.2);
          float depthFade = smoothstep(0.0, 0.6, uwDepth) * (1.0 - smoothstep(4.5, 16.5, uwDepth));
          diffuseColor.rgb += vec3(0.32, 0.88, 0.92) * caust * depthFade * 0.58;
          // Wet shore darkening strip
          float wetBand = smoothstep(0.05, -0.55, vWorldPosC.y);
          diffuseColor.rgb *= mix(1.0, 0.82, wetBand * (1.0 - smoothstep(0.0, 2.5, uwDepth)));
        }
        `,
      );
    };
    terrainMat.customProgramCacheKey = () => 'emerald-terrain-caustics';

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);
  }

  private buildWater(): void {
    const waterSize = 920;
    const segs = 180;
    const geo = new THREE.PlaneGeometry(waterSize, waterSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const depthAttr = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      depthAttr[i] = Math.max(0, WATER_LEVEL - terrainHeightAt(pos.getX(i), pos.getZ(i)));
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depthAttr, 1));

    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.58, 0.45).normalize() },
        uSunColor: { value: new THREE.Color('#fff5d6') },
        uUltraShallow: { value: new THREE.Color('#64f4e2') },
        uShallowColor: { value: new THREE.Color('#0ec8be') },
        uDeepColor: { value: new THREE.Color('#043769') },
        uAbyssColor: { value: new THREE.Color('#021a35') },
        uFogColor: { value: new THREE.Color('#9bd7ec') },
        uFogDensity: { value: 0.0023 },
        uNightFactor: { value: 0 },
      },
      vertexShader: `
        attribute float aDepth;
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vCrest;

        // Exact match with sampleWaveHeight() in terrain.ts
        float waveHeight(vec2 p, float t) {
          float w = 0.0;
          w += sin(dot(p, vec2(0.16, 0.09)) + t * 1.45) * 0.18;
          w += sin(dot(p, vec2(-0.11, 0.19)) + t * 1.25) * 0.15;
          w += sin(dot(p, vec2(0.28, -0.22)) + t * 1.95) * 0.08;
          w += cos(dot(p, vec2(-0.34, -0.17)) + t * 2.15) * 0.06;
          return w;
        }

        void main() {
          vec3 p = position;
          float shoreAtten = smoothstep(0.0, 1.4, aDepth + 0.25);
          float w = waveHeight(p.xz, uTime) * shoreAtten;
          p.y += w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vDepth = aDepth;
          vCrest = smoothstep(0.15, 0.38, w);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uUltraShallow;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uAbyssColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNightFactor;

        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vCrest;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float waterMicroHeight(vec2 uv, float t) {
          float h = 0.0;
          h += noise(uv * 0.42 + vec2(t * 0.32, -t * 0.18)) * 0.45;
          h += noise(uv * 0.95 + vec2(-t * 0.46, t * 0.28)) * 0.26;
          h += noise(uv * 2.15 + vec2(t * 0.68, t * 0.42)) * 0.12;
          h += noise(uv * 4.30 + vec2(-t * 0.55, -t * 0.62)) * 0.06;
          return h;
        }

        void main() {
          vec2 uv = vWorldPos.xz;
          float eps = 0.22;
          float hL = waterMicroHeight(uv - vec2(eps, 0.0), uTime);
          float hR = waterMicroHeight(uv + vec2(eps, 0.0), uTime);
          float hD = waterMicroHeight(uv - vec2(0.0, eps), uTime);
          float hU = waterMicroHeight(uv + vec2(0.0, eps), uTime);

          vec3 normal = normalize(vec3((hL - hR) * 1.24, 1.0, (hD - hU) * 1.24));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);

          // Underside Snell's Window view when looking up from underwater!
          if (!gl_FrontFacing) {
            vec3 nDown = normalize(vec3(-normal.x * 0.9, -1.0, -normal.z * 0.9));
            float cosUp = clamp(dot(viewDir, nDown), 0.0, 1.0);
            float snell = smoothstep(0.42, 0.72, cosUp);
            float shimmer = noise(uv * 1.1 + vec2(uTime * 0.35, -uTime * 0.25));
            vec3 skyThrough = mix(vec3(0.45, 0.92, 0.98), uSunColor * 1.05, pow(max(dot(-viewDir, sunDir), 0.0), 8.0));
            vec3 internalRefl = mix(vec3(0.03, 0.28, 0.46), vec3(0.08, 0.52, 0.64), shimmer);
            vec3 uwSurfaceCol = mix(internalRefl, skyThrough, snell * (1.0 - uNightFactor * 0.72));
            float dist = length(cameraPosition - vWorldPos);
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
            uwSurfaceCol = mix(uwSurfaceCol, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(uwSurfaceCol, mix(0.84, 0.46, snell));
            return;
          }

          float cosTheta = clamp(dot(viewDir, normal), 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - cosTheta, 4.2);

          vec3 shallowMix = mix(uUltraShallow, uShallowColor, smoothstep(0.08, 2.5, vDepth));
          vec3 midMix = mix(shallowMix, uDeepColor, smoothstep(2.0, 9.5, vDepth));
          vec3 waterCol = mix(midMix, uAbyssColor, smoothstep(9.0, 19.5, vDepth));

          float c1 = abs(noise(uv * 0.85 + vec2(uTime * 0.28, -uTime * 0.16)) - 0.5);
          float c2 = abs(noise(uv * 1.15 + vec2(-uTime * 0.24, uTime * 0.22)) - 0.5);
          float caustic = pow(1.0 - clamp((c1 + c2) * 1.55, 0.0, 1.0), 3.0);
          float causticMask = (1.0 - smoothstep(0.1, 6.2, vDepth)) * (1.0 - uNightFactor * 0.55);
          waterCol += vec3(0.45, 0.98, 0.94) * caustic * causticMask * 0.42;

          vec3 reflDir = reflect(-viewDir, normal);
          float skyGrad = clamp(reflDir.y, 0.0, 1.0);
          vec3 skyRefl = mix(uFogColor * 1.05, mix(vec3(0.32, 0.72, 0.96), vec3(0.07, 0.15, 0.28), uNightFactor), pow(skyGrad, 0.65));
          waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.76, 0.0, 0.82));

          float sss = pow(clamp(dot(viewDir, -sunDir + normal * 0.5), 0.0, 1.0), 3.5);
          waterCol += vec3(0.06, 0.68, 0.62) * sss * vCrest * 0.52 * (1.0 - uNightFactor * 0.7);

          vec3 halfVec = normalize(sunDir + viewDir);
          float broadSpec = pow(max(dot(normal, halfVec), 0.0), 28.0);
          float sharpSpec = pow(max(dot(normal, halfVec), 0.0), 240.0);
          waterCol += uSunColor * (broadSpec * 0.18 + sharpSpec * 1.9);

          float foamNoise = noise(uv * 1.2 + vec2(uTime * 0.4, -uTime * 0.35));
          float waveBand = sin(vDepth * 5.2 - uTime * 2.6 + foamNoise * 3.0) * 0.5 + 0.5;
          float shoreLine = smoothstep(1.45, 0.04, vDepth + (foamNoise - 0.5) * 0.45);
          float foam = shoreLine * (0.45 + waveBand * 0.55) * smoothstep(0.0, 0.08, vDepth);
          float whitecaps = vCrest * smoothstep(0.56, 0.82, foamNoise) * 0.42;
          float totalFoam = clamp(foam * 0.82 + whitecaps, 0.0, 0.92);
          waterCol = mix(waterCol, vec3(0.93, 0.98, 1.0), totalFoam);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

          float alpha = mix(0.42, 0.92, smoothstep(0.0, 5.2, vDepth));
          alpha = max(alpha, totalFoam * 0.92);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    const waterMesh = new THREE.Mesh(geo, this.waterMaterial);
    waterMesh.position.y = WATER_LEVEL;
    waterMesh.renderOrder = 2;
    this.scene.add(waterMesh);
  }

  private buildWaterEffects(): void {
    // 1. Dynamic surface splash & wake ripple ring pool
    const ringGeo = new THREE.RingGeometry(0.48, 0.72, 28);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#e6fcff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.splashRipples.push({ mesh, active: false, life: 0, maxLife: 1.0, maxScale: 4 });
    }

    // 2. Water splash droplet spray particle pool
    const sprayCount = 90;
    const spPos = new Float32Array(sprayCount * 3);
    for (let i = 0; i < sprayCount; i++) {
      spPos[i * 3 + 1] = -999;
      this.sprayData.push({ vx: 0, vy: 0, vz: 0, life: 1, maxLife: 1 });
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const spMat = new THREE.PointsMaterial({
      size: 0.65,
      map: this.textures.glowParticle,
      color: '#ecfeff',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(spGeo, spMat);
    this.sprayPoints.frustumCulled = false;
    this.sprayPoints.renderOrder = 6;
    this.scene.add(this.sprayPoints);

    // 3. Rising underwater bubble particle pool
    const bubbleCount = 110;
    const bPos = new Float32Array(bubbleCount * 3);
    for (let i = 0; i < bubbleCount; i++) {
      bPos[i * 3 + 1] = -999;
      this.bubbleData.push({ vx: 0, vy: 0, vz: 0, life: 1, maxLife: 1 });
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    const bMat = new THREE.PointsMaterial({
      size: 0.42,
      map: this.textures.glowParticle,
      color: '#d9fbff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.bubblePoints = new THREE.Points(bGeo, bMat);
    this.bubblePoints.frustumCulled = false;
    this.bubblePoints.renderOrder = 5;
    this.scene.add(this.bubblePoints);
  }

  private spawnSplashRipple(x: number, z: number, maxScale = 4.2, duration = 1.0): void {
    const slot = this.splashRipples.find((r) => !r.active);
    if (!slot) return;
    const d = Math.max(0, WATER_LEVEL - terrainHeightAt(x, z));
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxScale = maxScale;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, WATER_LEVEL + sampleWaveHeight(x, z, this.elapsed, d) + 0.08, z);
    slot.mesh.scale.setScalar(0.5);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7;
  }

  private spawnSplashBurst(x: number, z: number, intensity = 1.0): void {
    const pos = this.sprayPoints.geometry.attributes.position as THREE.BufferAttribute;
    let spawned = 0;
    const goal = Math.min(34, Math.floor(16 * intensity));
    for (let i = 0; i < this.sprayData.length && spawned < goal; i++) {
      const p = this.sprayData[i];
      if (p.life < p.maxLife) continue;
      const a = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 3.8) * Math.min(1.4, intensity);
      p.vx = Math.cos(a) * spd;
      p.vz = Math.sin(a) * spd;
      p.vy = (4.2 + Math.random() * 4.5) * Math.min(1.3, intensity);
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.45;
      pos.setXYZ(i, x + Math.cos(a) * 0.35, WATER_LEVEL + 0.25, z + Math.sin(a) * 0.35);
      spawned++;
    }
    pos.needsUpdate = true;
  }

  private spawnBubble(x: number, y: number, z: number): void {
    if (y >= WATER_LEVEL - 0.15) return;
    const pos = this.bubblePoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.bubbleData.length; i++) {
      const b = this.bubbleData[i];
      if (b.life < b.maxLife) continue;
      b.vx = (Math.random() - 0.5) * 0.7;
      b.vy = 1.3 + Math.random() * 1.4;
      b.vz = (Math.random() - 0.5) * 0.7;
      b.life = 0;
      b.maxLife = 1.4 + Math.random() * 1.5;
      pos.setXYZ(
        i,
        x + (Math.random() - 0.5) * 0.7,
        y + (Math.random() - 0.5) * 0.4,
        z + (Math.random() - 0.5) * 0.7,
      );
      pos.needsUpdate = true;
      break;
    }
  }

  private buildBridgesAndPier(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneMap,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.22,
      roughness: 0.8,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#e5e2dc',
      roughness: 0.52,
      metalness: 0.18,
    });

    for (const b of BRIDGE_SPANS) {
      const steps = 22;
      const aH = Math.max(WATER_LEVEL + 1.8, terrainHeightAt(b.ax, b.az));
      const bH = Math.max(WATER_LEVEL + 1.8, terrainHeightAt(b.bx, b.bz));
      const dx = b.bx - b.ax;
      const dz = b.bz - b.az;
      const angle = Math.atan2(dx, dz);
      const segLen = Math.hypot(dx, dz) / steps + 0.42;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = b.ax + dx * t;
        const z = b.az + dz * t;
        const y = aH * (1 - t) + bH * t + Math.sin(t * Math.PI) * b.archHeight;

        const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.72, segLen), stoneMat);
        deck.position.set(x, y - 0.36, z);
        deck.rotation.y = angle;
        deck.receiveShadow = true;
        deck.castShadow = true;
        this.scene.add(deck);

        if (i % 3 === 0) {
          for (const side of [-1, 1]) {
            const px = x + Math.cos(angle) * side * (b.width * 0.45);
            const pz = z - Math.sin(angle) * side * (b.width * 0.45);
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.25, 0.46), trimMat);
            post.position.set(px, y + 0.56, pz);
            post.castShadow = true;
            this.scene.add(post);
          }
        }
        if (i === Math.floor(steps * 0.33) || i === Math.floor(steps * 0.67)) {
          const pillarH = y + 7;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.75, pillarH, 8), stoneMat);
          pillar.position.set(x, y - pillarH * 0.5 - 0.25, z);
          pillar.castShadow = true;
          this.scene.add(pillar);
        }
      }
    }

    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      roughness: 0.85,
      metalness: 0.04,
    });
    const pdx = PIER_SPAN.bx - PIER_SPAN.ax;
    const pdz = PIER_SPAN.bz - PIER_SPAN.az;
    const pAngle = Math.atan2(pdx, pdz);
    const pLen = Math.hypot(pdx, pdz);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(PIER_SPAN.width, 0.32, pLen + 0.8), woodMat);
    deck.position.set(
      (PIER_SPAN.ax + PIER_SPAN.bx) * 0.5,
      PIER_SPAN.y - 0.16,
      (PIER_SPAN.az + PIER_SPAN.bz) * 0.5,
    );
    deck.rotation.y = pAngle;
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.scene.add(deck);

    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const x = PIER_SPAN.ax + pdx * t;
      const z = PIER_SPAN.az + pdz * t;
      for (const side of [-1, 1]) {
        const px = x + Math.cos(pAngle) * side * (PIER_SPAN.width * 0.44);
        const pz = z - Math.sin(pAngle) * side * (PIER_SPAN.width * 0.44);
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 6.0, 7), woodMat);
        piling.position.set(px, PIER_SPAN.y - 2.3, pz);
        piling.castShadow = true;
        this.scene.add(piling);
      }
    }
  }

  /**
   * Showstopping Grand Canopy Falls:
   * - Parabolic curved dual-ribbon cascading water sheets
   * - Layered GLSL rushing stream shader with parallax vertical foam streaks & backlit aqua translucency
   * - Upper cliff feed pool & wet dark mossy framing boulders
   * - 220 animated billowing mist/spray particles
   * - Expanding concentric lagoon ripple rings at plunge pool
   * - Soft translucent daylight rainbow arc floating in the spray
   */
  private buildRealisticWaterfall(): void {
    const wfGroup = new THREE.Group();
    wfGroup.position.set(WF_POS.x, 0, WF_POS.z);
    wfGroup.rotation.y = Math.PI * 0.25; // faces seamlessly out across the Turquoise Lagoon & Sanctuary
    this.scene.add(wfGroup);

    // Helper: create curved parabolic cascade ribbon geometry bending forward off cliff edge
    const createCascadeGeo = (width: number, height: number, archOut: number) => {
      const geo = new THREE.PlaneGeometry(width, height, 18, 28);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const yNorm = 1 - (pos.getY(i) + height * 0.5) / height; // 0 at top lip, 1 at plunge pool
        // Free-fall parabolic arc pushing forward as water accelerates downward
        const zPush = Math.pow(yNorm, 1.35) * archOut + Math.sin(x * 0.55) * 0.28 * yNorm;
        const yCurve = (1 - yNorm) * height;
        pos.setY(i, yCurve);
        pos.setZ(i, zPush);
      }
      geo.computeVertexNormals();
      return geo;
    };

    this.waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uNightFactor: { value: 0 },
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
        uniform float uNightFactor;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          // Two parallax rushing flow layers scrolling downward rapidly
          vec2 uv1 = vec2(vUv.x * 7.5, vUv.y * 2.2 + uTime * 1.45);
          vec2 uv2 = vec2(vUv.x * 13.5 + 3.1, vUv.y * 3.8 + uTime * 2.35);

          float s1 = noise(uv1);
          float s2 = noise(uv2);
          float streaks = mix(s1, s2, 0.55);

          // Fine vertical foam curtains
          float curtain = smoothstep(0.35, 0.85, sin(vUv.x * 28.0 + s1 * 4.0) * 0.5 + 0.5);

          // Frothy white lip crest at top and explosive white splash zone at bottom
          float topFoam = smoothstep(0.82, 0.99, vUv.y + s2 * 0.08);
          float bottomSplash = smoothstep(0.26, 0.0, vUv.y - s1 * 0.12);

          vec3 deepAqua = vec3(0.12, 0.62, 0.82);
          vec3 brightAqua = vec3(0.42, 0.92, 0.98);
          vec3 foamWhite = vec3(0.95, 0.99, 1.0);

          vec3 col = mix(deepAqua, brightAqua, streaks * 0.85 + curtain * 0.25);
          float whiteAmt = clamp(topFoam * 0.9 + bottomSplash * 0.95 + smoothstep(0.6, 0.88, streaks) * 0.62, 0.0, 1.0);
          col = mix(col, foamWhite, whiteAmt);

          // Subtle night moonlight tint
          col *= mix(1.0, 0.52, uNightFactor);

          float sideFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float alpha = clamp((0.68 + whiteAmt * 0.28) * sideFade, 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // Main grand cascade (24m tall, 11.5m wide)
    const mainFall = new THREE.Mesh(createCascadeGeo(11.5, 24.5, 6.2), this.waterfallMat);
    mainFall.position.set(0, -0.4, 0);
    mainFall.renderOrder = 3;
    wfGroup.add(mainFall);

    // Secondary rushing side ribbon beside the main cascade
    const sideFall = new THREE.Mesh(createCascadeGeo(5.8, 22.0, 5.1), this.waterfallMat);
    sideFall.position.set(8.2, -0.4, -1.1);
    sideFall.rotation.y = -0.14;
    sideFall.renderOrder = 3;
    wfGroup.add(sideFall);

    // Upper mountain feed river lip flowing straight out over the cliff
    const feedGeo = new THREE.PlaneGeometry(18.5, 16.0, 10, 10);
    feedGeo.rotateX(-Math.PI / 2);
    const feedPool = new THREE.Mesh(feedGeo, this.waterfallMat);
    feedPool.position.set(2.5, 24.0, -7.8);
    feedPool.renderOrder = 3;
    wfGroup.add(feedPool);

    // Dark wet volcanic cliff rocks framing both flanks & lip of the waterfall
    const wetRockMat = new THREE.MeshStandardMaterial({
      color: '#34403e',
      roughness: 0.34, // wet specular sheen!
      metalness: 0.12,
    });
    const boulderLayout: Array<[number, number, number, number, number, number]> = [
      [-8.5, 6.5, -1.0, 5.5, 11.0, 4.8],
      [-7.2, 18.0, -2.5, 4.6, 8.2, 4.5],
      [6.2, 11.0, -1.8, 3.2, 11.5, 3.5],
      [13.4, 7.2, -1.2, 5.0, 9.8, 4.6],
      [-4.2, 1.2, 4.8, 2.8, 2.2, 2.6],
      [4.5, 1.0, 5.2, 3.2, 1.9, 2.8],
      [10.2, 1.1, 4.2, 2.6, 2.0, 2.4],
      [-1.0, 22.8, -1.5, 3.5, 2.6, 2.6],
      [5.5, 22.5, -1.8, 3.0, 2.4, 2.5],
    ];
    for (const [bx, by, bz, sx, sy, sz] of boulderLayout) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), wetRockMat);
      rock.scale.set(sx, sy, sz);
      rock.position.set(bx, by, bz);
      rock.castShadow = !this.isSoftwareGl;
      rock.receiveShadow = true;
      wfGroup.add(rock);
    }

    // Expanding concentric plunge pool foam ripple rings on the lagoon surface
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.8, 2.75, 36),
        new THREE.MeshBasicMaterial({
          color: '#eefcff',
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(1.2, WATER_LEVEL + 0.16, 6.2);
      ring.renderOrder = 4;
      wfGroup.add(ring);
      this.rippleRings.push({ mesh: ring, phase: i / 3 });
    }

    // Delicate translucent Rainbow Arc shimmering in the daylight mist
    const rbGeo = new THREE.RingGeometry(10.5, 13.8, 40, 1, 0, Math.PI);
    this.rainbowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: 0.34 },
      },
      vertexShader: `
        varying vec2 vPos;
        void main() {
          vPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vPos;
        void main() {
          float r = length(vPos);
          float t = clamp((r - 10.5) / 3.3, 0.0, 1.0);
          vec3 col = mix(vec3(0.55, 0.35, 1.0), vec3(0.2, 0.85, 1.0), smoothstep(0.0, 0.32, t));
          col = mix(col, vec3(0.25, 0.95, 0.45), smoothstep(0.3, 0.55, t));
          col = mix(col, vec3(1.0, 0.88, 0.25), smoothstep(0.55, 0.78, t));
          col = mix(col, vec3(1.0, 0.35, 0.35), smoothstep(0.76, 1.0, t));
          float edge = sin(t * 3.14159);
          float arcFade = smoothstep(0.0, 2.5, vPos.y);
          gl_FragColor = vec4(col, edge * arcFade * uOpacity);
        }
      `,
    });
    const rainbow = new THREE.Mesh(rbGeo, this.rainbowMat);
    rainbow.position.set(1.5, 1.5, 9.5);
    rainbow.renderOrder = 5;
    wfGroup.add(rainbow);

    // 220 Billowing animated waterfall mist & spray particles
    const mistCount = 220;
    const mPositions = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const baseX = (Math.random() - 0.35) * 18;
      const baseZ = 5.5 + (Math.random() - 0.5) * 4.5;
      const life = Math.random() * 2.8;
      const maxLife = 2.0 + Math.random() * 1.6;
      this.mistData.push({
        vx: (Math.random() - 0.5) * 2.2,
        vy: 1.8 + Math.random() * 3.4,
        vz: 1.4 + Math.random() * 3.0,
        life,
        maxLife,
        baseX,
        baseZ,
      });
      mPositions[i * 3] = baseX;
      mPositions[i * 3 + 1] = 0.6 + life * 1.8;
      mPositions[i * 3 + 2] = baseZ;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPositions, 3));
    const mMat = new THREE.PointsMaterial({
      size: 6.2,
      map: this.textures.glowParticle,
      color: '#eaf9ff',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(mGeo, mMat);
    this.mistPoints.renderOrder = 6;
    wfGroup.add(this.mistPoints);
  }

  private buildFoliage(): void {
    const barkMat = new THREE.MeshStandardMaterial({
      map: this.textures.barkMap,
      roughness: 0.92,
      metalness: 0.02,
    });
    const palmFrondMat = new THREE.MeshStandardMaterial({
      color: '#2c9c46',
      roughness: 0.68,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const canopyMatA = new THREE.MeshStandardMaterial({ color: '#1b733e', roughness: 0.8 });
    const canopyMatB = new THREE.MeshStandardMaterial({ color: '#349e4f', roughness: 0.76 });
    const needleMatA = new THREE.MeshStandardMaterial({ color: '#165a38', roughness: 0.82 });
    const needleMatB = new THREE.MeshStandardMaterial({ color: '#267848', roughness: 0.78 });

    let seed = 2026;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isClearZone = (x: number, z: number): boolean => {
      if (Math.hypot(x - 6, z - 6) < 11.5) return true;
      // Keep the waterfall plunge vista open & iconic
      if (Math.hypot(x - WF_POS.x, z - WF_POS.z) < 20) return true;
      return false;
    };

    let palmsPlaced = 0;
    for (let i = 0; i < 420 && palmsPlaced < 125; i++) {
      const a = rand() * Math.PI * 2;
      const r = 12 + Math.sqrt(rand()) * 178;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeightAt(x, z);
      if (y > 0.3 && y < 5.6 && !isClearZone(x, z)) {
        const palm = createPalmTree(barkMat, palmFrondMat, 7.0 + rand() * 5.2, 1.2 + rand() * 1.9);
        palm.position.set(x, y - 0.18, z);
        palm.rotation.y = rand() * Math.PI * 2;
        this.scene.add(palm);
        palmsPlaced++;
      }
    }

    let canopyPlaced = 0;
    for (let i = 0; i < 460 && canopyPlaced < 115; i++) {
      const a = rand() * Math.PI * 2;
      const r = 13 + Math.sqrt(rand()) * 176;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeightAt(x, z);
      if (y >= 3.8 && y < 16.5 && !isClearZone(x, z)) {
        const tree = createCanopyTree(barkMat, canopyMatA, canopyMatB, 0.9 + rand() * 0.85);
        tree.position.set(x, y - 0.25, z);
        tree.rotation.y = rand() * Math.PI * 2;
        this.scene.add(tree);
        canopyPlaced++;
      }
    }

    let conifersPlaced = 0;
    for (let i = 0; i < 320 && conifersPlaced < 68; i++) {
      const a = rand() * Math.PI * 2;
      const r = 24 + Math.sqrt(rand()) * 175;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeightAt(x, z);
      if (y >= 7.5 && !isClearZone(x, z)) {
        const conifer = createRidgeConifer(barkMat, needleMatA, needleMatB, 0.85 + rand() * 0.78);
        conifer.position.set(x, y - 0.22, z);
        conifer.rotation.y = rand() * Math.PI * 2;
        this.scene.add(conifer);
        conifersPlaced++;
      }
    }

    const rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0.05 });
    const rockPts: Array<{ x: number; y: number; z: number; s: number }> = [];
    for (let i = 0; i < 240; i++) {
      const a = rand() * Math.PI * 2;
      const r = 14 + Math.sqrt(rand()) * 195;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeightAt(x, z);
      if (y > -1.4 && !isClearZone(x, z)) {
        rockPts.push({ x, y: y - 0.22, z, s: 0.65 + rand() * 1.9 });
      }
    }
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockPts.length);
    rockMesh.castShadow = !this.isSoftwareGl;
    rockMesh.receiveShadow = true;
    rockPts.forEach((rp, idx) => {
      _v1.set(rp.x, rp.y, rp.z);
      _quat.setFromEuler(new THREE.Euler(rand(), rand() * 3, rand()));
      _scale.set(rp.s * 1.3, rp.s * 0.72, rp.s);
      _mat4.compose(_v1, _quat, _scale);
      rockMesh.setMatrixAt(idx, _mat4);
      _color.setHSL(0.28 + rand() * 0.08, 0.12, 0.34 + rand() * 0.18);
      rockMesh.setColorAt(idx, _color);
    });
    rockMesh.computeBoundingSphere();
    this.scene.add(rockMesh);

    const bushGeo = new THREE.DodecahedronGeometry(1.05, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0.02 });
    const bushPts: Array<{ x: number; y: number; z: number; s: number }> = [];
    for (let i = 0; i < 420; i++) {
      const a = rand() * Math.PI * 2;
      const r = 10 + Math.sqrt(rand()) * 175;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeightAt(x, z);
      if (y > 1.0 && !isClearZone(x, z)) {
        bushPts.push({ x, y: y + 0.38, z, s: 0.7 + rand() * 1.15 });
      }
    }
    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushPts.length);
    bushPts.forEach((bp, idx) => {
      _v1.set(bp.x, bp.y, bp.z);
      _quat.setFromEuler(new THREE.Euler(0, rand() * Math.PI, 0));
      _scale.set(bp.s * 1.25, bp.s * 0.7, bp.s);
      _mat4.compose(_v1, _quat, _scale);
      bushMesh.setMatrixAt(idx, _mat4);
      _color.setHSL(0.31 + rand() * 0.08, 0.54, 0.25 + rand() * 0.2);
      bushMesh.setColorAt(idx, _color);
    });
    bushMesh.computeBoundingSphere();
    this.scene.add(bushMesh);
  }

  private buildWildlife(): void {
    // 1. Spotted Jungle Deer & Antlered Stags grazing & wandering across meadows
    const deerSpots: Array<[number, number, boolean]> = [
      [16, 12, true],
      [22, 18, false],
      [14, 24, false],
      [-10, 8, true],
      [32, 34, false],
      [42, 42, true],
      [-62, -56, true],
      [-74, -64, false],
      [96, -42, true],
      [108, -50, false],
      [120, -34, false],
      [12, 82, true],
    ];
    deerSpots.forEach(([x, z, antlers], i) => {
      const deer = createDeer(antlers, x, z, i * 1.15);
      deer.group.position.set(x, Math.max(WATER_LEVEL + 0.5, terrainHeightAt(x, z)), z);
      this.scene.add(deer.group);
      this.wildlife.push(deer);
    });

    // 2. Emerald Tigers prowling jungle ridge trails & Mistwood Atoll
    const tigerSpots: Array<[number, number]> = [
      [48, 22],
      [-56, -42],
      [112, -62],
      [28, -8],
    ];
    tigerSpots.forEach(([x, z], i) => {
      const tiger = createTiger(x, z, i * 1.7);
      tiger.group.position.set(x, Math.max(WATER_LEVEL + 0.5, terrainHeightAt(x, z)), z);
      this.scene.add(tiger.group);
      this.wildlife.push(tiger);
    });

    // 3. Lagoon Sea Turtles swimming smoothly just below turquoise waves
    const turtleSpots: Array<[number, number, number]> = [
      [-16, 28, 12],
      [-26, 36, 14],
      [52, -22, 15],
      [62, -28, 13],
      [-14, -36, 11],
      [66, 34, 12],
      [-8, 60, 14],
    ];
    turtleSpots.forEach(([cx, cz, rad], i) => {
      const turtle = createSeaTurtle(cx, cz, rad, 0.22 + (i % 3) * 0.05, i * 1.1);
      turtle.group.position.set(cx + rad, WATER_LEVEL - 0.22, cz);
      this.scene.add(turtle.group);
      this.wildlife.push(turtle);
    });

    // 4. Coastal Flamingos wading along shallow lagoon banks
    const flamingoSpots: Array<[number, number]> = [
      [-12, 22],
      [-15, 25],
      [-19, 27],
      [-46, 44],
      [-49, 41],
      [46, -15],
      [49, -18],
      [-6, 54],
    ];
    flamingoSpots.forEach(([x, z], i) => {
      const f = createFlamingo(x, z, i * 0.9);
      const y = Math.min(WATER_LEVEL + 0.15, Math.max(WATER_LEVEL - 0.45, terrainHeightAt(x, z)));
      f.group.position.set(x, y, z);
      f.group.rotation.y = i * 1.4;
      this.scene.add(f.group);
      this.wildlife.push(f);
    });

    // 5. Vibrant Lagoon Sea Turtles cruising at varied reef depths
    // (Schooling reef fish & gliding manta rays are managed by buildUnderwaterEcosystem!)

    // 6. Fluttering Butterflies near Emerald Sanctuary & Waterfall mist
    const bfColors = ['#fde047', '#34d399', '#67e8f9', '#fb7185'];
    for (let i = 0; i < 16; i++) {
      const nearFalls = i >= 8;
      const cx = nearFalls ? WF_POS.x + 12 + (i % 4) * 3 : 4 + (i % 4) * 4;
      const cz = nearFalls ? WF_POS.z + 12 + Math.floor((i - 8) / 4) * 4 : 4 + Math.floor(i / 4) * 4;
      const by = Math.max(WATER_LEVEL + 1.8, terrainHeightAt(cx, cz)) + 1.8 + (i % 3) * 0.9;
      const bf = createButterfly(cx, cz, by, i * 0.9, bfColors[i % bfColors.length]);
      this.scene.add(bf.group);
      this.butterflies.push(bf);
    }
  }

  private buildBirds(): void {
    const wingGeo = new THREE.BoxGeometry(0.95, 0.06, 0.32);
    wingGeo.translate(0.47, 0, 0);
    const birdMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', side: THREE.DoubleSide });

    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.rotation.y = Math.PI;
      group.add(leftWing);
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      group.add(rightWing);
      this.scene.add(group);

      this.birds.push({
        group,
        leftWing,
        rightWing,
        center: new THREE.Vector3(((i % 3) - 1) * 45, 0, (Math.floor(i / 3) - 2) * 32),
        radius: 26 + (i % 4) * 14,
        speed: 0.22 + (i % 5) * 0.04,
        phase: i * 1.35,
        altitude: 22 + (i % 5) * 5.5,
      });
    }
  }

  private buildLotusAndRuins(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneMap,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.22,
      roughness: 0.8,
    });

    const archGroup = new THREE.Group();
    const ay = terrainHeightAt(6, -6);
    archGroup.position.set(6, ay, -6);
    for (const sx of [-4.8, 4.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.88, 9.4, 8), stoneMat);
      col.position.set(sx, 4.7, 0);
      col.castShadow = true;
      col.receiveShadow = true;
      archGroup.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(12.8, 1.25, 1.7), stoneMat);
    lintel.position.set(0, 9.6, 0);
    lintel.castShadow = true;
    archGroup.add(lintel);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 0.8,
      roughness: 0.15,
      metalness: 0.65,
    });
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), crystalMat);
    crest.position.set(0, 11.2, 0);
    archGroup.add(crest);
    this.scene.add(archGroup);

    const padMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.7 });
    const flowerMat = new THREE.MeshStandardMaterial({
      color: '#f472b6',
      emissive: '#ec4899',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const lotusCoords: Array<[number, number]> = [
      [-12, 26], [-18, 30], [-8, 32], [-24, 34], [-15, 38],
      [48, -18], [56, -24], [44, -28], [62, -20],
      [-14, -34], [-22, -38], [-10, -40],
      [64, 30], [72, 36], [-6, 58], [-12, 62],
    ];
    for (const [lx, lz] of lotusCoords) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.09, 12), padMat);
      pad.position.set(lx, WATER_LEVEL + 0.09, lz);
      this.scene.add(pad);

      const bloom = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), flowerMat);
      bloom.position.set(lx, WATER_LEVEL + 0.32, lz);
      this.scene.add(bloom);
    }

    const plazaMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 0.38, 20), plazaMat);
    plaza.position.set(6, terrainHeightAt(6, 6) - 0.14, 6);
    plaza.receiveShadow = true;
    this.scene.add(plaza);
  }

  private buildShards(): void {
    const geo = new THREE.OctahedronGeometry(0.62, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: '#67e8f9',
      emissive: '#06b6d4',
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.7,
    });

    const coords: Array<[number, number, number]> = [
      [6, 1.5, 0], [13, 1.5, 6], [-2, 1.5, 4],
      [-10, 1.8, 25], [-18, 1.8, 30], [-28, 1.8, 34], [-44, 1.6, 44],
      [44, 2.5, -16], [56, 3.2, -23], [68, 2.5, -30],
      [96, 1.7, -46], [118, 1.7, -50], [108, 1.7, -64],
      [-32, 2.8, -26], [-42, 3.4, -38], [-64, 1.7, -58], [-82, 1.7, -74],
      [-20, 7.5, 10], [34, 8.2, -24], [-38, 10.5, -18],
    ];

    coords.forEach(([x, lift, z], idx) => {
      const mesh = new THREE.Mesh(geo, mat);
      const baseY = Math.max(WATER_LEVEL + 0.9, groundHeightAt(x, z)) + lift;
      mesh.position.set(x, baseY, z);
      this.scene.add(mesh);
      this.shards.push({
        mesh,
        baseY,
        x,
        z,
        collected: false,
        respawnTimer: 0,
        phase: idx * 0.7,
      });
    });
  }

  private buildFireflies(): void {
    const count = 150;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 8 + Math.random() * 145;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = Math.max(WATER_LEVEL + 1.4, terrainHeightAt(x, z)) + 1.4 + Math.random() * 5.5;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.25,
      map: this.textures.glowParticle,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflies = new THREE.Points(geo, mat);
    this.scene.add(this.fireflies);
  }

  public syncSaveState(next: GameSaveState): void {
    this.saveState = next;
    const preset: AvatarPreset =
      AVATAR_PRESETS.find((p) => p.id === next.avatarPresetId) ?? AVATAR_PRESETS[0];
    this.explorer.applyPreset(preset);
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  public setTimeCyclePreset(preset: TimeCyclePreset): void {
    this.timeCyclePreset = preset;
  }

  public setMuted(mute: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(mute);
  }

  public playUpgradeSound(): void {
    this.audio.unlock();
    this.audio.playUpgrade();
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  public setTouchJump(active: boolean): void {
    if (active && !this.touchJump) {
      this.jumpQueued = true;
    }
    this.touchJump = active;
    this.audio.unlock();
  }

  public setTouchDive(active: boolean): void {
    this.touchDive = active;
    this.audio.unlock();
  }

  public toggleDiveMode(): void {
    this.audio.unlock();
    if (!this.inWater) {
      // Gently hop toward nearest lagoon water if tapped on land? No, just toggle intent cleanly.
      this.diveToggleActive = !this.diveToggleActive;
      return;
    }
    this.diveToggleActive = !this.diveToggleActive;
  }

  public teleportToBiome(biomeId: 'sanctuary' | 'lagoon' | 'ridge' | 'mistwood' | 'waterfall'): void {
    const targets: Record<string, [number, number]> = {
      sanctuary: [6, 6],
      lagoon: [-42, 40],
      ridge: [-66, -60],
      mistwood: [98, -46],
      waterfall: [-14, -14], // Scenic front-row view looking straight at Grand Canopy Falls!
    };
    const [tx, tz] = targets[biomeId];
    const ty = Math.max(WATER_LEVEL + 0.5, groundHeightAt(tx, tz)) + 1.5;
    this.playerPos.set(tx, ty, tz);
    this.playerVel.set(0, 0, 0);
    this.isGliding = false;
    if (biomeId === 'waterfall') {
      this.camYaw = Math.PI * 0.25;
      this.camPitch = 0.22;
      this.playerYaw = Math.PI * 1.25;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.audio.unlock();
    const code = e.code;
    if (code === 'Space' && !this.keys.has('Space')) {
      this.jumpQueued = true;
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.pointerDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.006;
    const minPitch = this.inWater ? -0.68 : 0.08;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, minPitch, 1.15);
  };

  private onPointerUp = (): void => {
    this.pointerDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.015, 7, 42);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    const timeScale = this.saveState.slowMode ? 0.45 : 1.0;

    this.elapsed += dt * timeScale;
    this.updateDayNight(dt * timeScale);
    this.updatePlayer(dt, timeScale);
    this.updateWildlife(dt * timeScale);
    this.updateWaterfall(dt * timeScale);
    this.updateWorldProps(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.loop(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private updateDayNight(dt: number): void {
    let phase = 0;
    if (this.timeCyclePreset === 'day') phase = 0.25;
    else if (this.timeCyclePreset === 'golden') phase = 0.48;
    else if (this.timeCyclePreset === 'night') phase = 0.78;
    else {
      this.cycleTime = (this.cycleTime + dt) % DAY_CYCLE_DURATION;
      phase = this.cycleTime / DAY_CYCLE_DURATION;
    }

    const sunAngle = phase * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 110;
    const sunY = Math.max(-24, elev * 115);
    const sunZ = 65;

    this.sunLight.position.set(
      this.playerPos.x + sunX * 0.5,
      Math.max(18, sunY),
      this.playerPos.z + sunZ * 0.5,
    );
    this.sunLight.target.position.copy(this.playerPos);
    this.sunLight.target.updateMatrixWorld();

    const dayFactor = THREE.MathUtils.clamp((elev + 0.12) / 0.45, 0, 1);
    const goldenFactor = Math.exp(-Math.pow((elev - 0.12) * 5.2, 2));
    const nightFactor = 1 - dayFactor;

    _color.set('#08172b').lerp(new THREE.Color('#1d6fd1'), dayFactor);
    _color.lerp(new THREE.Color('#5a4e8c'), goldenFactor * 0.45);
    this.skyMaterial.uniforms.uTopColor.value.copy(_color);

    _color.set('#122a44').lerp(new THREE.Color('#66b8eb'), dayFactor);
    _color.lerp(new THREE.Color('#e08a6c'), goldenFactor * 0.55);
    this.skyMaterial.uniforms.uMidColor.value.copy(_color);

    _color.set('#142f48').lerp(new THREE.Color('#c8eef8'), dayFactor);
    _color.lerp(new THREE.Color('#f7a96d'), goldenFactor * 0.8);
    this.skyHorizonCol.copy(_color);
    this.skyMaterial.uniforms.uHorizonColor.value.copy(_color);
    this.skyMaterial.uniforms.uSunDir.value.set(sunX, Math.max(2, sunY), sunZ).normalize();
    this.skyMaterial.uniforms.uNightFactor.value = nightFactor;

    const camDepth = Math.max(0, WATER_LEVEL - this.camera.position.y);
    if (this.scene.fog instanceof THREE.FogExp2) {
      if (this.isCamUnderwater) {
        const depthT = THREE.MathUtils.clamp(camDepth / 14, 0, 1);
        this.targetFogCol.copy(this.uwShallowFogCol).lerp(this.uwDeepFogCol, depthT);
        this.scene.fog.color.lerp(this.targetFogCol, 0.14);
        this.scene.fog.density = THREE.MathUtils.lerp(
          this.scene.fog.density,
          0.022 + depthT * 0.022,
          0.12,
        );
      } else {
        this.scene.fog.color.lerp(this.skyHorizonCol, 0.14);
        this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, 0.0023, 0.12);
      }
    }

    const uwSunDim = this.isCamUnderwater ? THREE.MathUtils.clamp(1 - camDepth * 0.04, 0.42, 0.9) : 1.0;
    this.sunLight.intensity = (0.58 + dayFactor * 1.92) * uwSunDim;
    this.sunLight.color
      .set('#93c5fd')
      .lerp(new THREE.Color('#fff3d4'), dayFactor)
      .lerp(new THREE.Color('#ffb46e'), goldenFactor * 0.72);
    this.hemiLight.intensity = this.isCamUnderwater ? 0.85 : 0.42 + dayFactor * 0.58;
    this.rimLight.intensity = 0.45 + nightFactor * 0.35;

    this.terrainCausticsUniform.value = this.elapsed;
    this.underwaterWorld.swayTimeUniform.value = this.elapsed;
    this.underwaterWorld.godRayMat.uniforms.uTime.value = this.elapsed;
    this.underwaterWorld.godRayMat.uniforms.uIntensity.value =
      this.isCamUnderwater ? Math.max(0.04, dayFactor * 0.18) : Math.max(0.01, dayFactor * 0.04);

    this.waterMaterial.uniforms.uTime.value = this.elapsed;
    this.waterMaterial.uniforms.uSunDir.value.copy(this.skyMaterial.uniforms.uSunDir.value);
    this.waterMaterial.uniforms.uSunColor.value.copy(this.sunLight.color);
    this.waterMaterial.uniforms.uFogColor.value.copy(
      this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.color : this.skyHorizonCol,
    );
    this.waterMaterial.uniforms.uFogDensity.value =
      this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0.0023;
    this.waterMaterial.uniforms.uNightFactor.value = nightFactor;

    this.waterfallMat.uniforms.uNightFactor.value = nightFactor;
    this.rainbowMat.uniforms.uOpacity.value = this.isCamUnderwater ? 0 : Math.max(0, dayFactor * 0.36);

    (this.fireflies.material as THREE.PointsMaterial).opacity =
      this.isCamUnderwater ? 0 : 0.1 + nightFactor * 0.82;
    this.cloudGroup.rotation.y = this.elapsed * 0.007;
  }

  private updateWaterfall(dt: number): void {
    this.waterfallMat.uniforms.uTime.value = this.elapsed;

    // Expanding plunge-pool foam ripple rings
    for (const r of this.rippleRings) {
      r.phase = (r.phase + dt * 0.42) % 1;
      const sc = 1.0 + r.phase * 4.8;
      r.mesh.scale.set(sc, sc, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - r.phase) * 0.55;
    }

    // Rising billowing mist spray plume
    const posAttr = this.mistPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.mistData.length; i++) {
      const m = this.mistData[i];
      m.life += dt;
      if (m.life >= m.maxLife) {
        m.life = 0;
        posAttr.setXYZ(i, m.baseX, 0.8, m.baseZ);
      } else {
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + m.vx * dt,
          posAttr.getY(i) + m.vy * dt,
          posAttr.getZ(i) + m.vz * dt,
        );
      }
    }
    posAttr.needsUpdate = true;

    // Update splash ripples
    for (const r of this.splashRipples) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const t = r.life / r.maxLife;
        r.mesh.scale.setScalar(0.55 + t * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.65;
      }
    }

    // Update splash droplet spray particles
    const spPos = this.sprayPoints.geometry.attributes.position as THREE.BufferAttribute;
    let spDirty = false;
    for (let i = 0; i < this.sprayData.length; i++) {
      const p = this.sprayData[i];
      if (p.life >= p.maxLife) continue;
      p.life += dt;
      p.vy -= 14.5 * dt;
      if (p.life >= p.maxLife) {
        spPos.setY(i, -999);
      } else {
        spPos.setXYZ(
          i,
          spPos.getX(i) + p.vx * dt,
          spPos.getY(i) + p.vy * dt,
          spPos.getZ(i) + p.vz * dt,
        );
      }
      spDirty = true;
    }
    if (spDirty) spPos.needsUpdate = true;

    // Update rising underwater bubbles
    const bPos = this.bubblePoints.geometry.attributes.position as THREE.BufferAttribute;
    let bDirty = false;
    for (let i = 0; i < this.bubbleData.length; i++) {
      const b = this.bubbleData[i];
      if (b.life >= b.maxLife) continue;
      b.life += dt;
      const ny = bPos.getY(i) + b.vy * dt;
      if (b.life >= b.maxLife || ny >= WATER_LEVEL - 0.05) {
        b.life = b.maxLife;
        bPos.setY(i, -999);
      } else {
        bPos.setXYZ(
          i,
          bPos.getX(i) + (b.vx + Math.sin(this.elapsed * 5 + i) * 0.35) * dt,
          ny,
          bPos.getZ(i) + (b.vz + Math.cos(this.elapsed * 4 + i) * 0.35) * dt,
        );
      }
      bDirty = true;
    }
    if (bDirty) bPos.needsUpdate = true;

    // Continuous turbulent plunge-pool bubble plume right beneath Grand Canopy Falls
    if (Math.random() < dt * 16) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.5 + Math.random() * 5.2;
      this.spawnBubble(
        WF_POS.x + 5.2 + Math.cos(ang) * rad,
        -5.5 - Math.random() * 3.5,
        WF_POS.z + 5.2 + Math.sin(ang) * rad,
      );
    }
  }

  private updateWildlife(dt: number): void {
    for (const entity of this.wildlife) {
      if (entity.kind === 'deer') {
        const dx = entity.targetX - entity.x;
        const dz = entity.targetZ - entity.z;
        const dist = Math.hypot(dx, dz);

        if (entity.waitTimer > 0) {
          entity.waitTimer -= dt;
          // Graceful grazing head-dip animation while paused
          entity.neckPivot.rotation.x = THREE.MathUtils.damp(
            entity.neckPivot.rotation.x,
            0.78 + Math.sin(this.elapsed * 3.0 + entity.phase) * 0.08,
            4,
            dt,
          );
          entity.legs.forEach((leg) => (leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x, 0, 8, dt)));
        } else if (dist < 1.2) {
          entity.waitTimer = 2.0 + ((entity.phase * 13) % 3.5);
          const a = Math.random() * Math.PI * 2;
          const r = 4 + Math.random() * 14;
          const nx = entity.homeX + Math.cos(a) * r;
          const nz = entity.homeZ + Math.sin(a) * r;
          if (terrainHeightAt(nx, nz) > WATER_LEVEL + 1.2) {
            entity.targetX = nx;
            entity.targetZ = nz;
          }
        } else {
          entity.neckPivot.rotation.x = THREE.MathUtils.damp(entity.neckPivot.rotation.x, 0.05, 5, dt);
          const moveStep = Math.min(dist, entity.speed * dt);
          entity.x += (dx / dist) * moveStep;
          entity.z += (dz / dist) * moveStep;
          const targetYaw = Math.atan2(dx, dz);
          entity.yaw += Math.atan2(Math.sin(targetYaw - entity.yaw), Math.cos(targetYaw - entity.yaw)) * Math.min(1, dt * 6);
          const swing = Math.sin(this.elapsed * 5.2 + entity.phase) * 0.42;
          entity.legs[0].rotation.x = swing;
          entity.legs[1].rotation.x = -swing;
          entity.legs[2].rotation.x = -swing;
          entity.legs[3].rotation.x = swing;
        }
        const gy = Math.max(WATER_LEVEL + 0.5, terrainHeightAt(entity.x, entity.z));
        entity.group.position.set(entity.x, gy, entity.z);
        entity.group.rotation.y = entity.yaw;
        entity.tail.rotation.z = Math.sin(this.elapsed * 4.5 + entity.phase) * 0.2;
      } else if (entity.kind === 'tiger') {
        const dx = entity.targetX - entity.x;
        const dz = entity.targetZ - entity.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.5) {
          const a = Math.random() * Math.PI * 2;
          const r = 8 + Math.random() * 18;
          const nx = entity.homeX + Math.cos(a) * r;
          const nz = entity.homeZ + Math.sin(a) * r;
          if (terrainHeightAt(nx, nz) > WATER_LEVEL + 1.5) {
            entity.targetX = nx;
            entity.targetZ = nz;
          }
        } else {
          const step = Math.min(dist, entity.speed * dt);
          entity.x += (dx / dist) * step;
          entity.z += (dz / dist) * step;
          const ty = Math.atan2(dx, dz);
          entity.yaw += Math.atan2(Math.sin(ty - entity.yaw), Math.cos(ty - entity.yaw)) * Math.min(1, dt * 6);
          const swing = Math.sin(this.elapsed * 5.8 + entity.phase) * 0.48;
          entity.legs[0].rotation.x = swing;
          entity.legs[1].rotation.x = -swing;
          entity.legs[2].rotation.x = -swing;
          entity.legs[3].rotation.x = swing;
        }
        const gy = Math.max(WATER_LEVEL + 0.5, terrainHeightAt(entity.x, entity.z));
        entity.group.position.set(entity.x, gy, entity.z);
        entity.group.rotation.y = entity.yaw;
        entity.tail.rotation.z = Math.sin(this.elapsed * 3.8 + entity.phase) * 0.28;
      } else if (entity.kind === 'turtle') {
        const a = this.elapsed * entity.speed + entity.phase;
        const tx = entity.centerX + Math.cos(a) * entity.radius;
        const tz = entity.centerZ + Math.sin(a) * entity.radius;
        const baseY = WATER_LEVEL - 0.85 - (entity.phase % 4) * 0.9;
        const safeY = Math.max(terrainHeightAt(tx, tz) + 1.1, baseY + Math.sin(a * 3) * 0.35);
        entity.group.position.set(tx, Math.min(WATER_LEVEL - 0.35, safeY), tz);
        entity.group.rotation.y = -a;
        const stroke = Math.sin(this.elapsed * 3.2 + entity.phase) * 0.34;
        entity.flippers[0].rotation.z = stroke;
        entity.flippers[1].rotation.z = -stroke;
      } else if (entity.kind === 'flamingo') {
        entity.neckPivot.rotation.x = Math.sin(this.elapsed * 1.1 + entity.phase) * 0.25 + 0.1;
        entity.neckPivot.rotation.y = Math.sin(this.elapsed * 0.65 + entity.phase) * 0.35;
      }
    }

    // Schooling tropical fish with smooth diver-avoidance steering!
    for (const f of this.underwaterWorld.fishSchools) {
      const a = this.elapsed * f.orbitSpeed + f.phase;
      const goalX = f.schoolX + Math.cos(a) * f.orbitRadius + f.offsetX;
      const goalZ = f.schoolZ + Math.sin(a) * f.orbitRadius + f.offsetZ;
      const goalY = Math.max(
        terrainHeightAt(goalX, goalZ) + 0.75,
        Math.min(WATER_LEVEL - 0.55, f.baseDepth + f.offsetY + Math.sin(a * 2.4) * 0.45),
      );

      const dxP = f.posX - this.playerPos.x;
      const dyP = f.posY - this.playerPos.y;
      const dzP = f.posZ - this.playerPos.z;
      const distP = Math.hypot(dxP, dyP, dzP);
      if (this.inWater && distP < 6.5 && distP > 0.05) {
        const push = (1 - distP / 6.5) * 6.5;
        f.avoidX += (dxP / distP) * push * dt * 2.4;
        f.avoidZ += (dzP / distP) * push * dt * 2.4;
      }
      f.avoidX = THREE.MathUtils.damp(f.avoidX, 0, 2.2, dt);
      f.avoidZ = THREE.MathUtils.damp(f.avoidZ, 0, 2.2, dt);

      const nextX = goalX + f.avoidX;
      const nextZ = goalZ + f.avoidZ;
      const moveX = nextX - f.posX;
      const moveZ = nextZ - f.posZ;
      f.posX = THREE.MathUtils.damp(f.posX, nextX, 4.5, dt);
      f.posY = THREE.MathUtils.damp(f.posY, goalY, 4.0, dt);
      f.posZ = THREE.MathUtils.damp(f.posZ, nextZ, 4.5, dt);

      f.group.position.set(f.posX, f.posY, f.posZ);
      if (Math.hypot(moveX, moveZ) > 0.005) {
        f.group.rotation.y = Math.atan2(moveX, moveZ);
      }
      const wagSpeed = distP < 6.5 ? 16 : 9.5;
      f.tail.rotation.y = Math.sin(this.elapsed * wagSpeed + f.phase) * 0.45;
    }

    // Gliding deep-trench Manta Rays with wing-tip undulation
    for (const m of this.underwaterWorld.mantaRays) {
      const a = this.elapsed * m.speed + m.phase;
      const mx = m.centerX + Math.cos(a) * m.radius;
      const mz = m.centerZ + Math.sin(a) * m.radius;
      const my = Math.max(
        terrainHeightAt(mx, mz) + 1.8,
        Math.min(WATER_LEVEL - 2.2, m.depth + Math.sin(a * 2.0) * 0.75),
      );
      m.group.position.set(mx, my, mz);
      m.group.rotation.y = -a;
      const wingFlap = Math.sin(this.elapsed * 2.1 + m.phase) * 0.3;
      m.leftWingPivot.rotation.z = wingFlap;
      m.rightWingPivot.rotation.z = -wingFlap;
      m.tail.rotation.y = Math.sin(this.elapsed * 2.5 + m.phase) * 0.2;
    }

    for (const bf of this.butterflies) {
      const a = this.elapsed * bf.speed + bf.phase;
      bf.group.position.set(
        bf.centerX + Math.cos(a) * bf.radius,
        bf.baseY + Math.sin(a * 3.2) * 0.85,
        bf.centerZ + Math.sin(a) * bf.radius,
      );
      bf.group.rotation.y = -a;
      const flap = Math.sin(this.elapsed * 18 + bf.phase) * 0.95;
      bf.leftWing.rotation.z = -flap;
      bf.rightWing.rotation.z = flap;
    }
  }

  private updatePlayer(dt: number, timeScale: number): void {
    const effDt = dt * timeScale;
    let inX = this.touchMove.x;
    let inZ = this.touchMove.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inZ -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;

    const inputLen = Math.hypot(inX, inZ);
    if (inputLen > 1) {
      inX /= inputLen;
      inZ /= inputLen;
    }

    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && inputLen > 0.1;
    const holdingJump = this.keys.has('Space') || this.keys.has('KeyE') || this.touchJump;
    const holdingDive =
      this.keys.has('KeyC') ||
      this.keys.has('KeyQ') ||
      this.touchDive ||
      this.diveToggleActive;

    const bootsMult = 1 + this.saveState.upgrades.boots * 0.14;
    const gliderMult = 1 + this.saveState.upgrades.glider * 0.16;

    const groundY = groundHeightAt(this.playerPos.x, this.playerPos.z);
    const colDepth = Math.max(0, WATER_LEVEL - groundY);
    const waveSurfaceY = WATER_LEVEL + sampleWaveHeight(this.playerPos.x, this.playerPos.z, this.elapsed, colDepth);
    this.inWater = this.playerPos.y <= waveSurfaceY - 0.38 && groundY < WATER_LEVEL - 0.25;

    if (this.inWater && !this.wasInWater) {
      const impact = Math.min(1.4, Math.max(0.35, Math.abs(this.playerVel.y) / 9.5));
      this.audio.playSplash(impact);
      this.spawnSplashRipple(this.playerPos.x, this.playerPos.z, 3.8 + impact * 2.8, 1.15);
      this.spawnSplashBurst(this.playerPos.x, this.playerPos.z, impact);
      // Preserve plunge entry momentum cleanly instead of hard snapping
      this.playerVel.y *= 0.55;
      for (let b = 0; b < 8; b++) {
        this.spawnBubble(this.playerPos.x, Math.min(waveSurfaceY - 0.35, this.playerPos.y + 0.6), this.playerPos.z);
      }
    }
    this.wasInWater = this.inWater;

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const moveDirX = -sinY * inZ + cosY * inX;
    const moveDirZ = -cosY * inZ - sinY * inX;

    let maxSpeed = 12.0 * bootsMult;
    if (this.isGliding) maxSpeed = 16.5 * gliderMult;
    else if (this.inWater) maxSpeed = (this.isDiving ? 10.6 : 9.6) * bootsMult * (sprinting ? 1.25 : 1.0);
    else if (sprinting) maxSpeed = 19.5 * bootsMult;

    // Hydrodynamic drag inside water gives smooth gliding swim inertia
    const accel = this.inWater ? 5.2 : this.isGrounded ? 14 : this.isGliding ? 5.5 : 8.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, moveDirX * maxSpeed, accel, effDt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, moveDirZ * maxSpeed, accel, effDt);

    if (inputLen > 0.1) {
      this.targetYaw = Math.atan2(moveDirX, moveDirZ);
      let deltaAngle = this.targetYaw - this.playerYaw;
      while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
      while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
      this.playerYaw += deltaAngle * Math.min(1, effDt * (this.inWater ? 8.5 : 12));
    }

    const wfDist = Math.hypot(this.playerPos.x - WF_POS.x, this.playerPos.z - WF_POS.z);

    if (this.inWater) {
      this.isGliding = false;
      this.isGrounded = false;

      // Exact submerged depth & wave-coupled Archimedes buoyancy!
      const playerDepth = Math.max(0, waveSurfaceY - this.playerPos.y);
      this.currentWaterDepth = playerDepth;
      const submergedFrac = THREE.MathUtils.clamp((waveSurfaceY - 0.52 - this.playerPos.y) / 1.4, -1, 1);

      // Vertical diving & buoyant swim physics
      let targetVy = submergedFrac * 6.8;
      if (holdingDive && colDepth > 1.2) {
        targetVy = -7.8 * Math.sqrt(bootsMult);
      } else if (holdingJump) {
        // Breach out of water with an upward jump when right at the surface
        if (playerDepth < 1.15 && this.jumpQueued && !holdingDive) {
          this.diveToggleActive = false;
          this.playerVel.y = 11.4;
          this.playerPos.y = waveSurfaceY + 0.15;
          this.inWater = false;
          this.spawnSplashRipple(this.playerPos.x, this.playerPos.z, 3.6, 0.9);
          this.audio.playSplash(0.55);
        } else {
          this.diveToggleActive = false;
          targetVy = 7.6 * Math.sqrt(bootsMult);
        }
      }

      if (this.inWater) {
        // Waterfall radial outward pushback current & gentle plunge swirl
        const plungeX = WF_POS.x + 5.2;
        const plungeZ = WF_POS.z + 5.2;
        const dxW = this.playerPos.x - plungeX;
        const dzW = this.playerPos.z - plungeZ;
        const distPlunge = Math.hypot(dxW, dzW);
        if (distPlunge < 14 && distPlunge > 0.25) {
          const pushStrength = (1 - distPlunge / 14) * 9.5;
          this.playerVel.x += (dxW / distPlunge) * pushStrength * effDt;
          this.playerVel.z += (dzW / distPlunge) * pushStrength * effDt;
          if (distPlunge < 6.5) targetVy -= 2.2 * (1 - distPlunge / 6.5);
        }

        this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, targetVy, 5.5, effDt);
      }

      this.isDiving = this.inWater && playerDepth > 1.35;

      // Wake ripples on surface or rising bubbles when underwater
      const hSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (this.isDiving || Math.abs(this.playerVel.y) > 2.2) {
        this.bubbleEmitAccum += effDt * (hSpd > 2 ? 12 : 4);
        if (this.bubbleEmitAccum >= 1) {
          this.bubbleEmitAccum = 0;
          this.spawnBubble(this.playerPos.x, this.playerPos.y + 1.0, this.playerPos.z);
        }
        this.bubbleAudioAccum += effDt;
        if (this.bubbleAudioAccum > 2.8 + Math.random() * 1.8) {
          this.bubbleAudioAccum = 0;
          this.audio.playBubblePop();
        }
      } else if (hSpd > 1.8) {
        this.wakeAccum += effDt;
        if (this.wakeAccum > 0.34) {
          this.wakeAccum = 0;
          this.spawnSplashRipple(this.playerPos.x, this.playerPos.z, 2.3, 0.95);
        }
      }
    } else {
      this.currentWaterDepth = 0;
      this.isDiving = false;
      this.diveToggleActive = false;
      if (this.jumpQueued && this.isGrounded) {
        this.playerVel.y = 11.8;
        this.isGrounded = false;
      } else if (!this.isGrounded && holdingJump && this.playerVel.y < 1.2) {
        this.isGliding = true;
        const sinkCap = -2.1 / Math.sqrt(gliderMult);
        this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, sinkCap, 6, effDt);
      } else {
        this.isGliding = false;
        this.playerVel.y -= 26.5 * effDt;
      }
    }
    this.jumpQueued = false;

    this.playerPos.x += this.playerVel.x * effDt;
    this.playerPos.z += this.playerVel.z * effDt;
    this.playerPos.y += this.playerVel.y * effDt;

    const distFromCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (distFromCenter > WORLD_RADIUS - 20) {
      const pull = (WORLD_RADIUS - 20) / distFromCenter;
      this.playerPos.x *= pull;
      this.playerPos.z *= pull;
    }

    const newGroundY = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= newGroundY) {
      this.playerPos.y = newGroundY;
      if (this.playerVel.y < 0) this.playerVel.y = 0;
      this.isGrounded = !this.inWater;
      this.isGliding = false;
    } else if (!this.inWater && this.playerPos.y - newGroundY > 0.25) {
      this.isGrounded = false;
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.explorer.root.position.copy(this.playerPos);
    this.explorer.root.rotation.y = this.playerYaw;

    this.walkAnimPhase += effDt * (horizSpeed * 0.85 + (this.inWater ? 3.0 : 0));
    const swing = Math.sin(this.walkAnimPhase) * Math.min(1, Math.max(0.25, horizSpeed / 9)) * 0.65;

    if (this.isGliding) {
      this.explorer.body.rotation.x = THREE.MathUtils.damp(this.explorer.body.rotation.x, 0.36, 10, effDt);
      this.explorer.leftLeg.rotation.x = 0.25;
      this.explorer.rightLeg.rotation.x = 0.1;
      this.explorer.leftArm.rotation.x = -0.35;
      this.explorer.rightArm.rotation.x = -0.35;
      this.explorer.gliderGroup.visible = true;
      const ws = THREE.MathUtils.damp(this.explorer.gliderGroup.scale.x, 1, 10, effDt);
      this.explorer.gliderGroup.scale.setScalar(ws);
      this.explorer.leftWing.rotation.y = Math.PI + Math.sin(this.elapsed * 4.5) * 0.05;
      this.explorer.rightWing.rotation.y = -Math.sin(this.elapsed * 4.5) * 0.05;
    } else {
      const swimTilt = this.isDiving
        ? THREE.MathUtils.clamp(0.95 - this.playerVel.y * 0.08, 0.45, 1.38)
        : this.inWater
          ? 0.65
          : Math.min(0.18, horizSpeed * 0.01);
      this.explorer.body.rotation.x = THREE.MathUtils.damp(this.explorer.body.rotation.x, swimTilt, 8, effDt);
      const kickMult = this.inWater ? 0.85 : 1.0;
      this.explorer.leftLeg.rotation.x = swing * kickMult;
      this.explorer.rightLeg.rotation.x = -swing * kickMult;
      this.explorer.leftArm.rotation.x = this.inWater ? -0.9 + swing * 0.65 : -swing * 0.85;
      this.explorer.rightArm.rotation.x = this.inWater ? -0.9 - swing * 0.65 : swing * 0.85;
      const ws = THREE.MathUtils.damp(this.explorer.gliderGroup.scale.x, 0.01, 12, effDt);
      this.explorer.gliderGroup.scale.setScalar(ws);
      if (ws < 0.05) this.explorer.gliderGroup.visible = false;
    }

    this.explorer.cloak.rotation.x = 0.18 + Math.min(0.85, horizSpeed * 0.045) + Math.sin(this.elapsed * 6.5) * 0.08;
    const shadowY = this.inWater ? newGroundY + 0.08 : Math.max(WATER_LEVEL + 0.06, newGroundY + 0.04);
    this.explorer.contactShadow.position.y = shadowY - this.playerPos.y;
    const shadowOpacity = THREE.MathUtils.clamp(0.55 - Math.abs(this.playerPos.y - shadowY) * 0.04, 0.1, 0.55);
    (this.explorer.contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowOpacity;

    if (horizSpeed > 2.2) {
      this.travelAccum += horizSpeed * effDt * 0.45;
      if (this.travelAccum >= 5) {
        const gain = Math.floor(this.travelAccum);
        this.travelAccum -= gain;
        this.callbacks.onTravelSpeedGain(gain);
      }
    }

    this.audio.updateAmbience(this.isGliding, this.inWater, wfDist, this.isCamUnderwater);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.12) {
      this.hudEmitAccum = 0;
      let mode: TraversalMode = 'On Foot';
      if (this.isGliding) mode = 'Gliding';
      else if (this.isDiving) mode = 'Diving';
      else if (this.inWater) mode = 'Swimming';
      else if (!this.isGrounded) mode = 'Airborne';
      else if (sprinting) mode = 'Sprinting';

      const phaseNorm =
        this.timeCyclePreset === 'day'
          ? 0.25
          : this.timeCyclePreset === 'golden'
            ? 0.48
            : this.timeCyclePreset === 'night'
              ? 0.78
              : this.cycleTime / DAY_CYCLE_DURATION;
      const phaseLabel =
        phaseNorm < 0.4
          ? 'Day'
          : phaseNorm < 0.55
            ? 'Golden'
            : phaseNorm < 0.9
              ? 'Night'
              : 'Dawn';
      const nextCycleLabel = phaseLabel === 'Night' ? 'Dawn' : 'Night';
      const cycleSecondsLeft =
        phaseLabel === 'Night'
          ? Math.max(0, Math.round((0.9 - phaseNorm) * DAY_CYCLE_DURATION))
          : Math.max(0, Math.round(((0.55 - phaseNorm + 1) % 1) * DAY_CYCLE_DURATION));

      let nearbyWildlife: string | null = null;
      let bestDist = 14;
      for (const w of this.wildlife) {
        const d = w.group.position.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          nearbyWildlife = w.name;
        }
      }
      for (const m of this.underwaterWorld.mantaRays) {
        const d = m.group.position.distanceTo(this.playerPos);
        if (d < bestDist + 4) {
          bestDist = d;
          nearbyWildlife = m.name;
        }
      }
      if (!nearbyWildlife && this.inWater) {
        for (const f of this.underwaterWorld.fishSchools) {
          if (f.group.position.distanceTo(this.playerPos) < 9) {
            nearbyWildlife = f.name;
            break;
          }
        }
      }

      const biomeName = this.isDiving
        ? this.currentWaterDepth > 6.5
          ? 'Deep Ocean Trench'
          : 'Coral Reef & Seagrass'
        : wfDist < 26
          ? 'Grand Canopy Falls'
          : getBiomeAt(this.playerPos.x, this.playerPos.z);

      this.callbacks.onHudUpdate({
        biome: biomeName,
        mode,
        altitude: Math.max(0, this.playerPos.y - WATER_LEVEL),
        waterDepth: this.currentWaterDepth,
        isUnderwater: this.isCamUnderwater,
        isDiving: this.isDiving,
        moveSpeed: horizSpeed,
        phaseLabel,
        nextCycleLabel,
        cycleSecondsLeft,
        playerX: this.playerPos.x,
        playerZ: this.playerPos.z,
        playerYaw: this.playerYaw,
        isGrounded: this.isGrounded,
        inWater: this.inWater,
        waterfallDistance: Math.round(wfDist),
        nearbyWildlife,
      });
    }
  }

  private updateWorldProps(dt: number): void {
    for (const b of this.birds) {
      const a = this.elapsed * b.speed + b.phase;
      const nx = b.center.x + Math.cos(a) * b.radius;
      const nz = b.center.z + Math.sin(a) * b.radius;
      b.group.position.set(nx, b.altitude + Math.sin(a * 2.1) * 1.6, nz);
      b.group.rotation.y = -a;
      const flap = Math.sin(this.elapsed * 5.8 + b.phase) * 0.38;
      b.leftWing.rotation.z = -flap;
      b.rightWing.rotation.z = flap;
    }

    const magnetRadius = 3.5 + this.saveState.upgrades.magnet * 2.4;
    for (const s of this.shards) {
      if (s.collected) {
        s.respawnTimer -= dt;
        if (s.respawnTimer <= 0) {
          s.collected = false;
          s.mesh.visible = true;
          s.mesh.position.set(s.x, s.baseY, s.z);
        }
        continue;
      }

      s.mesh.rotation.y = this.elapsed * 2.0 + s.phase;
      s.mesh.position.y = s.baseY + Math.sin(this.elapsed * 2.8 + s.phase) * 0.35;

      const d = s.mesh.position.distanceTo(this.playerPos);
      if (d < magnetRadius && d > 1.35) {
        s.mesh.position.lerp(this.playerPos, Math.min(1, dt * 8));
      }
      if (d < 2.0) {
        s.collected = true;
        s.respawnTimer = 28;
        s.mesh.visible = false;
        this.audio.playShardPickup();
        const cashBonus = Math.round(55 * (1 + this.saveState.upgrades.magnet * 0.2));
        this.callbacks.onShardCollected(cashBonus, 35);
      }
    }
  }

  private updateCamera(dt: number): void {
    const isMoving = Math.hypot(this.playerVel.x, this.playerVel.z) > 1.2;
    if (this.autoRotate && !this.pointerDragging && !isMoving) {
      this.camYaw += dt * (this.saveState.slowMode ? 0.08 : 0.14);
    }

    let targetDist = this.camDist;
    let targetPitch = this.camPitch;
    let targetFov = 46;

    if (this.cameraPreset === 'scenic') {
      targetDist = 23.0;
      targetPitch = 0.25;
      targetFov = 48;
    } else if (this.cameraPreset === 'overhead') {
      targetDist = 36.0;
      targetPitch = 0.85;
      targetFov = 44;
    } else if (this.isGliding) {
      targetDist = this.camDist + 4.0;
      targetFov = 54;
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (horizSpeed > 14 && this.cameraPreset === 'chase') {
      targetFov = 54;
    }

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
    this.camera.updateProjectionMatrix();

    _v1.set(
      this.playerPos.x + Math.sin(this.camYaw) * Math.cos(targetPitch) * targetDist,
      this.playerPos.y + (this.isDiving ? 1.5 : 2.4) + Math.sin(targetPitch) * targetDist,
      this.playerPos.z + Math.cos(this.camYaw) * Math.cos(targetPitch) * targetDist,
    );

    // Allow camera to dive cleanly underwater while staying above the seabed!
    const camGround = groundHeightAt(_v1.x, _v1.z);
    const camFloor = this.isDiving || this.inWater
      ? camGround + 0.9
      : Math.max(WATER_LEVEL + 1.4, camGround + 1.5);
    if (_v1.y < camFloor) _v1.y = camFloor;

    _v2.set(this.playerPos.x, this.playerPos.y + (this.isDiving ? 1.0 : 2.0), this.playerPos.z);

    this.activeCamPos.lerp(_v1, Math.min(1, dt * 8.0));
    this.activeCamLook.lerp(_v2, Math.min(1, dt * 10.5));
    this.camera.position.copy(this.activeCamPos);
    this.camera.lookAt(this.activeCamLook);

    const camColDepth = Math.max(0, WATER_LEVEL - groundHeightAt(this.camera.position.x, this.camera.position.z));
    const camWaveY = WATER_LEVEL + sampleWaveHeight(this.camera.position.x, this.camera.position.z, this.elapsed, camColDepth);
    this.isCamUnderwater = this.camera.position.y < camWaveY - 0.08;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    this.audio.dispose();
    this.textures.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
