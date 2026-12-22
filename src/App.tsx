import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Download,
  Droplets,
  Eye,
  Footprints,
  MessageSquare,
  Monitor,
  Moon,
  RotateCw,
  ShoppingBag,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { GameModals, type ActiveModal } from './components/GameModals';
import { GuideChatDrawer, type GuideContextPayload } from './components/GuideChatDrawer';
import { MiniMap } from './components/MiniMap';
import {
  SHOP_UPGRADES,
  createInitialSaveState,
  formatCompact,
  getUpgradeCost,
} from './game/catalog';
import { EmeraldWorldEngine } from './game/engine';
import type {
  AvatarPreset,
  CameraPreset,
  GameSaveState,
  LiveHudSnapshot,
  TimeCyclePreset,
} from './game/types';

const SAVE_STORAGE_KEY = 'emerald_resonance_wilds_v2';

function loadSavedState(): GameSaveState {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as Partial<GameSaveState>;
    const fallback = createInitialSaveState();
    return {
      ...fallback,
      ...parsed,
      upgrades: {
        boots: parsed.upgrades?.boots ?? 0,
        glider: parsed.upgrades?.glider ?? 0,
        magnet: parsed.upgrades?.magnet ?? 0,
      },
    };
  } catch {
    return createInitialSaveState();
  }
}

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

const DEFAULT_HUD: LiveHudSnapshot = {
  biome: 'Emerald Sanctuary',
  mode: 'On Foot',
  altitude: 4.8,
  waterDepth: 0,
  isUnderwater: false,
  isDiving: false,
  moveSpeed: 0,
  phaseLabel: 'Day',
  nextCycleLabel: 'Night',
  cycleSecondsLeft: 185,
  playerX: 6,
  playerZ: 6,
  playerYaw: Math.PI * 0.78,
  isGrounded: true,
  inWater: false,
  waterfallDistance: 50,
  nearbyWildlife: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EmeraldWorldEngine | null>(null);
  const saveRef = useRef<GameSaveState>(loadSavedState());

  const [save, setSave] = useState<GameSaveState>(saveRef.current);
  const [hud, setHud] = useState<LiveHudSnapshot>(DEFAULT_HUD);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [guideOpen, setGuideOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('scenic');
  const [timePreset, setTimePreset] = useState<TimeCyclePreset>('auto');
  const [aspectMode, setAspectMode] = useState<'16:4' | '16:9' | 'full'>('16:4');
  const [autoRotate, setAutoRotate] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Auto-dismiss branded Luminous Games splash screen quickly into live 3D gameplay
  useEffect(() => {
    const t = window.setTimeout(() => setShowSplash(false), 1500);
    return () => window.clearTimeout(t);
  }, []);

  // Bridge for Android WebView hardware back button: closes open overlays before exit prompt
  useEffect(() => {
    const win = window as unknown as { __handleAndroidBack?: () => boolean };
    win.__handleAndroidBack = () => {
      if (showSplash) {
        setShowSplash(false);
        return true;
      }
      if (guideOpen) {
        setGuideOpen(false);
        return true;
      }
      if (activeModal !== 'none') {
        setActiveModal('none');
        return true;
      }
      return false;
    };
    return () => {
      delete win.__handleAndroidBack;
    };
  }, [activeModal, guideOpen, showSplash]);

  const updateSave = useCallback((updater: (prev: GameSaveState) => GameSaveState) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      engineRef.current?.syncSaveState(next);
      try {
        localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new EmeraldWorldEngine(el, saveRef.current, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onShardCollected: (cashBonus, speedBonus) => {
        updateSave((prev) => ({
          ...prev,
          cash: prev.cash + cashBonus,
          speedPoints: prev.speedPoints + speedBonus,
          shardsCollected: prev.shardsCollected + 1,
        }));
        showToast(`+${cashBonus} Cash · +${speedBonus} Speed`);
      },
      onTravelSpeedGain: (speedDelta) => {
        updateSave((prev) => ({
          ...prev,
          speedPoints: prev.speedPoints + speedDelta,
        }));
      },
      onWebglLost: () => setWebglLost(true),
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast, updateSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Escape') {
        setActiveModal('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleBuyUpgrade = useCallback(
    (id: 'boots' | 'glider' | 'magnet') => {
      const meta = SHOP_UPGRADES.find((u) => u.id === id);
      if (!meta) return;
      updateSave((prev) => {
        const lvl = prev.upgrades[id];
        if (lvl >= meta.maxLevel) return prev;
        const cost = getUpgradeCost(meta, lvl);
        if (prev.cash < cost) {
          showToast('Not enough cash');
          return prev;
        }
        engineRef.current?.playUpgradeSound();
        showToast(`${meta.name} upgraded to Lv ${lvl + 1}`);
        return {
          ...prev,
          cash: prev.cash - cost,
          upgrades: { ...prev.upgrades, [id]: lvl + 1 },
        };
      });
    },
    [showToast, updateSave],
  );

  const handleSelectAvatar = useCallback(
    (id: AvatarPreset['id']) => {
      updateSave((prev) => ({ ...prev, avatarPresetId: id }));
      showToast('Explorer style updated');
    },
    [showToast, updateSave],
  );

  const handleToggleSlowMode = () => {
    updateSave((prev) => ({ ...prev, slowMode: !prev.slowMode }));
  };

  const handleCycleCamera = () => {
    const order: CameraPreset[] = ['scenic', 'chase', 'overhead'];
    const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
    setCameraPreset(next);
    engineRef.current?.setCameraPreset(next);
    showToast(`Camera: ${next}`);
  };

  const handleCycleTime = () => {
    const order: TimeCyclePreset[] = ['auto', 'day', 'golden', 'night'];
    const next = order[(order.indexOf(timePreset) + 1) % order.length];
    setTimePreset(next);
    engineRef.current?.setTimeCyclePreset(next);
    showToast(`Lighting: ${next}`);
  };

  const handleCycleAspect = () => {
    const order: Array<'16:4' | '16:9' | 'full'> = ['16:4', '16:9', 'full'];
    const next = order[(order.indexOf(aspectMode) + 1) % order.length];
    setAspectMode(next);
    showToast(`Aspect ratio: ${next === 'full' ? 'Fullscreen' : next}`);
  };

  const handleToggleAutoRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    engineRef.current?.setAutoRotate(next);
    showToast(next ? 'Auto-rotate on' : 'Auto-rotate paused');
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const handleGoWaterfall = () => {
    engineRef.current?.teleportToBiome('waterfall');
    showToast('Grand Canopy Falls');
  };

  const handleToggleDive = () => {
    engineRef.current?.toggleDiveMode();
    if (!hud.inWater) {
      engineRef.current?.teleportToBiome('lagoon');
      showToast('Turquoise Lagoon · Hold C to dive');
    }
  };

  const guideContext: GuideContextPayload = useMemo(
    () => ({
      biome: hud.biome,
      timeOfDay: `${hud.phaseLabel} (${hud.nextCycleLabel} in ${formatCountdown(hud.cycleSecondsLeft)})`,
      cash: `$${formatCompact(save.cash)}`,
      speed: formatCompact(save.speedPoints),
      shardsCollected: save.shardsCollected,
      altitude: hud.altitude,
      waterDepth: hud.waterDepth,
      isUnderwater: hud.isUnderwater,
      mode: hud.mode,
      nearbyWildlife: hud.nearbyWildlife,
    }),
    [hud, save],
  );

  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#050b11] flex items-center justify-center">
      {/* Dedicated WebGL Mount Container — cleanly framed at 16:4, 16:9, or Fullscreen */}
      <div
        ref={mountRef}
        className={
          aspectMode === 'full'
            ? 'absolute inset-0 w-full h-full'
            : 'relative w-full max-h-full overflow-hidden shadow-2xl border-y border-cyan-300/20'
        }
        style={
          aspectMode === '16:4'
            ? { aspectRatio: '16 / 4' }
            : aspectMode === '16:9'
              ? { aspectRatio: '16 / 9' }
              : undefined
        }
      />

      {/* Subtle Underwater Optical Tint Vignette (zero backdrop-filter!) */}
      {hud.isUnderwater && (
        <div
          className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-300"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(12,135,160,0.08) 0%, rgba(4,48,82,0.42) 100%)',
          }}
        />
      )}

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08131a]/92 p-6 text-center">
          <div className="max-w-sm rounded-2xl bg-[#101e2b] border border-white/15 p-6">
            <h2 className="font-display text-xl font-bold text-white">Graphics Context Paused</h2>
            <p className="mt-2 text-sm text-slate-300">
              Your browser reset the 3D view. Reload the page to return to Emerald Resonance.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-5 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              Reload World
            </button>
          </div>
        </div>
      )}

      {/* Branded Launch Splash Overlay (auto-dismisses quickly, tap anywhere to skip) */}
      {showSplash && (
        <div
          onClick={() => setShowSplash(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06131c] cursor-pointer overflow-hidden"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') setShowSplash(false);
          }}
        >
          <img
            src="/src/assets/images/luminous_games_splash_1797948044954.jpg"
            alt="Luminous Games jungle waterfall backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="relative z-10 flex flex-col items-center text-center px-6">
            <img
              src="/src/assets/images/luminous_games_icon_1797948043619.jpg"
              alt="Luminous Games emblem"
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-3xl shadow-2xl border border-emerald-300/30 object-cover"
            />
            <h2 className="mt-4 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Luminous Games
            </h2>
            <p className="mt-1.5 text-sm font-medium text-emerald-200">
              Emerald Resonance
            </p>
            <p className="mt-6 text-xs text-slate-300 tracking-wide">
              Created by Luminous Boy 95
            </p>
          </div>
        </div>
      )}

      {/* TOP-LEFT MINIMAL IDENTITY + CURRENCIES + WILDLIFE SIGHTING */}
      <div className="fixed top-3.5 left-3.5 z-20 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-col gap-0.5 px-3.5 py-2 rounded-xl bg-[#071520]/86 border border-white/15 shadow-lg pointer-events-auto">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap">
              Emerald Resonance
            </h1>
            <span className="h-4 w-px bg-white/15" aria-hidden="true" />
            <span className="text-xs text-emerald-300 font-medium whitespace-nowrap">
              {hud.biome}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 tracking-wide">
            Luminous Games · Created by Luminous Boy 95
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#071520]/86 border border-emerald-400/25 shadow">
            <Coins className="w-4 h-4 text-emerald-300" />
            <span className="font-mono tabular-nums text-sm font-semibold text-emerald-200">
              ${formatCompact(save.cash)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#071520]/86 border border-sky-400/25 shadow">
            <Footprints className="w-4 h-4 text-sky-300" />
            <span className="font-mono tabular-nums text-sm font-semibold text-sky-200">
              {formatCompact(save.speedPoints)}
            </span>
          </div>

          {hud.inWater && (
            <div className="px-3 py-1.5 rounded-lg bg-[#071520]/86 border border-cyan-400/35 text-xs font-mono tabular-nums text-cyan-200 shadow">
              Depth {hud.waterDepth.toFixed(1)}m
            </div>
          )}

          {hud.nearbyWildlife && (
            <div className="px-3 py-1.5 rounded-lg bg-[#071520]/86 border border-amber-400/35 text-xs font-medium text-amber-200 shadow">
              Nearby: {hud.nearbyWildlife}
            </div>
          )}
        </div>
      </div>

      {/* TOP-RIGHT MINIMAP + DAY/NIGHT COUNTDOWN */}
      <div className="fixed top-3.5 right-3.5 z-20 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#071520]/86 border border-white/15 shadow text-xs">
          {hud.phaseLabel === 'Night' ? (
            <Moon className="w-3.5 h-3.5 text-indigo-300" />
          ) : hud.phaseLabel === 'Golden' ? (
            <Sunrise className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-yellow-300" />
          )}
          <span className="font-medium text-slate-100">{hud.phaseLabel}</span>
          <span className="text-slate-400">·</span>
          <span className="font-mono tabular-nums text-slate-300">
            {hud.nextCycleLabel} in {formatCountdown(hud.cycleSecondsLeft)}
          </span>
        </div>

        <MiniMap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          onFastTravel={(biome) => {
            engineRef.current?.teleportToBiome(biome);
            showToast(`Traveled to ${biome}`);
          }}
        />
      </div>

      {/* TRANSIENT TOAST */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-lg bg-[#071520]/90 border border-emerald-400/40 text-xs font-medium text-emerald-200 shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* MOBILE / TOUCH VIRTUAL JOYSTICK + JUMP/GLIDE */}
      <div className="fixed bottom-28 left-4 z-20 flex md:hidden items-center gap-3">
        <div
          className="relative w-20 h-20 rounded-full bg-[#071520]/65 border border-white/20 touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const r = e.currentTarget.getBoundingClientRect();
            joyOriginRef.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }}
          onPointerMove={(e) => {
            if (!joyOriginRef.current) return;
            const dx = e.clientX - joyOriginRef.current.x;
            const dy = e.clientY - joyOriginRef.current.y;
            const maxR = 26;
            const dist = Math.hypot(dx, dy);
            const cl = dist > maxR ? maxR / dist : 1;
            const kx = dx * cl;
            const ky = dy * cl;
            setJoyKnob({ x: kx, y: ky });
            engineRef.current?.setTouchMove(kx / maxR, -ky / maxR);
          }}
          onPointerUp={() => {
            joyOriginRef.current = null;
            setJoyKnob({ x: 0, y: 0 });
            engineRef.current?.setTouchMove(0, 0);
          }}
        >
          <div
            className="absolute top-1/2 left-1/2 w-8 h-8 -ml-4 -mt-4 rounded-full bg-emerald-400/80 border border-white/40"
            style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
          />
        </div>
      </div>
      <div className="fixed bottom-28 right-4 z-20 flex md:hidden items-center gap-2">
        <button
          onPointerDown={() => engineRef.current?.setTouchDive(true)}
          onPointerUp={() => engineRef.current?.setTouchDive(false)}
          onPointerLeave={() => engineRef.current?.setTouchDive(false)}
          className="w-14 h-14 rounded-full bg-cyan-500/85 border border-white/30 text-slate-950 font-bold text-xs shadow-lg touch-none"
        >
          Dive
        </button>
        <button
          onPointerDown={() => engineRef.current?.setTouchJump(true)}
          onPointerUp={() => engineRef.current?.setTouchJump(false)}
          onPointerLeave={() => engineRef.current?.setTouchJump(false)}
          className="w-16 h-16 rounded-full bg-emerald-500/85 border border-white/30 text-slate-950 font-bold text-xs shadow-lg touch-none"
        >
          {hud.inWater ? 'Rise' : 'Jump'}
        </button>
      </div>

      {/* UNIFIED COLLAPSIBLE BOTTOM CONTROL DOCK */}
      <div
        className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 max-w-[95vw]"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 34px))'
            : 'translate(-50%, 0)',
        }}
      >
        <button
          onClick={() => setDockCollapsed((p) => !p)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#071520]/88 border border-b-0 border-white/15 text-[11px] font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls · WASD Move · C Dive · Space Rise/Glide · Drag Look</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[#071520]/90 border border-white/15 shadow-2xl overflow-x-auto max-w-[95vw]">
          <button
            onClick={handleToggleDive}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              hud.isDiving
                ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                : 'bg-cyan-600/25 hover:bg-cyan-600/40 border-cyan-400/35 text-cyan-100'
            }`}
            title="Dive underwater or swim to the coral reef"
          >
            <Waves className="w-4 h-4" />
            <span>{hud.isDiving ? 'Surface' : 'Dive'}</span>
          </button>

          <button
            onClick={handleGoWaterfall}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/35 text-sky-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Droplets className="w-4 h-4" />
            <span>Waterfall</span>
          </button>

          <button
            onClick={() => setActiveModal('shop')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 border border-amber-400/35 text-amber-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Outpost</span>
          </button>

          <span className="h-5 w-px bg-white/15 mx-0.5 shrink-0" aria-hidden="true" />

          <button
            onClick={handleCycleAspect}
            className={`flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 font-mono tabular-nums ${
              aspectMode === '16:4'
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
            }`}
            title="Cycle viewport aspect ratio"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{aspectMode === 'full' ? 'Full' : aspectMode}</span>
          </button>

          <button
            onClick={handleToggleAutoRotate}
            className={`flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              autoRotate
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
            title="Toggle panoramic auto-rotation"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Rotate</span>
          </button>

          <button
            onClick={handleToggleSlowMode}
            className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              save.slowMode
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            Slow Mode
          </button>

          <button
            onClick={handleCycleCamera}
            className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 capitalize"
            title="Cycle camera view"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{cameraPreset}</span>
          </button>

          <button
            onClick={handleCycleTime}
            className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 capitalize"
            title="Cycle day/night lighting"
          >
            <Sun className="w-3.5 h-3.5" />
            <span>{timePreset}</span>
          </button>

          <button
            onClick={handleToggleMute}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition-colors shrink-0"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <span className="h-5 w-px bg-white/15 mx-0.5 shrink-0" aria-hidden="true" />

          <button
            onClick={() => setActiveModal('downloads')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              activeModal === 'downloads'
                ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                : 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-100'
            }`}
            title="Download offline game, Android Studio project, icon & splash"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>

          <button
            onClick={() => setGuideOpen((o) => !o)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              guideOpen
                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                : 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/50 text-emerald-100'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Guide</span>
          </button>
        </div>
      </div>

      {/* OUTPOST SHOP & EXPLORER STYLE MODAL */}
      <GameModals
        activeModal={activeModal}
        save={save}
        onClose={() => setActiveModal('none')}
        onBuyUpgrade={handleBuyUpgrade}
        onSelectAvatar={handleSelectAvatar}
      />

      {/* GEMINI ISLAND GUIDE CHATBOT DRAWER */}
      <GuideChatDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        context={guideContext}
      />
    </div>
  );
}
