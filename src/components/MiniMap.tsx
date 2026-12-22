import { LANDMARKS } from '../game/catalog';

interface MiniMapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  onFastTravel: (biome: 'sanctuary' | 'lagoon' | 'ridge' | 'mistwood' | 'waterfall') => void;
}

const WORLD_SPAN = 285;

function toMap(val: number): number {
  return 60 + (val / WORLD_SPAN) * 56;
}

export function MiniMap({ playerX, playerZ, playerYaw, onFastTravel }: MiniMapProps) {
  const px = toMap(playerX);
  const pz = toMap(playerZ);
  const rotDeg = (-playerYaw * 180) / Math.PI;

  return (
    <div className="hidden sm:flex flex-col items-end gap-1">
      <div className="relative w-[108px] h-[108px] rounded-xl overflow-hidden bg-[#06324c]/92 border border-cyan-300/35 shadow-lg">
        <svg viewBox="0 0 120 120" className="w-full h-full">
          {/* Turquoise Lagoon */}
          <circle cx="60" cy="60" r="57" fill="#0c5476" />
          <circle cx="52" cy="68" r="24" fill="#14a5b5" opacity="0.48" />

          {/* Expanded islands clickable for fast travel */}
          <g onClick={() => onFastTravel('sanctuary')} className="cursor-pointer">
            <circle cx={toMap(8)} cy={toMap(8)} r="15.5" fill="#2e8b4e" />
            <circle cx={toMap(42)} cy={toMap(40)} r="9.5" fill="#277946" />
            <title>Fast travel: Emerald Sanctuary</title>
          </g>
          <g onClick={() => onFastTravel('ridge')} className="cursor-pointer">
            <circle cx={toMap(-74)} cy={toMap(-68)} r="15" fill="#1d683f" />
            <circle cx={toMap(-110)} cy={toMap(-28)} r="9.5" fill="#216e44" />
            <title>Fast travel: Ancient Canopy Ridge</title>
          </g>
          <g onClick={() => onFastTravel('mistwood')} className="cursor-pointer">
            <circle cx={toMap(108)} cy={toMap(-52)} r="13.5" fill="#277c50" />
            <circle cx={toMap(134)} cy={toMap(-8)} r="8.5" fill="#2a7f53" />
            <title>Fast travel: Mistwood Atoll</title>
          </g>
          <g onClick={() => onFastTravel('lagoon')} className="cursor-pointer">
            <circle cx={toMap(-52)} cy={toMap(48)} r="8.5" fill="#d9c487" />
            <circle cx={toMap(6)} cy={toMap(86)} r="8.5" fill="#2e8b4e" />
            <title>Fast travel: Turquoise Lagoon</title>
          </g>

          {/* Arched sky-bridge connectors */}
          <line
            x1={toMap(38)}
            y1={toMap(-12)}
            x2={toMap(74)}
            y2={toMap(-34)}
            stroke="#e7e5e4"
            strokeWidth="2"
          />
          <line
            x1={toMap(-24)}
            y1={toMap(-18)}
            x2={toMap(-52)}
            y2={toMap(-48)}
            stroke="#e7e5e4"
            strokeWidth="2"
          />
          <line
            x1={toMap(-14)}
            y1={toMap(24)}
            x2={toMap(-40)}
            y2={toMap(40)}
            stroke="#e7e5e4"
            strokeWidth="1.8"
          />

          {/* Grand Waterfall marker */}
          <g onClick={() => onFastTravel('waterfall')} className="cursor-pointer">
            <circle
              cx={toMap(LANDMARKS.waterfall.x)}
              cy={toMap(LANDMARKS.waterfall.z)}
              r="3.8"
              fill="#67e8f9"
              stroke="#0f172a"
              strokeWidth="1"
            />
            <title>Fast travel: Grand Canopy Falls</title>
          </g>

          {/* Player arrow */}
          <g transform={`translate(${px}, ${pz}) rotate(${rotDeg})`}>
            <polygon points="0,-5.5 4,4.5 0,2 -4,4.5" fill="#ffffff" stroke="#0f172a" strokeWidth="1" />
          </g>
        </svg>
      </div>
    </div>
  );
}
