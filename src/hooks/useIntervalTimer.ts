import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IntervalStep, TimerSettings, WorkoutRoutine } from '../types/workout';
import { compileRoutineSteps, getRoutineMode } from '../utils/workoutTimeline';
import { useTimerAudio } from './useTimerAudio';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface TimerCompletionSummary {
  totalElapsedSec: number;
  completedRounds: number;
  totalRounds: number;
  completedCycles: number;
  totalCycles: number;
}

interface UseIntervalTimerOptions {
  routine: WorkoutRoutine;
  settings: TimerSettings;
  onComplete?: (summary: TimerCompletionSummary) => void;
}

const ADJUST_MS = 10000;

export function useIntervalTimer({ routine, settings, onComplete }: UseIntervalTimerOptions) {
  const compiled = useMemo(() => compileRoutineSteps(routine), [routine]);
  const { steps } = compiled;
  const mode = getRoutineMode(routine);

  const audio = useTimerAudio(settings);
  const audioRef = useRef(audio);
  const settingsRef = useRef(settings);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    audioRef.current = audio;
  }, [audio]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const initialDurationMs = (steps[0]?.durationSec ?? 0) * 1000;

  const [status, setStatus] = useState<TimerStatus>('idle');
  const [stepIndex, setStepIndex] = useState<number>(0);
  /** Remaining ms. For manual (count-up) steps this goes negative: elapsed = -remaining. */
  const [stepRemainingMs, setStepRemainingMs] = useState<number>(initialDurationMs);
  const [stepDurationMs, setStepDurationMs] = useState<number>(initialDurationMs);
  const [addedTimeSec, setAddedTimeSec] = useState<number>(0);
  const [amrapRounds, setAmrapRounds] = useState<number>(0);

  // Authoritative delta-time refs (zero drift across frames & background throttling)
  const statusRef = useRef<TimerStatus>('idle');
  const stepIndexRef = useRef<number>(0);
  const stepDurationMsRef = useRef<number>(initialDurationMs);
  const stepAnchorPerfRef = useRef<number>(0);
  const stepAnchorRemainingRef = useRef<number>(initialDurationMs);
  const lastCountdownSecRef = useRef<number | null>(null);
  const halfwayFiredRef = useRef<boolean>(false);
  const elapsedAccumulatedMsRef = useRef<number>(0);
  const lastTickPerfRef = useRef<number>(0);
  const completedWorkRoundsRef = useRef<number>(0);
  const completedNotifiedRef = useRef<boolean>(false);
  const amrapRoundsRef = useRef<number>(0);

  const resetRefs = useCallback(() => {
    const firstMs = (steps[0]?.durationSec ?? 0) * 1000;
    statusRef.current = 'idle';
    stepIndexRef.current = 0;
    stepDurationMsRef.current = firstMs;
    stepAnchorRemainingRef.current = firstMs;
    stepAnchorPerfRef.current = performance.now();
    lastCountdownSecRef.current = null;
    halfwayFiredRef.current = false;
    elapsedAccumulatedMsRef.current = 0;
    completedWorkRoundsRef.current = 0;
    completedNotifiedRef.current = false;
    amrapRoundsRef.current = 0;

    setStatus('idle');
    setStepIndex(0);
    setStepDurationMs(firstMs);
    setStepRemainingMs(firstMs);
    setAddedTimeSec(0);
    setAmrapRounds(0);
  }, [steps]);

  // Reset if routine changes
  useEffect(() => {
    resetRefs();
  }, [routine.id, resetRefs]);

  const finishWorkout = useCallback(() => {
    if (completedNotifiedRef.current) return;
    completedNotifiedRef.current = true;
    statusRef.current = 'completed';
    setStatus('completed');
    setStepRemainingMs(0);

    audioRef.current.playWorkoutComplete();

    const totalElapsedSec = Math.max(1, Math.round(elapsedAccumulatedMsRef.current / 1000));
    const totalRounds = compiled.totalWorkRounds;
    const completedRounds =
      mode === 'amrap'
        ? amrapRoundsRef.current
        : Math.min(totalRounds, Math.max(completedWorkRoundsRef.current, totalRounds));
    const cycles = mode === 'interval' ? routine.cycles : 1;

    onCompleteRef.current?.({
      totalElapsedSec,
      completedRounds,
      totalRounds: mode === 'amrap' ? amrapRoundsRef.current : totalRounds,
      completedCycles: cycles,
      totalCycles: cycles,
    });
  }, [compiled.totalWorkRounds, mode, routine.cycles]);

  const playStepCue = useCallback((step: IntervalStep) => {
    audioRef.current.playPhaseStart(
      step.phase,
      { round: step.round, totalRounds: step.totalRounds },
      { sound: step.sound, spokenName: step.spokenName }
    );
  }, []);

  const enterStep = useCallback(
    (nextIdx: number, overshootMs = 0, playSound = true) => {
      if (nextIdx >= steps.length) {
        finishWorkout();
        return;
      }

      const targetStep = steps[nextIdx];
      const nextDurMs = targetStep.durationSec * 1000;
      // Manual steps start at 0 and count "down" into negative (= elapsed)
      const adjustedRemMs = targetStep.manual ? -overshootMs : Math.max(0, nextDurMs - overshootMs);

      stepIndexRef.current = nextIdx;
      stepDurationMsRef.current = nextDurMs;
      stepAnchorRemainingRef.current = adjustedRemMs;
      stepAnchorPerfRef.current = performance.now();
      lastCountdownSecRef.current = null;
      halfwayFiredRef.current = false;

      setStepIndex(nextIdx);
      setStepDurationMs(nextDurMs);
      setStepRemainingMs(adjustedRemMs);

      if (playSound) playStepCue(targetStep);
    },
    [finishWorkout, playStepCue, steps]
  );

  const tick = useCallback(() => {
    if (statusRef.current !== 'running') return;

    const now = performance.now();
    const frameDelta = Math.max(0, now - lastTickPerfRef.current);
    lastTickPerfRef.current = now;
    elapsedAccumulatedMsRef.current += frameDelta;

    const elapsedInAnchor = now - stepAnchorPerfRef.current;
    const remMs = stepAnchorRemainingRef.current - elapsedInAnchor;
    const currentStep = steps[stepIndexRef.current];

    // Manual (weight set) steps never auto-advance: user taps "세트 완료"
    if (currentStep?.manual) {
      setStepRemainingMs(remMs);
      return;
    }

    if (remMs <= 0) {
      if (currentStep?.countsAsRound) completedWorkRoundsRef.current += 1;

      // Carry over overshoot so cumulative drift across intervals is 0ms
      let overshoot = -remMs;
      let nextIdx = stepIndexRef.current + 1;

      while (
        nextIdx < steps.length &&
        !steps[nextIdx].manual &&
        overshoot >= steps[nextIdx].durationSec * 1000
      ) {
        if (steps[nextIdx].countsAsRound) completedWorkRoundsRef.current += 1;
        overshoot -= steps[nextIdx].durationSec * 1000;
        nextIdx += 1;
      }

      enterStep(nextIdx, overshoot, true);
      return;
    }

    const ceilSec = Math.ceil(remMs / 1000);
    const countdownWindow = settingsRef.current.countdownSeconds;

    if (
      countdownWindow > 0 &&
      ceilSec <= countdownWindow &&
      ceilSec >= 1 &&
      lastCountdownSecRef.current !== ceilSec
    ) {
      // Avoid firing a 3-2-1 tick on the exact millisecond a <=3s step starts
      if (remMs < stepDurationMsRef.current - 120) {
        lastCountdownSecRef.current = ceilSec;
        audioRef.current.playCountdownTick(ceilSec);
      }
    }

    // Optional halfway cue for work intervals >= 20s
    if (
      settingsRef.current.halfwayAlert &&
      currentStep?.phase === 'work' &&
      stepDurationMsRef.current >= 20000 &&
      !halfwayFiredRef.current &&
      remMs <= stepDurationMsRef.current / 2
    ) {
      halfwayFiredRef.current = true;
      audioRef.current.playHalfwayAlert();
    }

    setStepRemainingMs(remMs);
  }, [enterStep, steps]);

  // Dual ticker: smooth 60fps requestAnimationFrame + 100ms background fallback heartbeat
  useEffect(() => {
    if (status !== 'running') return;

    let rafId = 0;
    const loop = () => {
      tick();
      if (statusRef.current === 'running') {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    lastTickPerfRef.current = performance.now();
    rafId = window.requestAnimationFrame(loop);

    const bgIntervalId = window.setInterval(() => {
      if (document.hidden && statusRef.current === 'running') {
        tick();
      }
    }, 100);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(bgIntervalId);
    };
  }, [status, tick]);

  const start = useCallback(() => {
    if (steps.length === 0) return;
    audioRef.current.unlockAudio();

    if (statusRef.current === 'completed') {
      completedWorkRoundsRef.current = 0;
      completedNotifiedRef.current = false;
      elapsedAccumulatedMsRef.current = 0;
      amrapRoundsRef.current = 0;
      setAmrapRounds(0);
      setAddedTimeSec(0);
      statusRef.current = 'running';
      setStatus('running');
      lastTickPerfRef.current = performance.now();
      enterStep(0, 0, true);
      return;
    }

    if (statusRef.current === 'idle') {
      stepAnchorPerfRef.current = performance.now();
      lastTickPerfRef.current = performance.now();
      statusRef.current = 'running';
      setStatus('running');
      playStepCue(steps[0]);
      return;
    }

    if (statusRef.current === 'paused') {
      stepAnchorPerfRef.current = performance.now();
      lastTickPerfRef.current = performance.now();
      statusRef.current = 'running';
      setStatus('running');
    }
  }, [enterStep, playStepCue, steps]);

  const currentRemainingNow = () => {
    const now = performance.now();
    return statusRef.current === 'running'
      ? stepAnchorRemainingRef.current - (now - stepAnchorPerfRef.current)
      : stepAnchorRemainingRef.current;
  };

  const pause = useCallback(() => {
    if (statusRef.current !== 'running') return;
    const now = performance.now();
    const isManual = Boolean(steps[stepIndexRef.current]?.manual);
    const raw = stepAnchorRemainingRef.current - (now - stepAnchorPerfRef.current);
    const remMs = isManual ? raw : Math.max(0, raw);
    elapsedAccumulatedMsRef.current += Math.max(0, now - lastTickPerfRef.current);
    stepAnchorRemainingRef.current = remMs;
    statusRef.current = 'paused';
    setStepRemainingMs(remMs);
    setStatus('paused');
  }, [steps]);

  const togglePlayPause = useCallback(() => {
    if (statusRef.current === 'running') {
      pause();
    } else {
      start();
    }
  }, [pause, start]);

  const addTenSeconds = useCallback(() => {
    if (statusRef.current === 'completed' || steps.length === 0) return;
    if (steps[stepIndexRef.current]?.manual) return;
    const currentRem = Math.max(0, currentRemainingNow());
    stepAnchorRemainingRef.current = currentRem + ADJUST_MS;
    stepAnchorPerfRef.current = performance.now();
    setStepRemainingMs(currentRem + ADJUST_MS);
    stepDurationMsRef.current += ADJUST_MS;
    setStepDurationMs(stepDurationMsRef.current);
    setAddedTimeSec((prev) => prev + ADJUST_MS / 1000);
    lastCountdownSecRef.current = null;
  }, [steps]);

  const skipNext = useCallback(() => {
    if (statusRef.current === 'completed' || steps.length === 0) return;
    audioRef.current.unlockAudio();
    const current = steps[stepIndexRef.current];
    if (current?.countsAsRound) {
      completedWorkRoundsRef.current += 1;
    }
    const nextIdx = stepIndexRef.current + 1;
    if (nextIdx >= steps.length) {
      finishWorkout();
    } else {
      enterStep(nextIdx, 0, statusRef.current === 'running');
    }
  }, [enterStep, finishWorkout, steps]);

  const subtractTenSeconds = useCallback(() => {
    if (statusRef.current === 'completed' || steps.length === 0) return;
    if (steps[stepIndexRef.current]?.manual) return;
    const currentRem = Math.max(0, currentRemainingNow());
    const nextRem = currentRem - ADJUST_MS;
    if (nextRem <= 0) {
      // Less than 10s left → finish this interval right away
      setAddedTimeSec((prev) => prev - Math.round(currentRem / 1000));
      skipNext();
      return;
    }
    stepAnchorRemainingRef.current = nextRem;
    stepAnchorPerfRef.current = performance.now();
    setStepRemainingMs(nextRem);
    stepDurationMsRef.current = Math.max(nextRem, stepDurationMsRef.current - ADJUST_MS);
    setStepDurationMs(stepDurationMsRef.current);
    setAddedTimeSec((prev) => prev - ADJUST_MS / 1000);
    lastCountdownSecRef.current = null;
  }, [skipNext, steps]);

  const skipPrev = useCallback(() => {
    if (steps.length === 0) return;
    audioRef.current.unlockAudio();

    if (statusRef.current === 'completed') {
      completedNotifiedRef.current = false;
      statusRef.current = 'paused';
      setStatus('paused');
      enterStep(steps.length - 1, 0, false);
      return;
    }

    const currentRem = currentRemainingNow();
    const isManual = Boolean(steps[stepIndexRef.current]?.manual);
    const elapsedInCurrentStepMs = isManual
      ? -currentRem
      : stepDurationMsRef.current - Math.max(0, currentRem);

    // If > 3 seconds into the current interval, restart it; otherwise jump to previous step
    if (elapsedInCurrentStepMs > 3000 || stepIndexRef.current === 0) {
      enterStep(stepIndexRef.current, 0, statusRef.current === 'running');
    } else {
      enterStep(stepIndexRef.current - 1, 0, statusRef.current === 'running');
    }
  }, [enterStep, steps]);

  const incrementAmrapRound = useCallback((delta: 1 | -1 = 1) => {
    amrapRoundsRef.current = Math.max(0, amrapRoundsRef.current + delta);
    setAmrapRounds(amrapRoundsRef.current);
  }, []);

  const reset = useCallback(() => {
    resetRefs();
  }, [resetRefs]);

  const currentStep: IntervalStep | null = steps[stepIndex] ?? null;
  const nextStep: IntervalStep | null = steps[stepIndex + 1] ?? null;
  const isManualStep = Boolean(currentStep?.manual);

  // Remaining seconds across all future steps + current step
  const futureStepsSec = useMemo(() => {
    let sum = 0;
    for (let i = stepIndex + 1; i < steps.length; i++) {
      sum += steps[i].durationSec;
    }
    return sum;
  }, [stepIndex, steps]);

  const currentStepRemainingSec = isManualStep ? 0 : Math.max(0, stepRemainingMs) / 1000;
  const totalRemainingSec = status === 'completed' ? 0 : futureStepsSec + currentStepRemainingSec;
  const totalPlannedWithAddedSec = Math.max(1, compiled.totalDurationSec + addedTimeSec);

  const stepProgress =
    status === 'completed'
      ? 1
      : isManualStep
      ? 0
      : stepDurationMs > 0
      ? Math.max(0, Math.min(1, 1 - stepRemainingMs / stepDurationMs))
      : 0;

  const overallProgress =
    status === 'completed'
      ? 1
      : compiled.manualStepCount > 0
      ? Math.max(0, Math.min(1, (stepIndex + stepProgress) / Math.max(1, steps.length)))
      : Math.max(0, Math.min(1, 1 - totalRemainingSec / totalPlannedWithAddedSec));

  return {
    status,
    mode,
    steps,
    stepIndex,
    currentStep,
    nextStep,
    isManualStep,
    stepRemainingMs,
    /** Elapsed ms in a manual (count-up) step. */
    stepElapsedMs: isManualStep ? Math.max(0, -stepRemainingMs) : stepDurationMs - stepRemainingMs,
    stepDurationMs,
    stepProgress,
    totalRemainingSec,
    overallProgress,
    totalPlannedSec: compiled.totalDurationSec + addedTimeSec,
    totalWorkRounds: compiled.totalWorkRounds,
    hasManualSteps: compiled.manualStepCount > 0,
    amrapRounds,
    start,
    pause,
    togglePlayPause,
    addTenSeconds,
    subtractTenSeconds,
    skipNext,
    skipPrev,
    reset,
    incrementAmrapRound,
  };
}
