import { useEffect, useState } from 'react';
import {
  Download,
  FileCode2,
  FolderArchive,
  Image as ImageIcon,
  ShoppingBag,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import {
  AVATAR_PRESETS,
  SHOP_UPGRADES,
  formatCompact,
  getUpgradeCost,
} from '../game/catalog';
import type { AvatarPreset, GameSaveState } from '../game/types';

export type ActiveModal = 'none' | 'shop' | 'downloads';

interface DownloadManifestItem {
  filename: string;
  sizeBytes: number;
  available: boolean;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Preparing...';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

interface GameModalsProps {
  activeModal: ActiveModal;
  save: GameSaveState;
  onClose: () => void;
  onBuyUpgrade: (id: 'boots' | 'glider' | 'magnet') => void;
  onSelectAvatar: (id: AvatarPreset['id']) => void;
}

export function GameModals({
  activeModal,
  save,
  onClose,
  onBuyUpgrade,
  onSelectAvatar,
}: GameModalsProps) {
  const [shopTab, setShopTab] = useState<'upgrades' | 'avatar'>('upgrades');
  const [manifest, setManifest] = useState<Record<string, DownloadManifestItem>>({});

  useEffect(() => {
    if (activeModal !== 'downloads') return;
    let cancelled = false;
    fetch('/api/download/manifest')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setManifest(data);
      })
      .catch(() => {
        // Offline WebView or static preview without API server
      });
    return () => {
      cancelled = true;
    };
  }, [activeModal]);

  if (activeModal === 'none') return null;

  if (activeModal === 'downloads') {
    const items = [
      {
        id: 'game',
        title: 'Playable Offline Game (HTML)',
        desc: 'Complete single-file game with CSS, JS, icon, and splash embedded. Opens directly in Chrome offline.',
        icon: FileCode2,
        accent: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300',
        btn: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
      },
      {
        id: 'android-project',
        title: 'Android Studio Project (ZIP)',
        desc: 'Full Android 8.0+ project (MainActivity, Gradle, icons, splash, synced game assets) plus GitHub APK workflow.',
        icon: FolderArchive,
        accent: 'border-cyan-400/35 bg-cyan-500/10 text-cyan-300',
        btn: 'bg-cyan-500 hover:bg-cyan-400 text-slate-950',
      },
      {
        id: 'icon',
        title: 'App Icon (PNG)',
        desc: 'Luminous Games foreground launcher emblem (432×432 PNG).',
        icon: ImageIcon,
        accent: 'border-amber-400/30 bg-amber-500/10 text-amber-300',
        btn: 'bg-white/10 hover:bg-white/20 text-white border border-white/15',
      },
      {
        id: 'splash',
        title: 'Splash Artwork (JPG)',
        desc: 'Full Luminous Games launch backdrop artwork.',
        icon: ImageIcon,
        accent: 'border-sky-400/30 bg-sky-500/10 text-sky-300',
        btn: 'bg-white/10 hover:bg-white/20 text-white border border-white/15',
      },
    ];

    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03090e]/74"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#0d1822] border border-emerald-400/35 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#059669] to-[#0284c7]">
            <div className="flex items-center gap-2.5 text-white">
              <Download className="w-5 h-5" />
              <h2 className="font-display text-xl font-bold tracking-tight">Direct Downloads</h2>
              <span className="text-xs text-emerald-50/85 hidden sm:inline">
                Luminous Games · Luminous Boy 95
              </span>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-black/25 hover:bg-black/40 text-white transition-colors"
              aria-label="Close downloads"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto game-scroll space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {items.map((item) => {
                const Icon = item.icon;
                const meta = manifest[item.id];
                const sizeLabel = meta ? formatBytes(meta.sizeBytes) : 'Direct file';
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col rounded-xl p-4 border ${item.accent} bg-[#101e2b]`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 shrink-0" />
                        <h3 className="font-display text-sm font-bold text-white leading-snug">
                          {item.title}
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
                        {sizeLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-400 leading-relaxed flex-1">
                      {item.desc}
                    </p>
                    <a
                      href={`/api/download/${item.id}`}
                      download={meta?.filename}
                      className={`mt-3 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${item.btn}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Note: This server does not have Java/JDK, Gradle, or the Android SDK, so no pre-compiled{' '}
              <span className="font-mono text-slate-300">.apk</span> is hosted here. Extract the Android Studio Project ZIP and build it in Android Studio or via the included GitHub Actions workflow.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03090e]/74"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#0d1822] border border-amber-400/35 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#d97706] to-[#0d9488]">
          <div className="flex items-center gap-2.5 text-white">
            <ShoppingBag className="w-5 h-5" />
            <h2 className="font-display text-xl font-bold tracking-tight">Explorer Outpost</h2>
            <span className="ml-2 text-xs font-mono tabular-nums text-amber-50/90">
              ${formatCompact(save.cash)}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/25 hover:bg-black/40 text-white transition-colors"
            aria-label="Close outpost shop"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-5 pt-4">
          <button
            onClick={() => setShopTab('upgrades')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
              shopTab === 'upgrades'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Gear Upgrades</span>
          </button>
          <button
            onClick={() => setShopTab('avatar')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
              shopTab === 'avatar'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <UserRound className="w-4 h-4" />
            <span>Explorer Style</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto game-scroll">
          {shopTab === 'upgrades' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {SHOP_UPGRADES.map((up) => {
                const lvl = save.upgrades[up.id];
                const maxed = lvl >= up.maxLevel;
                const cost = getUpgradeCost(up, lvl);
                const canAfford = save.cash >= cost && !maxed;
                return (
                  <div
                    key={up.id}
                    className="flex flex-col rounded-xl p-4 bg-[#101e2b] border border-white/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-white">{up.name}</h3>
                      <span className="text-xs font-mono tabular-nums text-amber-300">
                        Lv {lvl}/{up.maxLevel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed flex-1">
                      {up.description}
                    </p>
                    <div className="mt-2 text-xs font-semibold text-emerald-300">
                      Current: {up.effectLabel(lvl)}
                    </div>
                    <button
                      onClick={() => onBuyUpgrade(up.id)}
                      disabled={!canAfford}
                      className="mt-3 py-2 px-3 rounded-lg text-sm font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors font-mono tabular-nums"
                    >
                      {maxed ? 'Max Level' : `Upgrade · $${formatCompact(cost)}`}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {AVATAR_PRESETS.map((preset) => {
                const active = save.avatarPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => onSelectAvatar(preset.id)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#122638] border-emerald-400'
                        : 'bg-[#101e2b] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-bold text-white">
                        {preset.name}
                      </span>
                      {active && (
                        <span className="text-xs font-semibold text-emerald-300">Active</span>
                      )}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      {[preset.cloakColor, preset.tunicColor, preset.accentColor, preset.wingColor].map(
                        (c, idx) => (
                          <span
                            key={idx}
                            className="w-7 h-7 rounded-md border border-white/20"
                            style={{ backgroundColor: c }}
                          />
                        ),
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
