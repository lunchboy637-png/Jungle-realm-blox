export interface ShopUpgrade {
  id: 'boots' | 'glider' | 'magnet';
  name: string;
  description: string;
  baseCost: number;
  costScale: number;
  maxLevel: number;
  effectLabel: (level: number) => string;
}

export interface AvatarPreset {
  id: 'emerald' | 'azure' | 'sakura' | 'solar';
  name: string;
  tunicColor: string;
  cloakColor: string;
  hairColor: string;
  accentColor: string;
  wingColor: string;
}

export type TraversalMode =
  | 'On Foot'
  | 'Sprinting'
  | 'Gliding'
  | 'Swimming'
  | 'Diving'
  | 'Airborne';

export type CameraPreset = 'chase' | 'scenic' | 'overhead';

export type TimeCyclePreset = 'auto' | 'day' | 'golden' | 'night';

export interface GameSaveState {
  cash: number;
  speedPoints: number;
  shardsCollected: number;
  upgrades: {
    boots: number;
    glider: number;
    magnet: number;
  };
  avatarPresetId: AvatarPreset['id'];
  slowMode: boolean;
}

export interface LiveHudSnapshot {
  biome: string;
  mode: TraversalMode;
  altitude: number;
  waterDepth: number;
  isUnderwater: boolean;
  isDiving: boolean;
  moveSpeed: number;
  phaseLabel: 'Day' | 'Golden' | 'Night' | 'Dawn';
  nextCycleLabel: string;
  cycleSecondsLeft: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  isGrounded: boolean;
  inWater: boolean;
  waterfallDistance: number;
  nearbyWildlife: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  model?: string;
}
