export type PhaseType = 'prepare' | 'work' | 'rest' | 'cycleRest' | 'coolDown';

export type ColorTag = 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'orange';

export type WorkoutCategory =
  | 'Tabata'
  | 'HIIT'
  | 'EMOM'
  | 'AMRAP'
  | 'Sprint'
  | 'Strength'
  | 'Custom';

/**
 * Training mode of a routine.
 * - interval   : HIIT / Tabata. Each round is a sequence of custom segments.
 * - emom       : Every Minute On the Minute (fixed interval length × N rounds).
 * - amrap      : As Many Rounds As Possible within a single time cap.
 * - weightRest : Manual "set complete" + automatic rest countdown between sets.
 */
export type TrainingMode = 'interval' | 'emom' | 'amrap' | 'weightRest';

export type SoundPresetId =
  | 'gym-buzzer'
  | 'boxing-bell'
  | 'coach-whistle'
  | 'pro-airhorn'
  | 'sharp-beep'
  | 'double-chirp'
  | 'woodblock-tick';

export interface SoundCueMapping {
  countdown: SoundPresetId;
  workStart: SoundPresetId;
  restStart: SoundPresetId;
  workoutComplete: SoundPresetId;
}

export type SegmentKind = 'work' | 'rest';

/** A single custom block inside one round of an interval routine. */
export interface IntervalSegment {
  id: string;
  name: string;
  durationSec: number;
  kind: SegmentKind;
  /** Hex background colour used by the player while this segment runs. */
  color: string;
  /** Start cue. `'default'` follows the global sound map (work/rest). */
  sound: SoundPresetId | 'default';
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  description: string;
  category: WorkoutCategory;
  colorTag: ColorTag;
  prepareSec: number;
  /** Legacy/simple work length. Also used as the EMOM interval length. */
  workSec: number;
  /** Legacy/simple rest length. */
  restSec: number;
  rounds: number;
  cycles: number;
  cycleRestSec: number;
  coolDownSec: number;
  createdAt: string;
  updatedAt: string;

  // ---- v2 (all optional for LocalStorage backward compatibility) ----
  mode?: TrainingMode;
  /** Custom segments for interval mode. Missing → derived from workSec/restSec. */
  segments?: IntervalSegment[];
  /** AMRAP time cap in seconds. */
  amrapSec?: number;
  /** Weight mode: number of sets. */
  weightSets?: number;
  /** Weight mode: automatic rest between sets in seconds. */
  weightRestSec?: number;
}

export interface IntervalStep {
  index: number;
  phase: PhaseType;
  label: string;
  labelKo: string;
  durationSec: number;
  cycle: number;
  totalCycles: number;
  round: number;
  totalRounds: number;
  startOffsetSec: number;
  endOffsetSec: number;

  // ---- v2 ----
  /** Hex colour for the player background / timeline. */
  color?: string;
  /** Start cue override. */
  sound?: SoundPresetId;
  /** Spoken (TTS) name override for custom segments. */
  spokenName?: string;
  /** Open-ended step that counts up until the user marks it complete. */
  manual?: boolean;
  /** Marks the step whose completion finishes one "round" (for counters). */
  countsAsRound?: boolean;
  segmentIndex?: number;
  segmentCount?: number;
}

export interface WorkoutLog {
  id: string;
  routineId: string;
  routineName: string;
  category: WorkoutCategory;
  colorTag: ColorTag;
  completedAt: string;
  totalDurationSec: number;
  completedRounds: number;
  totalRounds: number;
  completedCycles: number;
  totalCycles: number;
  notes?: string;
  // ---- v2 ----
  mode?: TrainingMode;
  /** Rate of Perceived Exertion 1–10. */
  rpe?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
}

export interface TimerSettings {
  soundEnabled: boolean;
  ttsEnabled: boolean;
  ttsLang: 'ko-KR' | 'en-US';
  vibrationEnabled: boolean;
  countdownSeconds: number;
  keepAwake: boolean;
  /** Loudness boost multiplier: 1.0 (100%) to 2.5 (250%) */
  volumeBoost: number;
  soundMap: SoundCueMapping;
  halfwayAlert: boolean;
  /** Flash the screen edge during the final 3 seconds of each interval. */
  visualFlash: boolean;
}

export interface AppBackupPayload {
  version: number;
  exportedAt: string;
  routines: WorkoutRoutine[];
  logs: WorkoutLog[];
  settings?: Partial<TimerSettings>;
}
