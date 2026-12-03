import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Flame,
  Heart,
  Lock,
  MessageSquare,
  MessageSquareOff,
  Minus,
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
  Zap,
  ZapOff,
} from 'lucide-react';
import { useHeartRateMonitor } from '../hooks/useHeartRateMonitor';
import { useIntervalTimer, type TimerCompletionSummary } from '../hooks/useIntervalTimer';
import { useWakeLock } from '../hooks/useWakeLock';
import type { PhaseType, TimerSettings, WorkoutRoutine } from '../types/workout';
import { formatClock, formatDurationHuman, PHASE_META } from '../utils/workoutTimeline';

interface TimerPlayerViewProps {
  routine: WorkoutRoutine;
  settings: TimerSettings;
  onUpdateSettings: (next: TimerSettings) => void;
  onComplete: (
    summary: TimerCompletionSummary,
    extras?: { avgHeartRate?: number; maxHeartRate?: number }
  ) => string | void;
  onUpdateLog?: (id: string, patch: { rpe?: number; notes?: string }) => void;
  onExit: () => void;
  onOpenJournal: () => void;
}

const UNLOCK_HOLD_MS = 900;

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
        .split('')
        .map((c) => c + c)
        .join('')
      : clean;
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 >= 150;
}

function getRpeLabel(rpe: number): string {
  if (rpe <= 3) return '가벼움';
  if (rpe <= 5) return '보통';
  if (rpe <= 7) return '다소 힘듦';
  if (rpe <= 9) return '매우 힘듦';
  return '최대 강도';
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
  onUpdateLog,
  onExit,
  onOpenJournal,
}) => {
  const [completionSummary, setCompletionSummary] = useState<TimerCompletionSummary | null>(null);
  const [completedLogId, setCompletedLogId] = useState<string | null>(null);
  const [completedHrStats, setCompletedHrStats] = useState<{
    avgHeartRate?: number;
    maxHeartRate?: number;
  }>({});
  const [rpe, setRpe] = useState<number | null>(null);
  const [completionNote, setCompletionNote] = useState('');
  const [logMetaSaved, setLogMetaSaved] = useState(false);

  const [showExitConfirm, setShowExitConfirm] = useState(false);

  // Screen touch-lock (hold to unlock)
  const [isTouchLocked, setIsTouchLocked] = useState(false);
  const [unlockProgress, setUnlockProgress] = useState(0);
  const unlockRafRef = useRef<number>(0);
  const unlockStartRef = useRef<number | null>(null);

  // Edge visual flash pulse
  const [flashPulse, setFlashPulse] = useState(false);
  const lastFlashSecondRef = useRef<number | null>(null);
  const lastStepIndexRef = useRef<number>(0);

  // Heart rate sampling across the workout
  const hr = useHeartRateMonitor();
  const hrStatsRef = useRef<{ sum: number; count: number; max: number }>({
    sum: 0,
    count: 0,
    max: 0,
  });

  const vibrate = useCallback(
    (pattern: number | number[]) => {
      if (!settings.vibrationEnabled) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [settings.vibrationEnabled]
  );

  const timer = useIntervalTimer({
    routine,
    settings,
    onComplete: (summary) => {
      const { sum, count, max } = hrStatsRef.current;
      const extras =
        count > 0 ? { avgHeartRate: Math.round(sum / count), maxHeartRate: max } : undefined;
      setIsTouchLocked(false);
      setCompletionSummary(summary);
      setCompletedHrStats(extras ?? {});
      setRpe(null);
      setCompletionNote('');
      setLogMetaSaved(false);
      const createdId = onComplete(summary, extras);
      setCompletedLogId(typeof createdId === 'string' ? createdId : null);
      vibrate([120, 60, 120, 60, 220]);
    },
  });

  const wakeLockActiveTarget =
    settings.keepAwake && (timer.status === 'running' || timer.status === 'paused');
  const wakeLockStatus = useWakeLock(wakeLockActiveTarget);

  // Sample BLE heart rate while timer is running
  useEffect(() => {
    if (timer.status !== 'running' || hr.bpm === null) return;
    hrStatsRef.current.sum += hr.bpm;
    hrStatsRef.current.count += 1;
    if (hr.bpm > hrStatsRef.current.max) {
      hrStatsRef.current.max = hr.bpm;
    }
  }, [hr.bpm, timer.status]);

  // Reset HR samples when routine resets to idle
  useEffect(() => {
    if (timer.status === 'idle') {
      hrStatsRef.current = { sum: 0, count: 0, max: 0 };
      lastFlashSecondRef.current = null;
      lastStepIndexRef.current = 0;
    }
  }, [timer.status, routine.id]);

  // Trigger visual flash + haptic pulse on final 3 seconds and phase transitions
  const countdownCeilSec =
    timer.status === 'running' && !timer.isManualStep && timer.stepRemainingMs > 0
      ? Math.ceil(timer.stepRemainingMs / 1000)
      : null;

  useEffect(() => {
    if (timer.status !== 'running') return;

    let shouldFlash = false;
    if (timer.stepIndex !== lastStepIndexRef.current) {
      lastStepIndexRef.current = timer.stepIndex;
      lastFlashSecondRef.current = null;
      shouldFlash = settings.visualFlash;
      vibrate([80, 40, 80]);
    } else if (
      countdownCeilSec !== null &&
      countdownCeilSec <= 3 &&
      countdownCeilSec >= 1 &&
      lastFlashSecondRef.current !== countdownCeilSec
    ) {
      lastFlashSecondRef.current = countdownCeilSec;
      shouldFlash = settings.visualFlash;
      vibrate(35);
    }

    if (!shouldFlash) return;
    setFlashPulse(true);
    const timeoutId = window.setTimeout(() => setFlashPulse(false), 260);
    return () => window.clearTimeout(timeoutId);
  }, [countdownCeilSec, settings.visualFlash, timer.status, timer.stepIndex, vibrate]);

  // Hold-to-unlock handlers
  const cancelUnlockHold = useCallback(() => {
    unlockStartRef.current = null;
    if (unlockRafRef.current) {
      window.cancelAnimationFrame(unlockRafRef.current);
      unlockRafRef.current = 0;
    }
    setUnlockProgress(0);
  }, []);

  const startUnlockHold = useCallback(() => {
    if (!isTouchLocked) return;
    unlockStartRef.current = performance.now();
    const step = () => {
      if (unlockStartRef.current === null) return;
      const elapsed = performance.now() - unlockStartRef.current;
      const pct = Math.min(100, (elapsed / UNLOCK_HOLD_MS) * 100);
      setUnlockProgress(pct);
      if (pct >= 100) {
        unlockStartRef.current = null;
        setUnlockProgress(0);
        setIsTouchLocked(false);
        vibrate([40, 30, 40]);
        return;
      }
      unlockRafRef.current = window.requestAnimationFrame(step);
    };
    unlockRafRef.current = window.requestAnimationFrame(step);
  }, [isTouchLocked, vibrate]);

  useEffect(() => {
    return () => {
      if (unlockRafRef.current) window.cancelAnimationFrame(unlockRafRef.current);
    };
  }, []);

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
      if (isTouchLocked) return;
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
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        timer.subtractTenSeconds();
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
  }, [isTouchLocked, onExit, onUpdateSettings, settings, showExitConfirm, timer]);

  const handleRequestExit = () => {
    if (timer.status === 'running' || (timer.status === 'paused' && timer.stepIndex > 0)) {
      timer.pause();
      setShowExitConfirm(true);
    } else {
      onExit();
    }
  };

  const commitCompletionMeta = useCallback(() => {
    if (!completedLogId || !onUpdateLog || logMetaSaved) return;
    const trimmed = completionNote.trim();
    if (rpe === null && trimmed === '') return;
    onUpdateLog(completedLogId, {
      ...(rpe !== null ? { rpe } : {}),
      ...(trimmed !== '' ? { notes: trimmed } : {}),
    });
    setLogMetaSaved(true);
  }, [completedLogId, completionNote, logMetaSaved, onUpdateLog, rpe]);

  // ---- Completed View ----
  if (timer.status === 'completed') {
    const summary = completionSummary;
    const hasMetaDraft = rpe !== null || completionNote.trim() !== '';

    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto bg-[#0F172A] px-4 py-8 text-slate-100 sm:px-6">
        <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-[#1E293B] p-6 text-center shadow-2xl sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 sm:h-16 sm:w-16">
            <CheckCircle2 className="h-8 w-8 sm:h-9 sm:w-9" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-wider text-emerald-400">
            WORKOUT COMPLETE
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
            {routine.name} 완료
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            운동 기록 탭에 세션 결과가 자동으로 저장되었습니다.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-3 border-y border-slate-800 py-5">
            <div>
              <div className="text-xs text-slate-400">총 시간</div>
              <div className="mt-1 font-timer timer-digits tabular-nums text-2xl font-bold text-white sm:text-3xl">
                {formatClock(summary?.totalElapsedSec ?? timer.totalPlannedSec)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">
                {timer.mode === 'weightRest' ? '완료 세트' : '완료 라운드'}
              </div>
              <div className="mt-1 font-timer timer-digits tabular-nums text-2xl font-bold text-emerald-400 sm:text-3xl">
                {summary?.completedRounds ?? timer.totalWorkRounds}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">사이클</div>
              <div className="mt-1 font-timer timer-digits tabular-nums text-2xl font-bold text-white sm:text-3xl">
                {summary?.completedCycles ?? routine.cycles}
              </div>
            </div>
          </div>

          {completedHrStats.avgHeartRate && (
            <div className="mt-4 flex items-center justify-center gap-4 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-200">
              <span className="inline-flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" aria-hidden="true" />
                평균 {completedHrStats.avgHeartRate} BPM
              </span>
              {completedHrStats.maxHeartRate && (
                <>
                  <span className="opacity-40">·</span>
                  <span>최대 {completedHrStats.maxHeartRate} BPM</span>
                </>
              )}
            </div>
          )}

          {/* RPE & Quick Note Section */}
          {completedLogId && onUpdateLog && (
            <div className="mt-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
                  운동자각도 (RPE 1–10)
                </span>
                <span className="text-xs font-semibold text-emerald-400">
                  {rpe !== null ? `RPE ${rpe} · ${getRpeLabel(rpe)}` : '선택 사항'}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-10 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                  const selected = rpe === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setRpe(selected ? null : val);
                        setLogMetaSaved(false);
                      }}
                      className={`flex h-9 items-center justify-center rounded-lg font-timer timer-digits text-sm font-bold transition-colors ${selected
                          ? val >= 8
                            ? 'bg-rose-500 text-white'
                            : val >= 5
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={completionNote}
                  onChange={(e) => {
                    setCompletionNote(e.target.value);
                    setLogMetaSaved(false);
                  }}
                  placeholder="한 줄 메모 (예: 마지막 라운드 페이스 유지)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!hasMetaDraft || logMetaSaved}
                  onClick={commitCompletionMeta}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-slate-700 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {logMetaSaved ? '저장됨' : '저장'}
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 text-xs text-slate-500">
            {formatDurationHuman(summary?.totalElapsedSec ?? timer.totalPlannedSec)} 동안 훈련을
            마쳤습니다.
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                commitCompletionMeta();
                hrStatsRef.current = { sum: 0, count: 0, max: 0 };
                setCompletionSummary(null);
                setCompletedLogId(null);
                timer.start();
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              다시 시작
            </button>
            <button
              type="button"
              onClick={() => {
                commitCompletionMeta();
                onOpenJournal();
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              기록 보기
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              commitCompletionMeta();
              onExit();
            }}
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-slate-400 transition-colors hover:text-white"
          >
            루틴 목록으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  // ---- Active Player View ----
  const currentPhase: PhaseType = timer.currentStep?.phase ?? 'prepare';
  const phaseMeta = PHASE_META[currentPhase];
  const customHex = timer.currentStep?.color;
  const useLightPalette = customHex
    ? isLightHexColor(customHex)
    : currentPhase === 'prepare' || currentPhase === 'work';

  const textClass = customHex
    ? useLightPalette
      ? 'text-[#0B1120]'
      : 'text-white'
    : phaseMeta.textClass;
  const subtextClass = customHex
    ? useLightPalette
      ? 'text-[#0B1120]/75'
      : 'text-white/80'
    : phaseMeta.subtextClass;
  const surfaceClass = customHex
    ? useLightPalette
      ? 'bg-black/10 border-black/15 text-[#0B1120]'
      : 'bg-white/15 border-white/20 text-white'
    : phaseMeta.surfaceClass;
  const progressTrackClass = customHex
    ? useLightPalette
      ? 'bg-black/15'
      : 'bg-white/20'
    : phaseMeta.progressTrackClass;
  const progressFillClass = customHex
    ? useLightPalette
      ? 'bg-[#0B1120]'
      : 'bg-white'
    : phaseMeta.progressFillClass;

  const displayClock = timer.isManualStep
    ? formatClock(timer.stepElapsedMs / 1000)
    : formatClock(timer.stepRemainingMs / 1000);
  const totalRemainingClock = formatClock(timer.totalRemainingSec);
  const isFinalCountdown =
    timer.status === 'running' &&
    !timer.isManualStep &&
    timer.stepRemainingMs > 0 &&
    timer.stepRemainingMs <= 3000;

  const primaryLabel = timer.currentStep?.label || phaseMeta.label;
  const secondaryLabel =
    timer.currentStep?.labelKo && timer.currentStep.labelKo !== primaryLabel
      ? timer.currentStep.labelKo
      : !timer.currentStep?.label
        ? phaseMeta.labelKo
        : null;

  const roundLabel =
    timer.mode === 'amrap'
      ? `AMRAP · ${timer.amrapRounds} ROUNDS`
      : timer.mode === 'weightRest' && timer.currentStep && timer.currentStep.round > 0
        ? `SET ${timer.currentStep.round}/${timer.currentStep.totalRounds}`
        : timer.currentStep && timer.currentStep.round > 0
          ? `ROUND ${timer.currentStep.round}/${timer.currentStep.totalRounds}`
          : timer.currentStep?.phase === 'prepare'
            ? 'GET READY'
            : 'FINISH';

  const cycleLabel =
    timer.mode === 'interval' && routine.cycles > 1 && timer.currentStep
      ? `CYCLE ${timer.currentStep.cycle}/${timer.currentStep.totalCycles}`
      : null;

  return (
    <div
      style={customHex ? { backgroundColor: customHex } : undefined}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-200 select-none ${customHex ? '' : phaseMeta.bgClass
        } ${textClass}`}
    >
      {/* Visual Edge Flash Overlay (Final 3s + Transitions) */}
      {settings.visualFlash && (isFinalCountdown || flashPulse) && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-30 transition-opacity duration-150 ${flashPulse
              ? useLightPalette
                ? 'border-[12px] border-[#0B1120] opacity-90'
                : 'border-[12px] border-white opacity-95'
              : useLightPalette
                ? 'border-[6px] border-[#0B1120]/45 opacity-60'
                : 'border-[6px] border-white/50 opacity-60'
            }`}
        />
      )}

      {/* Top Overall Progress Hairline */}
      <div className={`h-1.5 w-full shrink-0 ${progressTrackClass}`}>
        <div
          className={`h-full transition-[width] duration-150 ease-linear ${progressFillClass}`}
          style={{ width: `${(timer.overallProgress * 100).toFixed(2)}%` }}
        />
      </div>

      {/* Top Bar */}
      <header className="pt-safe flex shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={handleRequestExit}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${surfaceClass}`}
            aria-label="타이머 닫기"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-tight sm:text-base">
              {routine.name}
            </div>
            <div
              className={`flex items-center gap-1.5 text-xs font-medium tabular-nums ${subtextClass}`}
            >
              <span>
                {timer.hasManualSteps ? '수동 세트 포함' : `전체 남음 ${totalRemainingClock}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {timer.stepIndex + 1}/{timer.steps.length} 구간
              </span>
            </div>
          </div>
        </div>

        {/* Right Quick Hardware/Audio/BLE Toggles */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Optional BLE Heart Rate Monitor Badge (auto-hidden when unsupported) */}
          {hr.supported && (
            <button
              type="button"
              onClick={hr.status === 'connected' ? hr.disconnect : hr.connect}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-opacity hover:opacity-85 active:scale-95 whitespace-nowrap sm:px-3 ${surfaceClass}`}
              title={
                hr.status === 'connected'
                  ? `${hr.deviceName ?? '심박계'} 연결됨 (클릭하여 해제)`
                  : '블루투스 심박계 연결'
              }
              aria-label="블루투스 심박계 연결 토글"
            >
              <Heart
                className={`h-4 w-4 ${hr.status === 'connected'
                    ? 'animate-pulse fill-rose-500 text-rose-500'
                    : hr.status === 'connecting'
                      ? 'animate-pulse opacity-80'
                      : 'opacity-75'
                  }`}
                aria-hidden="true"
              />
              <span className="font-timer timer-digits tabular-nums text-sm">
                {hr.status === 'connected'
                  ? hr.bpm !== null
                    ? `${hr.bpm}`
                    : '--'
                  : hr.status === 'connecting'
                    ? '...'
                    : 'HR'}
              </span>
            </button>
          )}

          {/* Screen Touch Lock Button */}
          <button
            type="button"
            onClick={() => {
              setIsTouchLocked(true);
              vibrate(30);
            }}
            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${surfaceClass}`}
            title="오터치 방지 화면 잠금"
            aria-label="오터치 방지 화면 잠금"
          >
            <Lock className="h-4 w-4" />
          </button>

          {/* Wake Lock Toggle */}
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, keepAwake: !settings.keepAwake })}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-opacity hover:opacity-80 active:scale-95 whitespace-nowrap sm:px-3 ${surfaceClass}`}
            title="화면 꺼짐 방지(Screen Wake Lock) 토글"
            aria-label="화면 꺼짐 방지 토글"
          >
            {wakeLockStatus === 'active' ? (
              <Zap className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ZapOff className="h-4 w-4 opacity-65" aria-hidden="true" />
            )}
            <span className="hidden md:inline">
              {wakeLockStatus === 'active'
                ? '화면 유지'
                : wakeLockStatus === 'unsupported'
                  ? '미지원'
                  : '유지 꺼짐'}
            </span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
            }
            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${surfaceClass}`}
            aria-label={settings.soundEnabled ? '비프음 끄기' : '비프음 켜기'}
            title={settings.soundEnabled ? '비프음 켜짐' : '비프음 꺼짐'}
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <VolumeX className="h-5 w-5 opacity-60" />
            )}
          </button>

          {/* TTS Toggle */}
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, ttsEnabled: !settings.ttsEnabled })}
            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 active:scale-95 ${surfaceClass}`}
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
          {/* Explicit Phase / Segment Label + Icon */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <PhaseIcon phase={currentPhase} className="h-7 w-7 sm:h-9 sm:w-9" />
            <span className="font-timer text-3xl font-bold tracking-wider sm:text-5xl landscape:text-4xl lg:text-5xl">
              {primaryLabel}
            </span>
            {secondaryLabel && (
              <span className={`text-lg font-semibold sm:text-2xl ${subtextClass}`}>
                {secondaryLabel}
              </span>
            )}
          </div>

          {timer.isManualStep && (
            <div
              className={`mt-2 rounded-full border px-3 py-0.5 text-xs font-bold tracking-wider ${surfaceClass}`}
            >
              COUNT UP · 세트 완료 후 버튼을 누르세요
            </div>
          )}

          {/* Colossal Tabular Countdown */}
          <div
            aria-live="off"
            className={`font-timer timer-digits tabular-nums font-bold leading-[0.88] tracking-tight transition-transform duration-150 ${isFinalCountdown ? 'scale-[1.03]' : 'scale-100'
              } text-[clamp(6.2rem,26vw,13.5rem)] landscape:text-[clamp(6.5rem,35vh,20rem)] lg:text-[clamp(9rem,28vh,22rem)]`}
          >
            {displayClock}
          </div>

          {/* Current Interval Progress Bar */}
          {!timer.isManualStep && (
            <div className="mt-3 w-full max-w-xl">
              <div className={`h-2.5 w-full overflow-hidden rounded-full ${progressTrackClass}`}>
                <div
                  className={`h-full transition-[width] duration-100 ease-linear ${progressFillClass}`}
                  style={{ width: `${(timer.stepProgress * 100).toFixed(2)}%` }}
                />
              </div>
            </div>
          )}

          {/* Round & Cycle Counters */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 font-timer timer-digits text-2xl font-bold tracking-wide sm:text-3xl landscape:mt-3">
            <span>{roundLabel}</span>
            {cycleLabel && (
              <>
                <span className="opacity-40" aria-hidden="true">
                  /
                </span>
                <span>{cycleLabel}</span>
              </>
            )}
            {timer.status === 'paused' && (
              <>
                <span className="opacity-40" aria-hidden="true">
                  ·
                </span>
                <span className="underline underline-offset-4">PAUSED</span>
              </>
            )}
          </div>
        </div>

        {/* Right / Bottom Info + Ergonomic Controls Column */}
        <div className="pb-safe flex w-full flex-col gap-3.5 landscape:col-span-5 landscape:justify-center lg:col-span-4">
          {/* Mode-Specific Quick Action: Weight Rest Set Complete */}
          {timer.isManualStep && (
            <button
              type="button"
              onClick={() => {
                vibrate([50, 30, 50]);
                if (timer.status !== 'running') timer.start();
                timer.skipNext();
              }}
              className={`flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl text-base font-extrabold shadow-lg transition-transform active:scale-[0.98] ${useLightPalette
                  ? 'bg-[#0B1120] text-white hover:bg-[#162036]'
                  : 'bg-white text-slate-950 hover:bg-slate-100'
                }`}
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              세트 완료 → {timer.nextStep ? `${timer.nextStep.label} 시작` : '운동 종료'}
            </button>
          )}

          {/* Mode-Specific Quick Action: AMRAP Round Counter */}
          {timer.mode === 'amrap' && currentPhase === 'work' && (
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${surfaceClass}`}
            >
              <button
                type="button"
                onClick={() => {
                  vibrate(20);
                  timer.incrementAmrapRound(-1);
                }}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-transform active:scale-95 ${surfaceClass}`}
                aria-label="AMRAP 라운드 감소"
              >
                <Minus className="h-5 w-5" />
              </button>
              <div className="text-center">
                <div className={`text-[11px] font-bold tracking-wider ${subtextClass}`}>
                  완료 라운드 기록
                </div>
                <div className="font-timer timer-digits text-3xl font-bold leading-tight">
                  {timer.amrapRounds}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  vibrate(35);
                  timer.incrementAmrapRound(1);
                }}
                className={`flex h-11 items-center gap-1 rounded-xl px-4 font-bold transition-transform active:scale-95 ${useLightPalette ? 'bg-[#0B1120] text-white' : 'bg-white text-slate-950'
                  }`}
                aria-label="AMRAP 라운드 1 추가"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>1R</span>
              </button>
            </div>
          )}

          {/* Up Next Preview + Quick -10s / +10s */}
          <div
            className={`flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3.5 ${surfaceClass}`}
          >
            <div className="min-w-0">
              <div className={`text-[11px] font-bold tracking-wider ${subtextClass}`}>
                UP NEXT
              </div>
              <div className="mt-0.5 truncate font-timer timer-digits text-xl font-bold sm:text-2xl">
                {timer.nextStep
                  ? timer.nextStep.manual
                    ? `${timer.nextStep.label} (수동)`
                    : `${timer.nextStep.label} ${formatClock(timer.nextStep.durationSec)}`
                  : 'WORKOUT COMPLETE'}
              </div>
              {timer.nextStep && (
                <div className={`text-xs ${subtextClass}`}>
                  {timer.nextStep.labelKo}
                  {timer.nextStep.round > 0 && timer.nextStep.phase === 'work'
                    ? ` · ${timer.mode === 'weightRest' ? '세트' : '라운드'} ${timer.nextStep.round}/${timer.nextStep.totalRounds}`
                    : ''}
                </div>
              )}
            </div>

            {!timer.isManualStep && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    vibrate(20);
                    timer.subtractTenSeconds();
                  }}
                  className={`inline-flex min-h-[46px] items-center gap-0.5 rounded-xl border px-3 py-2 font-timer timer-digits text-lg font-bold transition-transform hover:opacity-85 active:scale-95 ${surfaceClass}`}
                  aria-label="현재 구간에서 10초 빼기"
                  title="-10초 (-)"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  10s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    vibrate(20);
                    timer.addTenSeconds();
                  }}
                  className={`inline-flex min-h-[46px] items-center gap-0.5 rounded-xl border px-3 py-2 font-timer timer-digits text-lg font-bold transition-transform hover:opacity-85 active:scale-95 ${surfaceClass}`}
                  aria-label="현재 구간에 10초 추가"
                  title="+10초 (+)"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  10s
                </button>
              </div>
            )}
          </div>

          {/* Primary Transport Controls */}
          <div className="grid grid-cols-4 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={timer.skipPrev}
              className={`flex h-16 items-center justify-center rounded-2xl border transition-transform hover:opacity-85 active:scale-95 ${surfaceClass}`}
              aria-label="이전 구간"
              title="이전 구간 (←)"
            >
              <SkipBack className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={timer.togglePlayPause}
              className={`col-span-2 flex h-16 items-center justify-center gap-2 rounded-2xl font-bold shadow-lg transition-transform active:scale-[0.97] ${useLightPalette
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
              className={`flex h-16 items-center justify-center rounded-2xl border transition-transform hover:opacity-85 active:scale-95 ${surfaceClass}`}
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
              className={`inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold transition-opacity hover:opacity-100 ${subtextClass}`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              처음부터 다시
            </button>
            <span className={`hidden text-xs lg:inline ${subtextClass}`}>
              Space 재생/정지 · ←/→ 이동 · -/+ 10초
            </span>
          </div>
        </div>
      </main>

      {/* Touch-Lock Interceptor Overlay (Hold to Unlock) */}
      {isTouchLocked && (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-end bg-black/15 pb-10 backdrop-blur-[1px]"
          aria-live="polite"
        >
          <button
            type="button"
            onPointerDown={startUnlockHold}
            onPointerUp={cancelUnlockHold}
            onPointerLeave={cancelUnlockHold}
            onPointerCancel={cancelUnlockHold}
            onContextMenu={(e) => e.preventDefault()}
            className="touch-none relative overflow-hidden rounded-2xl border border-white/25 bg-[#0F172A]/90 px-6 py-4 text-sm font-bold text-white shadow-2xl select-none active:scale-[0.98]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/40 transition-[width] duration-75"
              style={{ width: `${unlockProgress}%` }}
            />
            <span className="relative flex items-center gap-2">
              <Unlock className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              화면 잠금됨 · 1초 길게 눌러 해제
            </span>
          </button>
        </div>
      )}

      {/* Exit Confirmation Modal */}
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