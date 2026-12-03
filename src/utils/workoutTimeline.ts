import type {
  IntervalSegment,
  IntervalStep,
  PhaseType,
  SegmentKind,
  SoundPresetId,
  TrainingMode,
  WorkoutCategory,
  WorkoutRoutine,
} from '../types/workout';

export interface RoutineStats {
  totalDurationSec: number;
  totalWorkSec: number;
  totalRestSec: number;
  totalWorkRounds: number;
  /** Number of open-ended (manual) steps whose length is unknown upfront. */
  manualStepCount: number;
  steps: IntervalStep[];
}

export const PHASE_META: Record<
  PhaseType,
  {
    label: string;
    labelKo: string;
    bgClass: string;
    textClass: string;
    subtextClass: string;
    surfaceClass: string;
    progressTrackClass: string;
    progressFillClass: string;
    barColor: string;
  }
> = {
  prepare: {
    label: 'PREPARE',
    labelKo: '준비',
    bgClass: 'bg-[#F59E0B]',
    textClass: 'text-[#0B1120]',
    subtextClass: 'text-[#0B1120]/75',
    surfaceClass: 'bg-[#0B1120]/10 border-[#0B1120]/15',
    progressTrackClass: 'bg-[#0B1120]/15',
    progressFillClass: 'bg-[#0B1120]',
    barColor: '#F59E0B',
  },
  work: {
    label: 'WORK',
    labelKo: '운동',
    bgClass: 'bg-[#22C55E]',
    textClass: 'text-[#041D0F]',
    subtextClass: 'text-[#041D0F]/75',
    surfaceClass: 'bg-[#041D0F]/10 border-[#041D0F]/15',
    progressTrackClass: 'bg-[#041D0F]/15',
    progressFillClass: 'bg-[#041D0F]',
    barColor: '#22C55E',
  },
  rest: {
    label: 'REST',
    labelKo: '휴식',
    bgClass: 'bg-[#DC2626]',
    textClass: 'text-white',
    subtextClass: 'text-white/80',
    surfaceClass: 'bg-black/20 border-white/15',
    progressTrackClass: 'bg-white/25',
    progressFillClass: 'bg-white',
    barColor: '#DC2626',
  },
  cycleRest: {
    label: 'CYCLE REST',
    labelKo: '사이클 휴식',
    bgClass: 'bg-[#0284C7]',
    textClass: 'text-white',
    subtextClass: 'text-white/80',
    surfaceClass: 'bg-black/20 border-white/15',
    progressTrackClass: 'bg-white/25',
    progressFillClass: 'bg-white',
    barColor: '#0284C7',
  },
  coolDown: {
    label: 'COOL DOWN',
    labelKo: '정리운동',
    bgClass: 'bg-[#0F766E]',
    textClass: 'text-white',
    subtextClass: 'text-white/80',
    surfaceClass: 'bg-black/20 border-white/15',
    progressTrackClass: 'bg-white/25',
    progressFillClass: 'bg-white',
    barColor: '#0F766E',
  },
};

// ---------------------------------------------------------------------------
// Modes & segments
// ---------------------------------------------------------------------------

export const TRAINING_MODE_META: Record<
  TrainingMode,
  { label: string; short: string; description: string; defaultCategory: WorkoutCategory }
> = {
  interval: {
    label: '인터벌 (HIIT/Tabata)',
    short: '인터벌',
    description: '라운드마다 여러 커스텀 구간(운동·휴식)을 순서대로 반복합니다.',
    defaultCategory: 'HIIT',
  },
  emom: {
    label: 'EMOM',
    short: 'EMOM',
    description: '매 분(또는 지정 간격)마다 새 라운드를 시작합니다. 남은 시간이 휴식입니다.',
    defaultCategory: 'EMOM',
  },
  amrap: {
    label: 'AMRAP',
    short: 'AMRAP',
    description: '제한 시간 동안 가능한 많은 라운드를 수행하고 탭으로 라운드를 기록합니다.',
    defaultCategory: 'AMRAP',
  },
  weightRest: {
    label: '웨이트 휴식',
    short: '웨이트',
    description: '세트를 마치면 "세트 완료"를 눌러 자동 휴식 타이머를 시작합니다.',
    defaultCategory: 'Strength',
  },
};

export const SEGMENT_COLORS: Array<{ hex: string; label: string }> = [
  { hex: '#22C55E', label: '그린' },
  { hex: '#DC2626', label: '레드' },
  { hex: '#F59E0B', label: '앰버' },
  { hex: '#0284C7', label: '블루' },
  { hex: '#7C3AED', label: '바이올렛' },
  { hex: '#EA580C', label: '오렌지' },
  { hex: '#DB2777', label: '핑크' },
  { hex: '#0F766E', label: '틸' },
  { hex: '#FACC15', label: '옐로' },
  { hex: '#334155', label: '슬레이트' },
];

const HEX_RE = /^#[0-9a-f]{6}$/i;
const SOUND_IDS: SoundPresetId[] = [
  'gym-buzzer',
  'boxing-bell',
  'coach-whistle',
  'pro-airhorn',
  'sharp-beep',
  'double-chirp',
  'woodblock-tick',
];
const CATEGORIES: WorkoutCategory[] = [
  'Tabata',
  'HIIT',
  'EMOM',
  'AMRAP',
  'Sprint',
  'Strength',
  'Custom',
];
const MODES: TrainingMode[] = ['interval', 'emom', 'amrap', 'weightRest'];
const DEFAULT_SEGMENT_NAMES: Record<SegmentKind, string[]> = {
  work: ['', '운동', 'work', 'WORK', 'Work'],
  rest: ['', '휴식', 'rest', 'REST', 'Rest'],
};

let segmentSeq = 0;
export function createSegmentId(): string {
  segmentSeq += 1;
  return `seg-${Date.now().toString(36)}-${segmentSeq}`;
}

export function createSegment(kind: SegmentKind, durationSec?: number): IntervalSegment {
  return {
    id: createSegmentId(),
    name: kind === 'work' ? '운동' : '휴식',
    durationSec: durationSec ?? (kind === 'work' ? 30 : 15),
    kind,
    color: kind === 'work' ? PHASE_META.work.barColor : PHASE_META.rest.barColor,
    sound: 'default',
  };
}

export function getRoutineMode(routine: Pick<WorkoutRoutine, 'mode'>): TrainingMode {
  return routine.mode && MODES.includes(routine.mode) ? routine.mode : 'interval';
}

/** Segments for interval mode; legacy routines derive Work/Rest from workSec/restSec. */
export function getRoutineSegments(routine: WorkoutRoutine): IntervalSegment[] {
  if (Array.isArray(routine.segments) && routine.segments.length > 0) {
    return routine.segments;
  }
  const legacy: IntervalSegment[] = [
    { ...createSegment('work', Math.max(1, routine.workSec || 30)), id: 'legacy-work' },
  ];
  if (routine.restSec > 0) {
    legacy.push({ ...createSegment('rest', routine.restSec), id: 'legacy-rest' });
  }
  return legacy;
}

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
};

function normalizeSegment(raw: unknown, index: number): IntervalSegment | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<IntervalSegment>;
  const kind: SegmentKind = s.kind === 'rest' ? 'rest' : 'work';
  return {
    id: typeof s.id === 'string' && s.id ? s.id : `${createSegmentId()}-${index}`,
    name: typeof s.name === 'string' ? s.name.slice(0, 24) : kind === 'work' ? '운동' : '휴식',
    durationSec: clampInt(s.durationSec, 1, 3600, kind === 'work' ? 30 : 15),
    kind,
    color:
      typeof s.color === 'string' && HEX_RE.test(s.color)
        ? s.color
        : kind === 'work'
        ? PHASE_META.work.barColor
        : PHASE_META.rest.barColor,
    sound:
      typeof s.sound === 'string' && SOUND_IDS.includes(s.sound as SoundPresetId)
        ? (s.sound as SoundPresetId)
        : 'default',
  };
}

/**
 * Sanitises any (possibly legacy, imported, or shared) routine object into a valid routine.
 * Returns null when the object is unusable.
 */
export function normalizeRoutine(raw: unknown): WorkoutRoutine | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<WorkoutRoutine>;
  if (typeof r.name !== 'string') return null;

  const now = new Date().toISOString();
  const mode = getRoutineMode(r);
  const segments = Array.isArray(r.segments)
    ? r.segments
        .slice(0, 30)
        .map((s, i) => normalizeSegment(s, i))
        .filter((s): s is IntervalSegment => s !== null)
    : undefined;

  const routine: WorkoutRoutine = {
    id: typeof r.id === 'string' && r.id ? r.id : `routine-${Date.now()}`,
    name: r.name.trim().slice(0, 48) || '이름 없는 루틴',
    description: typeof r.description === 'string' ? r.description.slice(0, 120) : '',
    category: CATEGORIES.includes(r.category as WorkoutCategory)
      ? (r.category as WorkoutCategory)
      : 'Custom',
    colorTag: (['emerald', 'amber', 'rose', 'sky', 'violet', 'orange'] as const).includes(
      r.colorTag as never
    )
      ? (r.colorTag as WorkoutRoutine['colorTag'])
      : 'emerald',
    prepareSec: clampInt(r.prepareSec, 0, 600, 10),
    workSec: clampInt(r.workSec, 1, 3600, 30),
    restSec: clampInt(r.restSec, 0, 3600, 15),
    rounds: clampInt(r.rounds, 1, 200, 8),
    cycles: clampInt(r.cycles, 1, 50, 1),
    cycleRestSec: clampInt(r.cycleRestSec, 0, 3600, 0),
    coolDownSec: clampInt(r.coolDownSec, 0, 3600, 0),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
    mode,
  };

  if (segments && segments.length > 0) routine.segments = segments;
  if (r.amrapSec !== undefined) routine.amrapSec = clampInt(r.amrapSec, 30, 7200, 600);
  if (r.weightSets !== undefined) routine.weightSets = clampInt(r.weightSets, 1, 50, 5);
  if (r.weightRestSec !== undefined) routine.weightRestSec = clampInt(r.weightRestSec, 5, 1800, 90);
  return routine;
}

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

export function stepColor(step: Pick<IntervalStep, 'phase' | 'color'>): string {
  return step.color && HEX_RE.test(step.color) ? step.color : PHASE_META[step.phase].barColor;
}

export function isLightColor(hex: string): boolean {
  if (!HEX_RE.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  // Pick whichever text colour gives the higher contrast ratio
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  const contrastWithDark = (luminance + 0.05) / 0.0575;
  return contrastWithDark > contrastWithWhite;
}

export interface PhaseTheme {
  bg: string;
  isLight: boolean;
  textClass: string;
  subtextClass: string;
  surfaceClass: string;
  progressTrackClass: string;
  progressFillClass: string;
}

export function getPhaseTheme(step: Pick<IntervalStep, 'phase' | 'color'> | null): PhaseTheme {
  const bg = step ? stepColor(step) : PHASE_META.prepare.barColor;
  const isLight = isLightColor(bg);
  return isLight
    ? {
        bg,
        isLight,
        textClass: 'text-[#0B1120]',
        subtextClass: 'text-[#0B1120]/75',
        surfaceClass: 'bg-[#0B1120]/10 border-[#0B1120]/15',
        progressTrackClass: 'bg-[#0B1120]/15',
        progressFillClass: 'bg-[#0B1120]',
      }
    : {
        bg,
        isLight,
        textClass: 'text-white',
        subtextClass: 'text-white/80',
        surfaceClass: 'bg-black/20 border-white/15',
        progressTrackClass: 'bg-white/25',
        progressFillClass: 'bg-white',
      };
}

// ---------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------

type StepInit = Omit<IntervalStep, 'index' | 'startOffsetSec' | 'endOffsetSec'>;

/**
 * Compiles a hierarchical Workout (Cycles > Rounds > Segments) into a deterministic flat timeline.
 */
export function compileRoutineSteps(routine: WorkoutRoutine): RoutineStats {
  const steps: IntervalStep[] = [];
  const mode = getRoutineMode(routine);

  let offset = 0;
  let totalWorkSec = 0;
  let totalRestSec = 0;
  let manualStepCount = 0;

  const push = (init: StepInit) => {
    const cleanDuration = Math.max(0, Math.floor(init.durationSec));
    if (cleanDuration <= 0 && !init.manual) return;
    steps.push({
      ...init,
      durationSec: cleanDuration,
      index: steps.length,
      startOffsetSec: offset,
      endOffsetSec: offset + cleanDuration,
    });
    offset += cleanDuration;
    if (init.manual) manualStepCount += 1;
    if (init.phase === 'work') totalWorkSec += cleanDuration;
    else if (init.phase === 'rest' || init.phase === 'cycleRest') totalRestSec += cleanDuration;
  };

  const meta = (phase: PhaseType) => ({
    label: PHASE_META[phase].label,
    labelKo: PHASE_META[phase].labelKo,
  });

  const pushPrepare = (cycles: number, rounds: number) => {
    if (routine.prepareSec > 0) {
      push({
        phase: 'prepare',
        ...meta('prepare'),
        durationSec: routine.prepareSec,
        cycle: 1,
        totalCycles: cycles,
        round: 0,
        totalRounds: rounds,
      });
    }
  };
  const pushCoolDown = (cycles: number, rounds: number) => {
    if (routine.coolDownSec > 0) {
      push({
        phase: 'coolDown',
        ...meta('coolDown'),
        durationSec: routine.coolDownSec,
        cycle: cycles,
        totalCycles: cycles,
        round: rounds,
        totalRounds: rounds,
      });
    }
  };

  let totalWorkRounds = 0;

  if (mode === 'emom') {
    const rounds = Math.max(1, Math.floor(routine.rounds));
    const intervalSec = Math.max(5, Math.floor(routine.workSec || 60));
    pushPrepare(1, rounds);
    for (let r = 1; r <= rounds; r++) {
      push({
        phase: 'work',
        label: intervalSec % 60 === 0 && intervalSec === 60 ? `MINUTE ${r}` : `EMOM ${r}`,
        labelKo: '운동',
        durationSec: intervalSec,
        cycle: 1,
        totalCycles: 1,
        round: r,
        totalRounds: rounds,
        countsAsRound: true,
      });
    }
    totalWorkRounds = rounds;
    pushCoolDown(1, rounds);
  } else if (mode === 'amrap') {
    const capSec = Math.max(30, Math.floor(routine.amrapSec ?? 600));
    pushPrepare(1, 1);
    push({
      phase: 'work',
      label: 'AMRAP',
      labelKo: '최대 라운드',
      durationSec: capSec,
      cycle: 1,
      totalCycles: 1,
      round: 1,
      totalRounds: 1,
      countsAsRound: true,
    });
    totalWorkRounds = 1;
    pushCoolDown(1, 1);
  } else if (mode === 'weightRest') {
    const sets = Math.max(1, Math.floor(routine.weightSets ?? 5));
    const restSec = Math.max(0, Math.floor(routine.weightRestSec ?? 90));
    pushPrepare(1, sets);
    for (let s = 1; s <= sets; s++) {
      push({
        phase: 'work',
        label: `SET ${s}`,
        labelKo: '세트 수행',
        durationSec: 0,
        cycle: 1,
        totalCycles: 1,
        round: s,
        totalRounds: sets,
        manual: true,
        countsAsRound: true,
        spokenName: undefined,
      });
      if (s < sets && restSec > 0) {
        push({
          phase: 'rest',
          ...meta('rest'),
          durationSec: restSec,
          cycle: 1,
          totalCycles: 1,
          round: s,
          totalRounds: sets,
        });
      }
    }
    totalWorkRounds = sets;
    pushCoolDown(1, sets);
  } else {
    // interval (HIIT / Tabata) with custom segments
    const rounds = Math.max(1, Math.floor(routine.rounds));
    const cycles = Math.max(1, Math.floor(routine.cycles));
    const segments = getRoutineSegments(routine).filter((s) => s.durationSec > 0);
    const segmentCount = segments.length;

    // Trailing rest segments are skipped on the last round of a cycle (classic behaviour)
    let lastWorkIdx = -1;
    segments.forEach((s, i) => {
      if (s.kind === 'work') lastWorkIdx = i;
    });
    const trailingStart = lastWorkIdx === -1 ? segmentCount : lastWorkIdx + 1;

    const segmentToStep = (seg: IntervalSegment, segIdx: number, c: number, r: number): StepInit => {
      const phase: PhaseType = seg.kind === 'work' ? 'work' : 'rest';
      const isDefaultName = DEFAULT_SEGMENT_NAMES[seg.kind].includes(seg.name.trim());
      return {
        phase,
        label: isDefaultName ? PHASE_META[phase].label : seg.name.trim(),
        labelKo: PHASE_META[phase].labelKo,
        durationSec: seg.durationSec,
        cycle: c,
        totalCycles: cycles,
        round: r,
        totalRounds: rounds,
        color: seg.color,
        sound: seg.sound === 'default' ? undefined : seg.sound,
        spokenName: isDefaultName ? undefined : seg.name.trim(),
        countsAsRound: segIdx === (lastWorkIdx === -1 ? segmentCount - 1 : lastWorkIdx),
        segmentIndex: segIdx + 1,
        segmentCount,
      };
    };

    pushPrepare(cycles, rounds);
    for (let c = 1; c <= cycles; c++) {
      for (let r = 1; r <= rounds; r++) {
        const isLastRound = r === rounds;
        segments.forEach((seg, i) => {
          if (isLastRound && i >= trailingStart) return;
          push(segmentToStep(seg, i, c, r));
        });
      }

      const isLastCycle = c === cycles;
      if (!isLastCycle && routine.cycleRestSec > 0) {
        push({
          phase: 'cycleRest',
          ...meta('cycleRest'),
          durationSec: routine.cycleRestSec,
          cycle: c,
          totalCycles: cycles,
          round: rounds,
          totalRounds: rounds,
        });
      } else if (!isLastCycle) {
        // No dedicated cycle rest → still honour the round's trailing rest segments
        segments.forEach((seg, i) => {
          if (i >= trailingStart) push(segmentToStep(seg, i, c, rounds));
        });
      }
    }
    totalWorkRounds = rounds * cycles;
    pushCoolDown(cycles, rounds);
  }

  return {
    totalDurationSec: offset,
    totalWorkSec,
    totalRestSec,
    totalWorkRounds,
    manualStepCount,
    steps,
  };
}

/** Short human summary of a routine's structure for list cards. */
export function describeRoutineStructure(routine: WorkoutRoutine): string {
  const mode = getRoutineMode(routine);
  switch (mode) {
    case 'emom':
      return `${routine.rounds}라운드 × ${formatShortSec(routine.workSec)}`;
    case 'amrap':
      return `제한 ${formatShortSec(routine.amrapSec ?? 600)}`;
    case 'weightRest':
      return `${routine.weightSets ?? 5}세트 · 휴식 ${formatShortSec(routine.weightRestSec ?? 90)}`;
    default:
      return routine.cycles > 1
        ? `${routine.cycles}사이클 × ${routine.rounds}라운드`
        : `${routine.rounds}라운드`;
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  return formatWholeSeconds(safe);
}

/** Count-up clock (floors instead of ceiling). */
export function formatClockUp(totalSeconds: number): string {
  return formatWholeSeconds(Math.max(0, Math.floor(totalSeconds)));
}

function formatWholeSeconds(safe: number): string {
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationHuman(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}시간 ${mins}분`;
  }
  if (mins > 0 && secs > 0) {
    return `${mins}분 ${secs}초`;
  }
  if (mins > 0) {
    return `${mins}분`;
  }
  return `${secs}초`;
}

export function formatShortSec(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}
