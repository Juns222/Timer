import type {
  ColorTag,
  SoundCueMapping,
  SoundPresetId,
  TimerSettings,
  WorkoutRoutine,
} from '../types/workout';

export interface SoundPresetInfo {
  id: SoundPresetId;
  name: string;
  nameKo: string;
  description: string;
}

export const SOUND_PRESETS: SoundPresetInfo[] = [
  {
    id: 'gym-buzzer',
    name: 'Gym Buzzer',
    nameKo: '체육관 경기 부저',
    description: '디튠 Sawtooth 3중 레이어 + 로우패스 필터의 묵직한 경기 종료 부저',
  },
  {
    id: 'boxing-bell',
    name: 'Boxing Bell',
    nameKo: '복싱 링 종소리',
    description: '비조화 금속 배음과 1.5초 이상의 긴 금속성 잔향이 울리는 링 벨',
  },
  {
    id: 'coach-whistle',
    name: 'Coach Whistle',
    nameKo: '코치 호루라기',
    description: '30Hz LFO 구슬 떨림(트릴)과 호흡 노이즈를 결합한 고주파 휘슬',
  },
  {
    id: 'pro-airhorn',
    name: 'Pro Airhorn',
    nameKo: '프로 에어혼',
    description: '피치 업 벤딩과 Sawtooth 코드 스택으로 뚫고 나오는 스타디움 에어혼',
  },
  {
    id: 'sharp-beep',
    name: 'Sharp Beep',
    nameKo: '고시인성 전자음',
    description: '2400Hz Square + Triangle 혼합의 날카로운 스포츠 전자 비프음',
  },
  {
    id: 'double-chirp',
    name: 'Double Chirp',
    nameKo: '더블 칩',
    description: '야외 소음 속에서도 즉각 인지되는 2연타 고음 스윕 휘슬',
  },
  {
    id: 'woodblock-tick',
    name: 'Woodblock Tick',
    nameKo: '우드블록 틱',
    description: '800Hz→400Hz 급속 피치 드롭의 선명한 3-2-1 카운트다운 타격음',
  },
];

export const DEFAULT_SOUND_MAP: SoundCueMapping = {
  countdown: 'woodblock-tick',
  workStart: 'boxing-bell',
  restStart: 'gym-buzzer',
  workoutComplete: 'boxing-bell',
};

export const DEFAULT_SETTINGS: TimerSettings = {
  soundEnabled: true,
  ttsEnabled: true,
  ttsLang: 'ko-KR',
  vibrationEnabled: true,
  countdownSeconds: 3,
  keepAwake: true,
  volumeBoost: 1.6,
  soundMap: DEFAULT_SOUND_MAP,
  halfwayAlert: false,
  visualFlash: true,
};

export function normalizeSettings(raw?: Partial<TimerSettings> | null): TimerSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS, soundMap: { ...DEFAULT_SOUND_MAP } };
  }
  const boost =
    typeof raw.volumeBoost === 'number' && Number.isFinite(raw.volumeBoost)
      ? Math.max(1.0, Math.min(2.5, raw.volumeBoost))
      : DEFAULT_SETTINGS.volumeBoost;

  const validPresetIds = new Set<SoundPresetId>(SOUND_PRESETS.map((p) => p.id));
  const pickPreset = (candidate: unknown, fallback: SoundPresetId): SoundPresetId =>
    typeof candidate === 'string' && validPresetIds.has(candidate as SoundPresetId)
      ? (candidate as SoundPresetId)
      : fallback;

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    volumeBoost: boost,
    soundMap: {
      countdown: pickPreset(raw.soundMap?.countdown, DEFAULT_SOUND_MAP.countdown),
      workStart: pickPreset(raw.soundMap?.workStart, DEFAULT_SOUND_MAP.workStart),
      restStart: pickPreset(raw.soundMap?.restStart, DEFAULT_SOUND_MAP.restStart),
      workoutComplete: pickPreset(raw.soundMap?.workoutComplete, DEFAULT_SOUND_MAP.workoutComplete),
    },
  };
}

export const COLOR_TAG_META: Record<
  ColorTag,
  { label: string; dot: string; text: string; ring: string; bar: string }
> = {
  emerald: {
    label: '에메랄드',
    dot: 'bg-emerald-500',
    text: 'text-emerald-400',
    ring: 'ring-emerald-500/50',
    bar: 'bg-emerald-500',
  },
  amber: {
    label: '앰버',
    dot: 'bg-amber-400',
    text: 'text-amber-400',
    ring: 'ring-amber-400/50',
    bar: 'bg-amber-400',
  },
  rose: {
    label: '크림슨',
    dot: 'bg-rose-500',
    text: 'text-rose-400',
    ring: 'ring-rose-500/50',
    bar: 'bg-rose-500',
  },
  sky: {
    label: '스카이',
    dot: 'bg-sky-400',
    text: 'text-sky-400',
    ring: 'ring-sky-400/50',
    bar: 'bg-sky-400',
  },
  violet: {
    label: '바이올렛',
    dot: 'bg-violet-400',
    text: 'text-violet-400',
    ring: 'ring-violet-400/50',
    bar: 'bg-violet-400',
  },
  orange: {
    label: '오렌지',
    dot: 'bg-orange-500',
    text: 'text-orange-400',
    ring: 'ring-orange-500/50',
    bar: 'bg-orange-500',
  },
};

export const DEFAULT_PRESETS: WorkoutRoutine[] = [
  {
    id: 'preset-tabata-classic',
    name: 'Tabata Classic',
    description: '20초 최대 강도 운동과 10초 휴식을 8라운드 반복하는 표준 타바타 프로토콜.',
    category: 'Tabata',
    colorTag: 'emerald',
    prepareSec: 10,
    workSec: 20,
    restSec: 10,
    rounds: 8,
    cycles: 1,
    cycleRestSec: 0,
    coolDownSec: 60,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'preset-hiit-40-20',
    name: 'HIIT 40/20 Burner',
    description: '40초 집중 수행과 20초 회복을 6라운드씩 3사이클 진행하는 전신 대사 컨디셔닝.',
    category: 'HIIT',
    colorTag: 'rose',
    prepareSec: 10,
    workSec: 40,
    restSec: 20,
    rounds: 6,
    cycles: 3,
    cycleRestSec: 90,
    coolDownSec: 60,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'preset-emom-10m',
    name: 'EMOM 10m Engine',
    description: '매 1분마다 50초 작업 + 10초 전환으로 10분간 일정한 페이스를 유지하는 루틴.',
    category: 'EMOM',
    colorTag: 'amber',
    prepareSec: 10,
    workSec: 50,
    restSec: 10,
    rounds: 10,
    cycles: 1,
    cycleRestSec: 0,
    coolDownSec: 60,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'preset-sprint-recovery',
    name: 'Sprint Recovery',
    description: '30초 폭발적 질주 후 60초 완전 회복을 2사이클 수행하는 무산소 파워 훈련.',
    category: 'Sprint',
    colorTag: 'sky',
    prepareSec: 15,
    workSec: 30,
    restSec: 60,
    rounds: 6,
    cycles: 2,
    cycleRestSec: 120,
    coolDownSec: 90,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];
