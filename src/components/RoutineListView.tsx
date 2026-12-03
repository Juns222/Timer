import React, { useMemo, useState } from 'react';
import { Copy, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { COLOR_TAG_META } from '../data/presets';
import type { WorkoutCategory, WorkoutRoutine } from '../types/workout';
import {
  compileRoutineSteps,
  formatClock,
  formatShortSec,
  PHASE_META,
} from '../utils/workoutTimeline';
import { PWAInstallButton } from './PWAInstallButton';

interface RoutineListViewProps {
  routines: WorkoutRoutine[];
  onStartRoutine: (routine: WorkoutRoutine) => void;
  onCreateNew: () => void;
  onEditRoutine: (routine: WorkoutRoutine) => void;
  onDuplicateRoutine: (routine: WorkoutRoutine) => void;
  onDeleteRoutine: (id: string) => void;
}

const FILTER_OPTIONS: Array<{ value: 'ALL' | WorkoutCategory; label: string }> = [
  { value: 'ALL', label: '전체' },
  { value: 'Tabata', label: 'Tabata' },
  { value: 'HIIT', label: 'HIIT' },
  { value: 'EMOM', label: 'EMOM' },
  { value: 'Sprint', label: 'Sprint' },
  { value: 'Strength', label: 'Strength' },
  { value: 'Custom', label: 'Custom' },
];

export const RoutineListView: React.FC<RoutineListViewProps> = ({
  routines,
  onStartRoutine,
  onCreateNew,
  onEditRoutine,
  onDuplicateRoutine,
  onDeleteRoutine,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | WorkoutCategory>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredRoutines = useMemo(() => {
    if (selectedCategory === 'ALL') return routines;
    return routines.filter((r) => r.category === selectedCategory);
  }, [routines, selectedCategory]);

  const availableCategories = useMemo(() => {
    const present = new Set(routines.map((r) => r.category));
    return FILTER_OPTIONS.filter((opt) => opt.value === 'ALL' || present.has(opt.value));
  }, [routines]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl text-balance">
              인터벌 루틴
            </h1>
            <PWAInstallButton variant="compact" />
          </div>
          <p className="text-sm text-slate-400">
            루틴을 선택해 즉시 훈련을 시작하거나 구간별 시간을 세밀하게 구성하세요.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="카테고리 필터"
          className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-900/90 p-1 border border-slate-800"
        >
          {availableCategories.map((opt) => {
            const active = selectedCategory === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(opt.value)}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-700 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredRoutines.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#1E293B]/60 px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-200">등록된 루틴이 없습니다</p>
          <p className="mt-1.5 text-sm text-slate-400">
            새 커스텀 인터벌 루틴을 만들어 바로 훈련을 시작해 보세요.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            새 루틴 만들기
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-2">
          {filteredRoutines.map((routine) => {
            const compiled = compileRoutineSteps(routine);
            const tag = COLOR_TAG_META[routine.colorTag] ?? COLOR_TAG_META.emerald;
            const isDeleting = confirmDeleteId === routine.id;

            return (
              <article
                key={routine.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#1E293B] p-6 transition-colors hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className={`font-medium ${tag.text}`}>{routine.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {routine.cycles > 1
                            ? `${routine.cycles}사이클 × ${routine.rounds}라운드`
                            : `${routine.rounds}라운드`}
                        </span>
                      </div>
                      <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight text-white">
                        {routine.name}
                      </h2>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-timer text-3xl font-bold leading-none text-white">
                        {formatClock(compiled.totalDurationSec)}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">총 소요시간</div>
                    </div>
                  </div>

                  {routine.description && (
                    <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-slate-400">
                      {routine.description}
                    </p>
                  )}

                  {/* Proportional visual timeline preview */}
                  <div
                    className="mt-5 flex h-2 w-full overflow-hidden rounded-full bg-slate-900/80"
                    aria-hidden="true"
                  >
                    {compiled.steps.slice(0, 64).map((step) => {
                      const widthPct =
                        compiled.totalDurationSec > 0
                          ? (step.durationSec / compiled.totalDurationSec) * 100
                          : 0;
                      return (
                        <div
                          key={step.index}
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: PHASE_META[step.phase].barColor,
                          }}
                          className="h-full border-r border-[#1E293B]/60 last:border-r-0"
                        />
                      );
                    })}
                  </div>

                  {/* Clean unboxed interval breakdown */}
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 tabular-nums">
                    <span>
                      <span className="text-amber-400 font-medium">준비</span>{' '}
                      {formatShortSec(routine.prepareSec)}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span>
                      <span className="text-emerald-400 font-medium">운동</span>{' '}
                      {formatShortSec(routine.workSec)}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span>
                      <span className="text-rose-400 font-medium">휴식</span>{' '}
                      {formatShortSec(routine.restSec)}
                    </span>
                    {routine.cycles > 1 && routine.cycleRestSec > 0 && (
                      <>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span>
                          <span className="text-sky-400 font-medium">사이클 휴식</span>{' '}
                          {formatShortSec(routine.cycleRestSec)}
                        </span>
                      </>
                    )}
                    {routine.coolDownSec > 0 && (
                      <>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span>
                          <span className="text-teal-400 font-medium">정리</span>{' '}
                          {formatShortSec(routine.coolDownSec)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Actions footer */}
                <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
                  {isDeleting ? (
                    <div className="flex w-full items-center justify-between gap-3">
                      <span className="text-xs font-medium text-rose-300">
                        이 루틴을 삭제할까요?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteRoutine(routine.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[40px] rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                        >
                          삭제
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditRoutine(routine)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                          aria-label={`${routine.name} 수정`}
                          title="수정"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateRoutine(routine)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                          aria-label={`${routine.name} 복제`}
                          title="복제"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(routine.id)}
                          disabled={routines.length <= 1}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none"
                          aria-label={`${routine.name} 삭제`}
                          title="삭제"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onStartRoutine(routine)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-all hover:bg-emerald-400 active:scale-[0.98] whitespace-nowrap shrink-0"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        시작하기
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
