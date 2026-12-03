import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Lock,
  MessageSquare,
  MessageSquareOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Timer,
  Unlock,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { useIntervalTimer, type TimerCompletionSummary } from '../hooks/useIntervalTimer';
import { useWakeLock } from '../hooks/useWakeLock';
import type { PhaseType, TimerSettings, WorkoutRoutine } from '../types/workout';
import { formatClock, formatDurationHuman, PHASE_META } from '../utils/workoutTimeline';

interface TimerPlayerViewProps {
  routine: WorkoutRoutine;
  settings: TimerSettings;
  onUpdateSettings: (next: TimerSettings) => void;
  onComplete: (summary: TimerCompletionSummary) => void;
  onExit: () => void;
  onOpenJournal: () => void;
}

const PhaseIcon: React.FC<{ phase: PhaseType; className?: string }> = ({ phase, className }) => {
  switch (phase) {
    case 'prepare':
      return <Timer className={className} aria-hidden="true" />;
    case 'work':
      return <Flame className={className} aria-hidden="true" />;
    case 'rest':
    case 'cycleRest':
    case 'coolDown':
      return <Wind className={className} aria-hidden="true" />;
  }
};

export const TimerPlayerView: React.FC<TimerPlayerViewProps> = ({
  routine,
  settings,
  onUpdateSettings,
  onComplete,
  onExit,
  onOpenJournal,
}) => {
  const [completionSummary, setCompletionSummary] = useState<TimerCompletionSummary | null>(null);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const timer = useIntervalTimer({
    routine,
    settings,
    onComplete: (summary) => {
      setCompletionSummary(summary);
      onComplete(summary);
    },
  });

  const wakeLockActiveTarget =
    settings.keepAwake && (timer.status === 'running' || timer.status === 'paused');
  const wakeLockStatus = useWakeLock(wakeLockActiveTarget);

  // Prevent accidental browser tab close/refresh while timer is running
  useEffect(() => {
    if (timer.status !== 'running') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [timer.status]);

  // Keyboard shortcuts for desktop gym setups
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showExitConfirm) {
        if (e.key === 'Escape') setShowExitConfirm(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        timer.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        timer.skipNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        timer.skipPrev();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        timer.addTenSeconds();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (timer.status === 'running' || (timer.status === 'paused' && timer.stepIndex > 0)) {
          timer.pause();
          setShowExitConfirm(true);
        } else {
          onExit();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExit, onUpdateSettings, settings, showExitConfirm, timer]);

  const handleRequestExit = () => {
    if (timer.status === 'running' || (timer.status === 'paused' && timer.stepIndex > 0)) {
      timer.pause();
      setShowExitConfirm(true);
    } else {
      onExit();
    }
  };

  if (timer.status === 'completed') {
    const summary = completionSummary;
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0F172A] px-6 py-10 text-slate-100">
        <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-[#1E293B] p-8 text-center shadow-2xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
          </div>
          <p className="mt-5 text-xs font-semibold tracking-wider text-emerald-400">
            WORKOUT COMPLETE
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-white sm:text-3xl">
            {routine.name} 완료
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            운동 기록 탭에 세션 결과가 자동으로 저장되었습니다.
          </p>

          <div className="mt-7 grid grid-cols-3 gap-3 border-y border-slate-800 py-5">
            <div>
              <div className="text-xs text-slate-400">총 시간</div>
              <div className="mt-1 font-timer text-3xl font-bold text-white">
                {formatClock(summary?.totalElapsedSec ?? timer.totalPlannedSec)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">완료 라운드</div>
              <div className="mt-1 font-timer text-3xl font-bold text-emerald-400">
                {summary?.completedRounds ?? timer.totalWorkRounds}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">사이클</div>
              <div className="mt-1 font-timer text-3xl font-bold text-white">
                {summary?.completedCycles ?? routine.cycles}
              </div>
            </div>
          </div>

          <div className="mt-3 text-xs text-slate-500">
            {formatDurationHuman(summary?.totalElapsedSec ?? timer.totalPlannedSec)} 동안 훈련을 마쳤습니다.
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                setCompletionSummary(null);
                timer.start();
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              다시 시작
            </button>
            <button
              type="button"
              onClick={onOpenJournal}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              기록 보기
            </button>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-slate-400 transition-colors hover:text-white"
          >
            루틴 목록으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  const currentPhase: PhaseType = timer.currentStep?.phase ?? 'prepare';
  const phaseMeta = PHASE_META[currentPhase];
  const displayClock = formatClock(timer.stepRemainingMs / 1000);
  const totalRemainingClock = formatClock(timer.totalRemainingSec);
  const isFinalCountdown =
    timer.status === 'running' &&
    timer.stepRemainingMs > 0 &&
    timer.stepRemainingMs <= 3000;

  const roundLabel =
    timer.currentStep && timer.currentStep.round > 0
      ? `ROUND ${timer.currentStep.round}/${timer.currentStep.totalRounds}`
      : timer.currentStep?.phase === 'prepare'
      ? 'GET READY'
      : 'FINISH';

  const cycleLabel =
    routine.cycles > 1 && timer.currentStep
      ? `CYCLE ${timer.currentStep.cycle}/${timer.currentStep.totalCycles}`
      : null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-200 select-none ${phaseMeta.bgClass} ${phaseMeta.textClass}`}
    >
      {/* Top Overall Progress Hairline */}
      <div className={`h-1.5 w-full shrink-0 ${phaseMeta.progressTrackClass}`}>
        <div
          className={`h-full transition-[width] duration-150 ease-linear ${phaseMeta.progressFillClass}`}
          style={{ width: `${(timer.overallProgress * 100).toFixed(2)}%` }}
        />
      </div>

      {/* Top Bar */}
      <header className="pt-safe flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={handleRequestExit}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${phaseMeta.surfaceClass}`}
            aria-label="타이머 닫기"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-tight sm:text-base">
              {routine.name}
            </div>
            <div className={`flex items-center gap-2 text-xs font-medium tabular-nums ${phaseMeta.subtextClass}`}>
              <span>전체 남음 {totalRemainingClock}</span>
              <span aria-hidden="true">·</span>
              <span>
                {timer.stepIndex + 1}/{timer.steps.length} 구간
              </span>
            </div>
          </div>
        </div>

        {/* Right Quick Hardware/Audio Toggles */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, keepAwake: !settings.keepAwake })
            }
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-opacity hover:opacity-80 active:scale-95 whitespace-nowrap ${phaseMeta.surfaceClass}`}
            title="화면 꺼짐 방지(Screen Wake Lock) 토글"
            aria-label="화면 꺼짐 방지 토글"
          >
            {wakeLockStatus === 'active' ? (
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Unlock className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {wakeLockStatus === 'active'
                ? '화면 유지 중'
                : wakeLockStatus === 'unsupported'
                ? '유지 미지원'
                : '화면 유지 꺼짐'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
            }
            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${phaseMeta.surfaceClass}`}
            aria-label={settings.soundEnabled ? '비프음 끄기' : '비프음 켜기'}
            title={settings.soundEnabled ? '비프음 켜짐' : '비프음 꺼짐'}
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <VolumeX className="h-5 w-5 opacity-60" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, ttsEnabled: !settings.ttsEnabled })
            }
            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${phaseMeta.surfaceClass}`}
            aria-label={settings.ttsEnabled ? '음성 안내 끄기' : '음성 안내 켜기'}
            title={settings.ttsEnabled ? '음성 안내 켜짐' : '음성 안내 꺼짐'}
          >
            {settings.ttsEnabled ? (
              <MessageSquare className="h-5 w-5" />
            ) : (
              <MessageSquareOff className="h-5 w-5 opacity-60" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content: Adaptive Portrait Stack vs Landscape Split */}
      <main className="flex flex-1 flex-col justify-between px-5 pb-6 pt-2 sm:px-8 landscape:grid landscape:grid-cols-12 landscape:items-center landscape:gap-6 landscape:py-2 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-12">
        {/* Dominant Timer Display Column */}
        <div className="flex flex-1 flex-col items-center justify-center text-center landscape:col-span-7 lg:col-span-8">
          {/* Explicit Phase Label + Icon (never hue-only) */}
          <div className="flex items-center justify-center gap-2.5">
            <PhaseIcon phase={currentPhase} className="h-7 w-7 sm:h-9 sm:w-9" />
            <span className="font-timer text-3xl font-bold tracking-wider sm:text-5xl landscape:text-4xl lg:text-5xl">
              {phaseMeta.label}
            </span>
            <span className={`text-lg font-semibold sm:text-2xl ${phaseMeta.subtextClass}`}>
              {phaseMeta.labelKo}
            </span>
          </div>

          {/* Colossal Tabular Countdown */}
          <div
            aria-live="off"
            className={`font-timer font-bold leading-[0.88] tracking-tight transition-transform duration-150 ${
              isFinalCountdown ? 'scale-[1.03]' : 'scale-100'
            } text-[clamp(6.5rem,27vw,13.5rem)] landscape:text-[clamp(6.8rem,36vh,20rem)] lg:text-[clamp(9rem,28vh,22rem)]`}
          >
            {displayClock}
          </div>

          {/* Current Interval Progress Bar */}
          <div className="mt-3 w-full max-w-xl">
            <div className={`h-2.5 w-full overflow-hidden rounded-full ${phaseMeta.progressTrackClass}`}>
              <div
                className={`h-full transition-[width] duration-100 ease-linear ${phaseMeta.progressFillClass}`}
                style={{ width: `${(timer.stepProgress * 100).toFixed(2)}%` }}
              />
            </div>
          </div>

          {/* Round & Cycle Counters (shown inline on portrait; also visible on desktop) */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 font-timer text-2xl font-bold tracking-wide sm:text-3xl landscape:mt-3">
            <span>{roundLabel}</span>
            {cycleLabel && (
              <>
                <span className="opacity-40" aria-hidden="true">/</span>
                <span>{cycleLabel}</span>
              </>
            )}
            {timer.status === 'paused' && (
              <>
                <span className="opacity-40" aria-hidden="true">·</span>
                <span className="underline underline-offset-4">PAUSED</span>
              </>
            )}
          </div>
        </div>

        {/* Right / Bottom Info + Ergonomic Controls Column */}
        <div className="pb-safe flex w-full flex-col gap-4 landscape:col-span-5 landscape:justify-center lg:col-span-4">
          {/* Up Next Preview + Quick +10s */}
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${phaseMeta.surfaceClass}`}
          >
            <div className="min-w-0">
              <div className={`text-[11px] font-bold tracking-wider ${phaseMeta.subtextClass}`}>
                UP NEXT
              </div>
              <div className="mt-0.5 truncate font-timer text-xl font-bold sm:text-2xl">
                {timer.nextStep
                  ? `${timer.nextStep.label} ${formatClock(timer.nextStep.durationSec)}`
                  : 'WORKOUT COMPLETE'}
              </div>
              {timer.nextStep && (
                <div className={`text-xs ${phaseMeta.subtextClass}`}>
                  {timer.nextStep.labelKo}
                  {timer.nextStep.round > 0 && timer.nextStep.phase === 'work'
                    ? ` · 라운드 ${timer.nextStep.round}/${timer.nextStep.totalRounds}`
                    : ''}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={timer.addTenSeconds}
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-1 rounded-xl border px-4 py-2 font-timer text-xl font-bold transition-transform hover:opacity-85 active:scale-95 ${phaseMeta.surfaceClass}`}
              aria-label="현재 구간에 10초 추가"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              10s
            </button>
          </div>

          {/* Primary Transport Controls */}
          <div className="grid grid-cols-4 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={timer.skipPrev}
              className={`flex h-16 items-center justify-center rounded-2xl border transition-transform hover:opacity-85 active:scale-95 ${phaseMeta.surfaceClass}`}
              aria-label="이전 구간"
              title="이전 구간 (←)"
            >
              <SkipBack className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={timer.togglePlayPause}
              className={`col-span-2 flex h-16 items-center justify-center gap-2 rounded-2xl font-bold shadow-lg transition-transform active:scale-[0.97] ${
                currentPhase === 'prepare' || currentPhase === 'work'
                  ? 'bg-[#0B1120] text-white hover:bg-[#162036]'
                  : 'bg-white text-slate-950 hover:bg-slate-100'
              }`}
              aria-label={timer.status === 'running' ? '일시정지' : '시작'}
              title="재생 / 일시정지 (Space)"
            >
              {timer.status === 'running' ? (
                <>
                  <Pause className="h-6 w-6 fill-current" aria-hidden="true" />
                  <span className="text-base font-bold">일시정지</span>
                </>
              ) : (
                <>
                  <Play className="h-6 w-6 fill-current" aria-hidden="true" />
                  <span className="text-base font-bold">
                    {timer.status === 'paused' ? '계속하기' : '시작'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={timer.skipNext}
              className={`flex h-16 items-center justify-center rounded-2xl border transition-transform hover:opacity-85 active:scale-95 ${phaseMeta.surfaceClass}`}
              aria-label="다음 구간"
              title="다음 구간 (→)"
            >
              <SkipForward className="h-6 w-6" />
            </button>
          </div>

          {/* Secondary Reset & Keyboard hint */}
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={timer.reset}
              className={`inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold transition-opacity hover:opacity-100 ${phaseMeta.subtextClass}`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              처음부터 다시
            </button>
            <span className={`hidden text-xs lg:inline ${phaseMeta.subtextClass}`}>
              Space 재생/정지 · ←/→ 구간 이동 · + 10초 추가
            </span>
          </div>
        </div>
      </main>

      {/* Exit Confirmation Modal (No window.confirm) */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-timer-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#1E293B] p-6 text-slate-100 shadow-2xl">
            <h2 id="exit-timer-title" className="text-lg font-bold text-white">
              진행 중인 운동을 종료할까요?
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              지금 나가면 현재 진행 중인 타이머 세션이 초기화되며 기록에 저장되지 않습니다.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  timer.start();
                }}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-500 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                계속 운동하기
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-semibold text-rose-400 hover:bg-slate-800"
              >
                종료하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
