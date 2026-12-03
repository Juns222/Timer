import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Link2,
  Minus,
  Play,
  Plus,
  Save,
  Trash2,
  Volume2,
} from 'lucide-react';
import { COLOR_TAG_META, normalizeSettings, SOUND_PRESETS } from '../data/presets';
import { useTimerAudio } from '../hooks/useTimerAudio';
import type {
  ColorTag,
  IntervalSegment,
  SegmentKind,
  SoundCueMapping,
  SoundPresetId,
  TimerSettings,
  TrainingMode,
  WorkoutCategory,
  WorkoutRoutine,
} from '../types/workout';
import {
  compileRoutineSteps,
  createSegment,
  formatClock,
  formatDurationHuman,
  getRoutineMode,
  getRoutineSegments,
  PHASE_META,
  SEGMENT_COLORS,
  stepColor,
  TRAINING_MODE_META,
} from '../utils/workoutTimeline';

interface WorkoutEditorProps {
  initialRoutine?: WorkoutRoutine | null;
  settings: TimerSettings;
  onChangeSettings: (next: TimerSettings) => void;
  onSave: (routine: WorkoutRoutine, startImmediately?: boolean) => void;
  onShare: (routine: WorkoutRoutine) => void;
  onCancel: () => void;
}

const CATEGORIES: WorkoutCategory[] = [
  'Tabata',
  'HIIT',
  'EMOM',
  'AMRAP',
  'Sprint',
  'Strength',
  'Custom',
];
const COLOR_TAGS: ColorTag[] = ['emerald', 'amber', 'rose', 'sky', 'violet', 'orange'];
const MODES: TrainingMode[] = ['interval', 'emom', 'amrap', 'weightRest'];
const MAX_SEGMENTS = 12;

interface StepperRowProps {
  label: string;
  sublabel: string;
  accentClass: string;
  value: number;
  unit: 'sec' | 'count' | 'min';
  min: number;
  max: number;
  bigStep: number;
  onChange: (next: number) => void;
}

const StepperRow: React.FC<StepperRowProps> = ({
  label,
  sublabel,
  accentClass,
  value,
  unit,
  min,
  max,
  bigStep,
  onChange,
}) => {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));

  return (
    <div className="flex flex-col gap-3 border-b border-slate-800 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className={`text-sm font-semibold ${accentClass}`}>{label}</div>
        <div className="text-xs text-slate-400">{sublabel}</div>
      </div>

      <div className="flex items-center gap-2">
        {bigStep > 1 && (
          <button
            type="button"
            onClick={() => onChange(clamp(value - bigStep))}
            className="flex h-11 min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white active:scale-95 tabular-nums"
            aria-label={`${label} -${bigStep}`}
          >
            -{bigStep}
          </button>
        )}
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800 active:scale-95"
          aria-label={`${label} 감소`}
        >
          <Minus className="h-4 w-4" />
        </button>

        <div className="flex min-w-[92px] items-baseline justify-center gap-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={value}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              onChange(Number.isNaN(parsed) ? min : clamp(parsed));
            }}
            aria-label={label}
            className="w-14 bg-transparent text-center font-timer text-2xl text-white focus:outline-none"
          />
          <span className="text-xs font-semibold text-slate-400">
            {unit === 'sec' ? '초' : unit === 'min' ? '분' : '회'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800 active:scale-95"
          aria-label={`${label} 증가`}
        >
          <Plus className="h-4 w-4" />
        </button>
        {bigStep > 1 && (
          <button
            type="button"
            onClick={() => onChange(clamp(value + bigStep))}
            className="flex h-11 min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white active:scale-95 tabular-nums"
            aria-label={`${label} +${bigStep}`}
          >
            +{bigStep}
          </button>
        )}
      </div>
    </div>
  );
};

interface SegmentCardProps {
  segment: IntervalSegment;
  index: number;
  total: number;
  onChange: (patch: Partial<IntervalSegment>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onPreview: (preset: SoundPresetId) => void;
  defaultSoundFor: (kind: SegmentKind) => SoundPresetId;
}

const SegmentCard: React.FC<SegmentCardProps> = ({
  segment,
  index,
  total,
  onChange,
  onMove,
  onRemove,
  onPreview,
  defaultSoundFor,
}) => {
  const clampDur = (v: number) => Math.max(1, Math.min(3600, Math.round(v)));
  const effectiveSound = segment.sound === 'default' ? defaultSoundFor(segment.kind) : segment.sound;

  return (
    <li
      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
      style={{ boxShadow: `inset 4px 0 0 ${segment.color}` }}
    >
      {/* Row 1: index, name, kind, ordering */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-numeric flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sm text-slate-200">
          {index + 1}
        </span>
        <input
          type="text"
          value={segment.name}
          maxLength={24}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder={segment.kind === 'work' ? '예: 버피, 스쿼트' : '예: 휴식'}
          aria-label={`구간 ${index + 1} 이름`}
          className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5" role="group" aria-label="구간 유형">
          {(['work', 'rest'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={segment.kind === k}
              onClick={() => {
                if (segment.kind === k) return;
                const wasDefaultName = ['운동', '휴식', ''].includes(segment.name.trim());
                const wasDefaultColor =
                  segment.color === PHASE_META.work.barColor || segment.color === PHASE_META.rest.barColor;
                onChange({
                  kind: k,
                  ...(wasDefaultName ? { name: k === 'work' ? '운동' : '휴식' } : {}),
                  ...(wasDefaultColor ? { color: PHASE_META[k].barColor } : {}),
                });
              }}
              className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                segment.kind === k
                  ? k === 'work'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-rose-500 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {k === 'work' ? '운동' : '휴식'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label={`구간 ${index + 1} 위로 이동`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label={`구간 ${index + 1} 아래로 이동`}
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={total <= 1}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-400 transition-colors hover:border-rose-500/50 hover:text-rose-400 disabled:pointer-events-none disabled:opacity-30"
            aria-label={`구간 ${index + 1} 삭제`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Row 2: duration, colour, sound */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange({ durationSec: clampDur(segment.durationSec - 5) })}
            className="flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 tabular-nums"
            aria-label="5초 감소"
          >
            -5
          </button>
          <button
            type="button"
            onClick={() => onChange({ durationSec: clampDur(segment.durationSec - 1) })}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            aria-label="1초 감소"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="flex min-w-[84px] items-baseline justify-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={3600}
              value={segment.durationSec}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                onChange({ durationSec: Number.isNaN(parsed) ? 1 : clampDur(parsed) });
              }}
              aria-label={`구간 ${index + 1} 시간(초)`}
              className="w-12 bg-transparent text-center font-timer text-xl text-white focus:outline-none"
            />
            <span className="text-xs text-slate-400">초</span>
          </div>
          <button
            type="button"
            onClick={() => onChange({ durationSec: clampDur(segment.durationSec + 1) })}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            aria-label="1초 증가"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChange({ durationSec: clampDur(segment.durationSec + 5) })}
            className="flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 tabular-nums"
            aria-label="5초 증가"
          >
            +5
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="구간 색상">
            {SEGMENT_COLORS.map((c) => {
              const selected = segment.color.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={c.label}
                  title={c.label}
                  onClick={() => onChange({ color: c.hex })}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    selected
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-950'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
          </div>

          <div className="flex min-w-[200px] flex-1 items-center gap-1.5 sm:flex-none">
            <select
              value={segment.sound}
              onChange={(e) => {
                const next = e.target.value as SoundPresetId | 'default';
                onChange({ sound: next });
                onPreview(next === 'default' ? defaultSoundFor(segment.kind) : next);
              }}
              aria-label={`구간 ${index + 1} 알림음`}
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs font-semibold text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="default">기본 ({segment.kind === 'work' ? '운동' : '휴식'} 시작음)</option>
              {SOUND_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameKo}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onPreview(effectiveSound)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-emerald-400 hover:bg-slate-800"
              aria-label={`구간 ${index + 1} 알림음 미리듣기`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
};

export const WorkoutEditor: React.FC<WorkoutEditorProps> = ({
  initialRoutine,
  settings: rawSettings,
  onChangeSettings,
  onSave,
  onShare,
  onCancel,
}) => {
  const isEditing = Boolean(initialRoutine);
  const settings = normalizeSettings(rawSettings);
  const { previewPreset } = useTimerAudio(settings);

  const updateSoundMap = (eventKey: keyof SoundCueMapping, presetId: SoundPresetId) => {
    onChangeSettings({
      ...settings,
      soundMap: {
        ...settings.soundMap,
        [eventKey]: presetId,
      },
    });
  };

  const [name, setName] = useState(initialRoutine?.name ?? '새 커스텀 루틴');
  const [description, setDescription] = useState(initialRoutine?.description ?? '');
  const [category, setCategory] = useState<WorkoutCategory>(initialRoutine?.category ?? 'Custom');
  const [colorTag, setColorTag] = useState<ColorTag>(initialRoutine?.colorTag ?? 'emerald');
  const [mode, setMode] = useState<TrainingMode>(
    initialRoutine ? getRoutineMode(initialRoutine) : 'interval'
  );
  const [prepareSec, setPrepareSec] = useState(initialRoutine?.prepareSec ?? 10);
  const [segments, setSegments] = useState<IntervalSegment[]>(() =>
    initialRoutine
      ? getRoutineSegments(initialRoutine).map((s) =>
          s.id.startsWith('legacy-') ? { ...s, id: createSegment(s.kind).id } : s
        )
      : [createSegment('work', 30), createSegment('rest', 15)]
  );
  const [rounds, setRounds] = useState(initialRoutine?.rounds ?? 8);
  const [cycles, setCycles] = useState(initialRoutine?.cycles ?? 2);
  const [cycleRestSec, setCycleRestSec] = useState(initialRoutine?.cycleRestSec ?? 60);
  const [coolDownSec, setCoolDownSec] = useState(initialRoutine?.coolDownSec ?? 60);
  // EMOM
  const [emomIntervalSec, setEmomIntervalSec] = useState(
    initialRoutine && getRoutineMode(initialRoutine) === 'emom' ? initialRoutine.workSec : 60
  );
  const [emomRounds, setEmomRounds] = useState(
    initialRoutine && getRoutineMode(initialRoutine) === 'emom' ? initialRoutine.rounds : 10
  );
  // AMRAP
  const [amrapMinutes, setAmrapMinutes] = useState(
    Math.max(1, Math.round((initialRoutine?.amrapSec ?? 600) / 60))
  );
  // Weight
  const [weightSets, setWeightSets] = useState(initialRoutine?.weightSets ?? 5);
  const [weightRestSec, setWeightRestSec] = useState(initialRoutine?.weightRestSec ?? 90);

  const handleModeChange = (next: TrainingMode) => {
    if (next === mode) return;
    setMode(next);
    const modeDefaults = MODES.map((m) => TRAINING_MODE_META[m].defaultCategory);
    if (category === 'Custom' || modeDefaults.includes(category)) {
      setCategory(next === 'interval' ? 'HIIT' : TRAINING_MODE_META[next].defaultCategory);
    }
    if (next === 'weightRest' && !initialRoutine) {
      setPrepareSec(0);
      setCoolDownSec(0);
    }
  };

  // Segment operations
  const updateSegment = (id: string, patch: Partial<IntervalSegment>) =>
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const moveSegment = (index: number, dir: -1 | 1) =>
    setSegments((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const removeSegment = (id: string) =>
    setSegments((prev) => (prev.length <= 1 ? prev : prev.filter((s) => s.id !== id)));
  const addSegment = (kind: SegmentKind) =>
    setSegments((prev) => (prev.length >= MAX_SEGMENTS ? prev : [...prev, createSegment(kind)]));

  const draftRoutine: WorkoutRoutine = useMemo(() => {
    const now = new Date().toISOString();
    const firstWork = segments.find((s) => s.kind === 'work');
    const firstRest = segments.find((s) => s.kind === 'rest');
    const base: WorkoutRoutine = {
      id: initialRoutine?.id ?? `routine-${Date.now()}`,
      name: name.trim() || '이름 없는 루틴',
      description: description.trim(),
      category,
      colorTag,
      mode,
      prepareSec,
      // Keep legacy fields populated so older builds still read the routine sensibly
      workSec: Math.max(1, firstWork?.durationSec ?? 30),
      restSec: firstRest?.durationSec ?? 0,
      rounds: Math.max(1, rounds),
      cycles: Math.max(1, cycles),
      cycleRestSec,
      coolDownSec,
      createdAt: initialRoutine?.createdAt ?? now,
      updatedAt: now,
    };

    switch (mode) {
      case 'emom':
        return {
          ...base,
          workSec: Math.max(5, emomIntervalSec),
          restSec: 0,
          rounds: Math.max(1, emomRounds),
          cycles: 1,
          cycleRestSec: 0,
        };
      case 'amrap':
        return {
          ...base,
          amrapSec: Math.max(1, amrapMinutes) * 60,
          workSec: Math.max(1, amrapMinutes) * 60,
          restSec: 0,
          rounds: 1,
          cycles: 1,
          cycleRestSec: 0,
        };
      case 'weightRest':
        return {
          ...base,
          weightSets: Math.max(1, weightSets),
          weightRestSec: Math.max(5, weightRestSec),
          restSec: Math.max(5, weightRestSec),
          rounds: Math.max(1, weightSets),
          cycles: 1,
          cycleRestSec: 0,
        };
      default:
        return { ...base, segments };
    }
  }, [
    amrapMinutes,
    category,
    colorTag,
    coolDownSec,
    cycleRestSec,
    cycles,
    description,
    emomIntervalSec,
    emomRounds,
    initialRoutine?.createdAt,
    initialRoutine?.id,
    mode,
    name,
    prepareSec,
    rounds,
    segments,
    weightRestSec,
    weightSets,
  ]);

  const stats = useMemo(() => compileRoutineSteps(draftRoutine), [draftRoutine]);

  const workRatioPct =
    stats.totalDurationSec > 0 ? Math.round((stats.totalWorkSec / stats.totalDurationSec) * 100) : 0;

  const handleSubmit = (startNow: boolean) => {
    onSave(draftRoutine, startNow);
  };

  const defaultSoundFor = (kind: SegmentKind): SoundPresetId =>
    kind === 'work' ? settings.soundMap.workStart : settings.soundMap.restStart;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-[#1E293B] text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="목록으로 돌아가기"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-xl text-white sm:text-2xl">
              {isEditing ? '루틴 편집' : '새 루틴 만들기'}
            </h1>
            <p className="text-xs text-slate-400">
              훈련 모드와 구간을 구성하면 총 예상 운동 시간이 실시간 계산됩니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onShare(draftRoutine)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#1E293B] px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
            title="루틴을 URL 링크로 복사합니다"
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            공유 링크
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#1E293B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            저장
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            저장 후 시작
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Form Inputs */}
        <div className="space-y-6 lg:col-span-8">
          {/* Training mode tabs */}
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
            <h2 className="text-base font-semibold text-white">훈련 모드</h2>
            <div
              role="tablist"
              aria-label="훈련 모드 선택"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-1.5 sm:grid-cols-4"
            >
              {MODES.map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleModeChange(m)}
                    className={`min-h-[48px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {TRAINING_MODE_META[m].label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">{TRAINING_MODE_META[mode].description}</p>
          </section>

          <section className="space-y-5 rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
            <h2 className="text-base font-semibold text-white">기본 정보</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="routine-name" className="block text-xs font-semibold text-slate-400">
                  루틴 이름
                </label>
                <input
                  id="routine-name"
                  type="text"
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="예: 코어 타바타 2세트"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="routine-desc" className="block text-xs font-semibold text-slate-400">
                  설명 (선택)
                </label>
                <input
                  id="routine-desc"
                  type="text"
                  maxLength={120}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="운동 목적이나 종목 구성을 간단히 기록하세요."
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-200 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-400">카테고리</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        category === cat
                          ? 'bg-slate-100 text-slate-950'
                          : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-400">컬러 태그</span>
                <div className="mt-2 flex items-center gap-2.5">
                  {COLOR_TAGS.map((tag) => {
                    const meta = COLOR_TAG_META[tag];
                    const selected = colorTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setColorTag(tag)}
                        aria-label={meta.label}
                        className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform ${
                          selected
                            ? 'scale-105 ring-2 ring-white ring-offset-2 ring-offset-[#1E293B]'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <span className={`h-6 w-6 rounded-full ${meta.dot}`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Mode-specific configuration */}
          {mode === 'interval' && (
            <>
              <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">라운드 구간 구성</h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      한 라운드 안에서 순서대로 실행됩니다. 마지막 라운드의 끝 휴식 구간은 자동 생략됩니다.
                    </p>
                  </div>
                  <span className="font-numeric text-xs text-slate-500">
                    {segments.length}/{MAX_SEGMENTS}
                  </span>
                </div>

                <ol className="space-y-3">
                  {segments.map((seg, i) => (
                    <SegmentCard
                      key={seg.id}
                      segment={seg}
                      index={i}
                      total={segments.length}
                      onChange={(patch) => updateSegment(seg.id, patch)}
                      onMove={(dir) => moveSegment(i, dir)}
                      onRemove={() => removeSegment(seg.id)}
                      onPreview={(preset) => previewPreset(preset, 'single')}
                      defaultSoundFor={defaultSoundFor}
                    />
                  ))}
                </ol>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => addSegment('work')}
                    disabled={segments.length >= MAX_SEGMENTS}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/5 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/10 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    운동 구간 추가
                  </button>
                  <button
                    type="button"
                    onClick={() => addSegment('rest')}
                    disabled={segments.length >= MAX_SEGMENTS}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-rose-500/50 bg-rose-500/5 text-sm font-semibold text-rose-300 transition-colors hover:bg-rose-500/10 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    휴식 구간 추가
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
                <h2 className="mb-2 text-base font-semibold text-white">반복 및 준비/정리</h2>
                <StepperRow
                  label="Prepare (준비)"
                  sublabel="운동 시작 전 자세를 잡는 카운트다운"
                  accentClass="text-amber-400"
                  value={prepareSec}
                  unit="sec"
                  min={0}
                  max={120}
                  bigStep={5}
                  onChange={setPrepareSec}
                />
                <StepperRow
                  label="Rounds (라운드 수)"
                  sublabel="위 구간 묶음을 1사이클 내에서 반복할 횟수"
                  accentClass="text-slate-100"
                  value={rounds}
                  unit="count"
                  min={1}
                  max={50}
                  bigStep={2}
                  onChange={setRounds}
                />
                <StepperRow
                  label="Cycles (사이클 / 세트 수)"
                  sublabel="전체 라운드 묶음을 반복할 횟수"
                  accentClass="text-slate-100"
                  value={cycles}
                  unit="count"
                  min={1}
                  max={20}
                  bigStep={1}
                  onChange={setCycles}
                />
                <StepperRow
                  label="Rest Between Cycles (사이클 간 휴식)"
                  sublabel="사이클 완료 후 다음 사이클 전 긴 휴식"
                  accentClass="text-sky-400"
                  value={cycleRestSec}
                  unit="sec"
                  min={0}
                  max={600}
                  bigStep={15}
                  onChange={setCycleRestSec}
                />
                <StepperRow
                  label="Cool Down (정리운동)"
                  sublabel="모든 사이클 종료 후 심박수 안정화"
                  accentClass="text-teal-400"
                  value={coolDownSec}
                  unit="sec"
                  min={0}
                  max={600}
                  bigStep={15}
                  onChange={setCoolDownSec}
                />
              </section>
            </>
          )}

          {mode === 'emom' && (
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
              <h2 className="mb-2 text-base font-semibold text-white">EMOM 설정</h2>
              <StepperRow
                label="Prepare (준비)"
                sublabel="첫 라운드 시작 전 카운트다운"
                accentClass="text-amber-400"
                value={prepareSec}
                unit="sec"
                min={0}
                max={120}
                bigStep={5}
                onChange={setPrepareSec}
              />
              <StepperRow
                label="Interval (라운드 간격)"
                sublabel="기본 60초. 각 간격 시작마다 신호가 울립니다 (E2MOM = 120초)"
                accentClass="text-emerald-400"
                value={emomIntervalSec}
                unit="sec"
                min={10}
                max={600}
                bigStep={15}
                onChange={setEmomIntervalSec}
              />
              <StepperRow
                label="Rounds (라운드 수)"
                sublabel="총 진행할 간격 수"
                accentClass="text-slate-100"
                value={emomRounds}
                unit="count"
                min={1}
                max={120}
                bigStep={5}
                onChange={setEmomRounds}
              />
              <StepperRow
                label="Cool Down (정리운동)"
                sublabel="모든 라운드 종료 후 정리"
                accentClass="text-teal-400"
                value={coolDownSec}
                unit="sec"
                min={0}
                max={600}
                bigStep={15}
                onChange={setCoolDownSec}
              />
            </section>
          )}

          {mode === 'amrap' && (
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
              <h2 className="mb-2 text-base font-semibold text-white">AMRAP 설정</h2>
              <StepperRow
                label="Prepare (준비)"
                sublabel="시작 전 카운트다운"
                accentClass="text-amber-400"
                value={prepareSec}
                unit="sec"
                min={0}
                max={120}
                bigStep={5}
                onChange={setPrepareSec}
              />
              <StepperRow
                label="Time Cap (제한 시간)"
                sublabel="플레이어에서 한 라운드를 마칠 때마다 '+1 라운드'를 탭해 기록합니다"
                accentClass="text-emerald-400"
                value={amrapMinutes}
                unit="min"
                min={1}
                max={120}
                bigStep={5}
                onChange={setAmrapMinutes}
              />
              <StepperRow
                label="Cool Down (정리운동)"
                sublabel="제한 시간 종료 후 정리"
                accentClass="text-teal-400"
                value={coolDownSec}
                unit="sec"
                min={0}
                max={600}
                bigStep={15}
                onChange={setCoolDownSec}
              />
            </section>
          )}

          {mode === 'weightRest' && (
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
              <h2 className="mb-2 text-base font-semibold text-white">웨이트 세트 / 휴식 설정</h2>
              <StepperRow
                label="Sets (세트 수)"
                sublabel="세트는 시간 제한 없이 진행되며 '세트 완료'를 누르면 휴식이 시작됩니다"
                accentClass="text-emerald-400"
                value={weightSets}
                unit="count"
                min={1}
                max={30}
                bigStep={1}
                onChange={setWeightSets}
              />
              <StepperRow
                label="Rest (세트 간 자동 휴식)"
                sublabel="휴식이 끝나면 다음 세트 시작 신호가 울립니다"
                accentClass="text-rose-400"
                value={weightRestSec}
                unit="sec"
                min={5}
                max={600}
                bigStep={15}
                onChange={setWeightRestSec}
              />
              <StepperRow
                label="Prepare (준비)"
                sublabel="첫 세트 전 카운트다운 (0 = 바로 시작)"
                accentClass="text-amber-400"
                value={prepareSec}
                unit="sec"
                min={0}
                max={120}
                bigStep={5}
                onChange={setPrepareSec}
              />
            </section>
          )}

          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">기본 이벤트 사운드</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  구간별 알림음을 '기본'으로 두면 아래 매핑을 따릅니다. 현재 볼륨 부스터 {Math.round(settings.volumeBoost * 100)}%.
                </p>
              </div>
              <Volume2 className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  { key: 'countdown', label: '카운트다운 (3-2-1초 전)', accent: 'text-amber-400', mode: 'countdown' },
                  { key: 'workStart', label: '운동 시작 (Work Start)', accent: 'text-emerald-400', mode: 'single' },
                  { key: 'restStart', label: '휴식 시작 (Rest Start)', accent: 'text-rose-400', mode: 'single' },
                  { key: 'workoutComplete', label: '운동 전체 완료 (3연타)', accent: 'text-sky-400', mode: 'triple' },
                ] as const
              ).map((item) => {
                const value = settings.soundMap[item.key];
                return (
                  <div key={item.key} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                    <label htmlFor={`editor-sound-${item.key}`} className={`block text-xs font-semibold ${item.accent}`}>
                      {item.label}
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        id={`editor-sound-${item.key}`}
                        value={value}
                        onChange={(e) => {
                          const next = e.target.value as SoundPresetId;
                          updateSoundMap(item.key, next);
                          previewPreset(next, item.mode);
                        }}
                        className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-semibold text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {SOUND_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name} ({preset.nameKo})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => previewPreset(value, item.mode)}
                        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-emerald-400 transition-colors hover:border-emerald-500/50 hover:bg-slate-800 active:scale-95"
                        aria-label={`${item.label} 미리듣기`}
                        title="미리듣기"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Sticky Live Preview Summary */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-5 rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
            <div>
              <span className="text-xs font-semibold text-slate-400">
                {stats.manualStepCount > 0 ? '휴식·준비 합계 (세트 수행 시간 제외)' : '총 예상 운동 시간'}
              </span>
              <div className="mt-1 font-timer text-5xl tracking-tight text-white">
                {formatClock(stats.totalDurationSec)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {formatDurationHuman(stats.totalDurationSec)} · 총 {stats.steps.length}개 구간 ·{' '}
                {TRAINING_MODE_META[mode].short}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">
                  {mode === 'weightRest' ? '총 세트' : mode === 'amrap' ? '제한 시간' : '총 라운드'}
                </span>
                <span className="font-numeric text-white">
                  {mode === 'amrap' ? `${amrapMinutes}분` : `${stats.totalWorkRounds}${mode === 'weightRest' ? '세트' : '회'}`}
                </span>
              </div>
              {mode !== 'weightRest' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">순수 운동 시간</span>
                  <span className="font-numeric text-emerald-400">
                    {formatClock(stats.totalWorkSec)} ({workRatioPct}%)
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-400">총 휴식 시간</span>
                <span className="font-numeric text-rose-400">{formatClock(stats.totalRestSec)}</span>
              </div>
            </div>

            {/* Proportional timeline strip */}
            <div className="space-y-2 border-t border-slate-800 pt-4">
              <div className="text-xs font-semibold text-slate-400">시퀀스 구성 미리보기</div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-900">
                {stats.steps.slice(0, 120).map((step) => {
                  const weight = step.manual ? Math.max(30, stats.totalDurationSec / stats.steps.length) : step.durationSec;
                  const totalWeight =
                    stats.totalDurationSec +
                    stats.manualStepCount * Math.max(30, stats.totalDurationSec / Math.max(1, stats.steps.length));
                  const widthPct = totalWeight > 0 ? (weight / totalWeight) * 100 : 0;
                  return (
                    <div
                      key={step.index}
                      style={{ width: `${widthPct}%`, backgroundColor: stepColor(step) }}
                      className={`h-full border-r border-[#1E293B]/60 last:border-r-0 ${step.manual ? 'opacity-60' : ''}`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Upcoming step sample */}
            <div className="max-h-64 space-y-1.5 overflow-y-auto border-t border-slate-800 pt-4 pr-1">
              {stats.steps.slice(0, 14).map((step) => (
                <div key={step.index} className="flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: stepColor(step) }} />
                    <span className="truncate font-semibold text-slate-200">
                      {step.label === PHASE_META[step.phase].label ? step.labelKo : step.label}
                    </span>
                    {step.round > 0 && step.phase === 'work' && mode === 'interval' && (
                      <span className="text-slate-500">
                        C{step.cycle} · R{step.round}/{step.totalRounds}
                      </span>
                    )}
                  </span>
                  <span className="font-numeric shrink-0 text-slate-400">
                    {step.manual ? '수동' : formatClock(step.durationSec)}
                  </span>
                </div>
              ))}
              {stats.steps.length > 14 && (
                <div className="pt-1 text-center text-xs text-slate-500">외 {stats.steps.length - 14}개 구간</div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
