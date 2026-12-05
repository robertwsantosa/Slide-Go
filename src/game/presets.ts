import type {
  CharacterOption,
  KartOption,
  ObstacleKind,
  PowerUpType,
  RacePersona,
  SegmentElevation,
  TrackConfig,
  TrackHazard,
  TrackPowerUpNode,
  TrackRamp,
  TrackSegment,
} from './types.ts';

export const CHARACTERS: CharacterOption[] = [
  { id: 'merlion', name: 'Merlion', accentHex: '#2dd4bf' },
  { id: 'taurus', name: 'Taurus', accentHex: '#ef4444' },
  { id: 'gemini', name: 'Gemini', accentHex: '#818cf8' },
  { id: 'virgo', name: 'Virgo', accentHex: '#f472b6' },
];

export const KARTS: KartOption[] = [
  { id: 'tissue_packet', name: 'Tissue Packet', accentHex: '#dc2626' },
  { id: 'paper_airplane', name: 'Paper Airplane', accentHex: '#38bdf8' },
  { id: 'rooster_bowl', name: 'Rooster Bowl', accentHex: '#f97316' },
  { id: 'sg_mat', name: 'Flying Mat', accentHex: '#ef4444' },
  { id: 'soup_spoon', name: 'Soup Spoon', accentHex: '#ec4899' },
];

export const PRESET_PERSONAS: RacePersona[] = [
  {
    id: 'preset_sg_chope',
    race_name: 'Great Singapore Chope Dash',
    intro_sentence: "Faster chiong ah! Let's gooo!",
    start_announcement: 'Starting already ah in 3, 2, 1, Go!',
    voice_style:
      'Energetic Singaporean auntie-uncle Singlish street-market announcer, lively, playful, crisp enunciation',
    voice_name: 'Puck',
    obstacle_sequence: ['barrier', 'ramp', 'narrow_lane', 'speed_bump', 'durian_bin'],
    npc_personas: [
      { name: 'Kiasu Chiongster', personality: 'Aggressive and impatient' },
      { name: 'Chope Auntie', personality: 'Competitive and tactical' },
      { name: 'Steady Uncle', personality: 'Calm but surprisingly fast' },
    ],
    event_quips: {
      jump: [
        'Huat ah! Fly over like MRT peak hour!',
        'Wah, jump so high—confirm got 50% discount ahead!',
      ],
      powerup_use: [
        'Eat my tissue packet chope attack!',
        'Faster boost! Queue behind getting long already!',
        'Shiok ah, eat that!',
      ],
      collision: [
        'Aiyo! Who park trolley in the middle of the lane?!',
        'Alamak, langgar already—faster recover, cannot lose!',
      ],
      overtake: [
        'Excuse me ah, auntie coming through—got flash sale!',
        'See ya! Slow like Sunday Orchard Road!',
      ],
      overtaken: [
        "Eh! Don't cut queue lah, I chope this lane first!",
        'Wah lau, how can let him overtake?! Chiong harder!',
      ],
      victory: [
        'Number one! Steady lah, confirm worth bragging at kopitiam!',
        'Win already! Go claim your kopi peng and bragging rights!',
      ],
    },
    isCustom: false,
  },
  {
    id: 'preset_west_coast_gfunk',
    race_name: 'West Coast G-Funk Cruise',
    intro_sentence: 'Drop the hydraulics and roll out smooth!',
    start_announcement: 'West side rolling out in 3, 2, 1, Go!',
    voice_style:
      '90s West Coast G-Funk lowrider radio DJ, laid-back groove, warm deep charismatic cadence',
    voice_name: 'Fenrir',
    obstacle_sequence: ['cone', 'ramp', 'kopi_spill', 'speed_bump', 'barrier'],
    npc_personas: [
      { name: 'Big Chrome', personality: 'Smooth cruiser with sudden turbo bursts' },
      { name: 'Crenshaw Slick', personality: 'Sharp lane weaver who hugs open lines' },
      { name: 'Hydraulics Lou', personality: 'Bouncy rhythmic racer who loves ramps' },
    ],
    event_quips: {
      jump: ['Hit them switches, sky high!', 'Hydraulics bouncing clean over the block!'],
      powerup_use: [
        'Boosting down the boulevard, watch the chrome!',
        'Dropping funk heat right in the rearview!',
        'Too smooth, too fast—catch the bassline!',
      ],
      collision: [
        'Whoa, watch the paint job on that bumper!',
        'Bumped the curb, shake it off and keep rolling!',
      ],
      overtake: [
        'Cruising right past, wave to the mirrors!',
        'That is how we glide in the fast lane!',
      ],
      overtaken: [
        'Hold up, nobody steals my lane on sunset!',
        'Alright playa, time to kick this lowrider up!',
      ],
      victory: [
        'First place at the block party—pure West Coast gold!',
        'Crown secured, roll the victory lap slow and smooth!',
      ],
    },
    isCustom: false,
  },
];

// Deterministic PRNG for clean, repeatable layouts
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OBSTACLE_KINDS: ObstacleKind[] = [
  'cone',
  'barrier',
  'kopi_spill',
  'durian_bin',
  'speed_bump',
  'bubble_mine',
];

const POWERUP_TYPES: PowerUpType[] = ['speed_boost', 'bubble_mine', 'glue_shot'];

export function buildDeterministicTrackLayout(options: {
  seed: number;
  lengthMeters: number;
  segmentElevations: SegmentElevation[];
  narrowSegmentIndices: number[];
  preferredObstacles?: ObstacleKind[];
  hazardDensity?: number;
}): {
  segments: TrackSegment[];
  hazards: TrackHazard[];
  ramps: TrackRamp[];
  powerups: TrackPowerUpNode[];
} {
  const rng = mulberry32(options.seed);
  const segCount = Math.max(8, Math.min(16, options.segmentElevations.length || 12));
  const segLen = options.lengthMeters / segCount;
  const density = Math.max(0.4, Math.min(1.2, options.hazardDensity ?? 0.8));

  const segments: TrackSegment[] = [];
  const hazards: TrackHazard[] = [];
  const ramps: TrackRamp[] = [];
  const powerups: TrackPowerUpNode[] = [];

  const obstaclePool =
    options.preferredObstacles && options.preferredObstacles.length > 0
      ? options.preferredObstacles
      : OBSTACLE_KINDS;

  for (let i = 0; i < segCount; i++) {
    const startZ = i * segLen;
    const endZ = (i + 1) * segLen;
    const elevation = options.segmentElevations[i % options.segmentElevations.length] ?? 'flat';
    const isNarrow = options.narrowSegmentIndices.includes(i) && i > 0 && i < segCount - 1;
    const narrowLanes = isNarrow ? [i % 2 === 0 ? 0 : 3] : [];

    segments.push({
      index: i,
      startZ,
      endZ,
      elevation,
      narrowLanes,
      hazardDensity: density,
    });

    // Keep opening 90m gentle so player survives first seconds smoothly
    const zoneStart = i === 0 ? 95 : startZ + 18;
    const zoneEnd = i === segCount - 1 ? endZ - 60 : endZ - 16;

    // Place 1 turbo chevron ramp per 2 segments (and in mid-track)
    if (i >= 1 && i < segCount - 1 && (i % 2 === 1 || i === 4)) {
      const rampZ = startZ + segLen * 0.48;
      const openLanes = [0, 1, 2, 3].filter((l) => !narrowLanes.includes(l));
      const rampLane = openLanes[Math.floor(rng() * openLanes.length)];
      ramps.push({
        id: `ramp_${i}`,
        lane: rampLane,
        z: Math.round(rampZ),
        length: 12,
      });
    }

    // Place 1-2 powerup pickups per segment (active in both normal race and Trial!)
    const puCount = i === 0 ? 1 : 2;
    for (let p = 0; p < puCount; p++) {
      const puZ = zoneStart + ((zoneEnd - zoneStart) * (p + 0.35)) / puCount;
      if (puZ < 65 || puZ > options.lengthMeters - 75) continue;
      const openLanes = [0, 1, 2, 3].filter((l) => !narrowLanes.includes(l));
      const puLane = openLanes[Math.floor(rng() * openLanes.length)];
      const puType = POWERUP_TYPES[(i + p) % POWERUP_TYPES.length];
      powerups.push({
        id: `pu_${i}_${p}`,
        type: puType,
        lane: puLane,
        z: Math.round(puZ),
      });
    }

    // Place obstacles with guaranteed >= 2 open lanes at every Z slice!
    const stepZ = Math.round(44 / density);
    for (let z = zoneStart + 14; z < zoneEnd; z += stepZ) {
      // Avoid overlapping ramp launch zone
      const nearRamp = ramps.some((r) => Math.abs(r.z - z) < 20);
      if (nearRamp) continue;

      const availableLanes = [0, 1, 2, 3].filter((l) => !narrowLanes.includes(l));
      // Never block more than 2 lanes (or 1 if narrow) so at least 2 lanes remain passable
      const maxObstaclesInRow = availableLanes.length >= 4 ? (rng() < 0.45 ? 2 : 1) : 1;
      const pickedLanes: number[] = [];
      for (let k = 0; k < maxObstaclesInRow; k++) {
        const candidates = availableLanes.filter((l) => !pickedLanes.includes(l));
        if (candidates.length === 0) break;
        const lane = candidates[Math.floor(rng() * candidates.length)];
        pickedLanes.push(lane);
        const kind = obstaclePool[Math.floor(rng() * obstaclePool.length)];
        hazards.push({
          id: `hz_${i}_${Math.round(z)}_${lane}`,
          kind,
          lane,
          z: Math.round(z),
        });
      }
    }
  }

  return { segments, hazards, ramps, powerups };
}

export const NEON_FUTURE_TRACK: TrackConfig = (() => {
  const lengthMeters = 1539; // 1539m at 34.2 m/s (5% slower & 5% shorter) uninterrupted = 45.0s
  const layout = buildDeterministicTrackLayout({
    seed: 20260404,
    lengthMeters,
    segmentElevations: [
      'flat',
      'up',
      'flat',
      'down',
      'flat',
      'up',
      'up',
      'down',
      'flat',
      'up',
      'down',
      'flat',
    ],
    narrowSegmentIndices: [3, 8],
    preferredObstacles: [
      'cone',
      'barrier',
      'kopi_spill',
      'durian_bin',
      'speed_bump',
      'bubble_mine',
    ],
    hazardDensity: 0.82,
  });

  return {
    id: 'track_neon_future',
    name: 'Neon Future',
    theme_summary:
      'Rain-slick obsidian boulevard lined with glowing amber-orange Gemini 4 neon signs, electric cyan-violet storefronts, and floating paper lanterns.',
    lengthMeters,
    targetSeconds: 45,
    environmentStyle: 'neon_alley',
    palette: {
      skyTop: '#060812',
      skyHorizon: '#14192d',
      fogColor: '#111629',
      roadBase: '#121622',
      roadLaneLine: '#38bdf8',
      railPrimary: '#ff7a1a',
      railSecondary: '#38bdf8',
      accentWarm: '#ff8a1f',
      accentCool: '#a855f7',
      buildingBase: '#0d111d',
      buildingWindow: '#fde68a',
      lanternColor: '#ff5c1a',
    },
    ...layout,
    isCustom: false,
  };
})();
