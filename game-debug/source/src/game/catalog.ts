import type { AvatarPreset, GameSaveState, ShopUpgrade } from './types';

export const WATER_LEVEL = 0.0;
export const WORLD_RADIUS = 260;

export const LANDMARKS = {
  sanctuary: { name: 'Emerald Sanctuary', x: 6, z: 6 },
  waterfall: { name: 'Grand Canopy Falls', x: -30, z: -30 },
  ridge: { name: 'Ancient Canopy Ridge', x: -66, z: -60 },
  lagoon: { name: 'Turquoise Lagoon', x: -42, z: 40 },
  mistwood: { name: 'Mistwood Atoll', x: 98, z: -46 },
} as const;

export const SHOP_UPGRADES: ShopUpgrade[] = [
  {
    id: 'boots',
    name: 'Swift Boots',
    description: 'Increases run, sprint, and swim velocity across jungle & lagoon.',
    baseCost: 180,
    costScale: 1.85,
    maxLevel: 8,
    effectLabel: (lvl) => `+${lvl * 14}% Speed`,
  },
  {
    id: 'glider',
    name: 'Astral Glider',
    description: 'Improves lift and forward speed when gliding from ridges and waterfall cliffs.',
    baseCost: 260,
    costScale: 1.95,
    maxLevel: 6,
    effectLabel: (lvl) => `+${lvl * 16}% Glide Lift`,
  },
  {
    id: 'magnet',
    name: 'Resonance Aura',
    description: 'Draws nearby Starlight Shards closer and multiplies shard rewards.',
    baseCost: 340,
    costScale: 2.0,
    maxLevel: 6,
    effectLabel: (lvl) => `+${lvl * 20}% Shard Value`,
  },
];

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'emerald',
    name: 'Emerald Scout',
    tunicColor: '#f8fafc',
    cloakColor: '#059669',
    hairColor: '#1e293b',
    accentColor: '#34d399',
    wingColor: '#6ee7b7',
  },
  {
    id: 'azure',
    name: 'Star Resonance',
    tunicColor: '#eef2ff',
    cloakColor: '#0284c7',
    hairColor: '#d9f99d',
    accentColor: '#38bdf8',
    wingColor: '#7dd3fc',
  },
  {
    id: 'sakura',
    name: 'Blossom Wind',
    tunicColor: '#fff1f2',
    cloakColor: '#e11d48',
    hairColor: '#fda4af',
    accentColor: '#fb7185',
    wingColor: '#fecdd3',
  },
  {
    id: 'solar',
    name: 'Golden Tide',
    tunicColor: '#fefce8',
    cloakColor: '#d97706',
    hairColor: '#fde68a',
    accentColor: '#fbbf24',
    wingColor: '#fef08a',
  },
];

export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return Math.floor(value).toLocaleString();
}

export function getUpgradeCost(upgrade: ShopUpgrade, currentLevel: number): number {
  return Math.round(upgrade.baseCost * Math.pow(upgrade.costScale, currentLevel));
}

export function createInitialSaveState(): GameSaveState {
  return {
    cash: 250,
    speedPoints: 120,
    shardsCollected: 0,
    upgrades: {
      boots: 0,
      glider: 0,
      magnet: 0,
    },
    avatarPresetId: 'azure',
    slowMode: false,
  };
}
