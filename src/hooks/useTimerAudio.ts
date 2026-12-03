import { useCallback, useEffect, useRef } from 'react';
import { normalizeSettings } from '../data/presets';
import type { PhaseType, SoundPresetId, TimerSettings } from '../types/workout';

const TTS_PHRASES: Record<'ko-KR' | 'en-US', Record<PhaseType | 'complete' | 'halfway', string>> = {
  'ko-KR': {
    prepare: '준비하세요',
    work: '운동 시작',
    rest: '휴식',
    cycleRest: '사이클 휴식',
    coolDown: '정리운동',
    complete: '운동 완료! 수고하셨습니다',
    halfway: '절반 지점입니다',
  },
  'en-US': {
    prepare: 'Get ready',
    work: 'Work',
    rest: 'Rest',
    cycleRest: 'Cycle rest',
    coolDown: 'Cool down',
    complete: 'Workout complete. Great job!',
    halfway: 'Halfway there',
  },
};

interface MasteringGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  rumbleFilter: BiquadFilterNode;
  clarityFilter: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  limiter: DynamicsCompressorNode;
  noiseBuffer: AudioBuffer;
}

// Singleton audio graph shared across components so iOS Safari unlock persists into TimerPlayerView
let sharedGraph: MasteringGraph | null = null;

function ensureMasteringGraph(): MasteringGraph | null {
  if (typeof window === 'undefined') return null;

  if (!sharedGraph) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx({ latencyHint: 'interactive' });

    // Loudness Maximizer Chain (verified & reinforced):
    // source -> masterGain(volumeBoost)
    //        -> BiquadFilter highpass 140Hz (strip sub-bass phone speakers can't reproduce → frees headroom)
    //        -> BiquadFilter peaking 3kHz +6dB (ear's most sensitive band → cuts through gym noise)
    //        -> DynamicsCompressor (glue / density, -20dB @ 6:1)
    //        -> makeupGain (+~5dB)
    //        -> DynamicsCompressor brickwall limiter (-1dBFS ceiling, 20:1, 1ms attack)
    //        -> destination
    const masterGain = ctx.createGain();
    masterGain.gain.value = 1.6;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'highpass';
    rumbleFilter.frequency.value = 140;
    rumbleFilter.Q.value = 0.707;

    const clarityFilter = ctx.createBiquadFilter();
    clarityFilter.type = 'peaking';
    clarityFilter.frequency.value = 3000;
    clarityFilter.Q.value = 1.0;
    clarityFilter.gain.value = 6;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 6;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1.8;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;

    masterGain.connect(rumbleFilter);
    rumbleFilter.connect(clarityFilter);
    clarityFilter.connect(compressor);
    compressor.connect(makeupGain);
    makeupGain.connect(limiter);
    limiter.connect(ctx.destination);

    // Pre-generate 1.5s white noise buffer for Coach Whistle air turbulence & percussive transients
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 1.5);
    const noiseBuffer = ctx.createBuffer(1, length, sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    sharedGraph = {
      ctx,
      masterGain,
      rumbleFilter,
      clarityFilter,
      compressor,
      makeupGain,
      limiter,
      noiseBuffer,
    };
  }

  return sharedGraph;
}

/**
 * Unlocks Web Audio session synchronously inside a user gesture (required by iOS Safari & mobile browsers).
 */
export function unlockSharedAudioEngine(): void {
  const graph = ensureMasteringGraph();
  if (!graph) return;

  const { ctx } = graph;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  try {
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore edge-case restrictions
  }
}

interface SynthOptions {
  offsetSec?: number;
  compact?: boolean;
  finalSecond?: boolean;
}

function synthesizePreset(
  graph: MasteringGraph,
  preset: SoundPresetId,
  options: SynthOptions = {}
): void {
  const { ctx, masterGain, noiseBuffer } = graph;
  const start = ctx.currentTime + (options.offsetSec ?? 0);
  const compact = options.compact ?? false;
  const finalSecond = options.finalSecond ?? false;

  switch (preset) {
    case 'gym-buzzer': {
      // 3 detuned Sawtooth layers (150Hz, 152Hz, 301Hz) + Lowpass Filter
      const duration = compact ? 0.24 : 0.72;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, start);
      filter.Q.setValueAtTime(2.0, start);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.95, start + 0.008);
      env.gain.setValueAtTime(0.92, start + duration - 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      filter.connect(env);
      env.connect(masterGain);

      const freqs = finalSecond ? [168, 170.5, 338] : [150, 152, 301];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        oscGain.gain.setValueAtTime(idx === 2 ? 0.34 : 0.42, start);
        osc.connect(oscGain);
        oscGain.connect(filter);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
      break;
    }

    case 'boxing-bell': {
      // Inharmonic metallic partials (800, 1240, 1890, 2630 Hz) + fast attack + 1.5s+ exponential decay
      const baseDecay = compact ? 0.55 : 1.75;
      const partials: Array<{ freq: number; gain: number; decay: number }> = [
        { freq: 800, gain: 0.52, decay: baseDecay },
        { freq: 1240, gain: 0.42, decay: baseDecay * 0.88 },
        { freq: 1890, gain: 0.34, decay: baseDecay * 0.74 },
        { freq: 2630, gain: 0.26, decay: baseDecay * 0.6 },
        { freq: 3480, gain: 0.16, decay: baseDecay * 0.32 },
      ];

      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(finalSecond ? p.freq * 1.06 : p.freq, start);

        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.linearRampToValueAtTime(p.gain, start + 0.002);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + p.decay);

        osc.connect(gainNode);
        gainNode.connect(masterGain);
        osc.start(start);
        osc.stop(start + p.decay + 0.02);
      });

      // Crisp metallic striker click transient
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3600, start);
      hp.Q.setValueAtTime(4.0, start);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.55, start);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.024);

      noise.connect(hp);
      hp.connect(clickGain);
      clickGain.connect(masterGain);
      noise.start(start);
      noise.stop(start + 0.03);
      break;
    }

    case 'coach-whistle': {
      // 2800Hz~3200Hz carrier + 30Hz LFO pea-trill (FM + subtle AM) + bandpass white noise air layer
      const duration = compact ? 0.22 : 0.58;
      const baseFreq = finalSecond ? 3120 : 2920;

      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(baseFreq - 120, start);
      carrier.frequency.exponentialRampToValueAtTime(baseFreq, start + 0.035);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(baseFreq * 1.07, start);

      // 30Hz LFO for physical whistle pea trill
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(30, start);

      const lfoFreqGain = ctx.createGain();
      lfoFreqGain.gain.setValueAtTime(165, start);
      lfo.connect(lfoFreqGain);
      lfoFreqGain.connect(carrier.frequency);
      lfoFreqGain.connect(overtone.frequency);

      const whistleEnv = ctx.createGain();
      whistleEnv.gain.setValueAtTime(0.0001, start);
      whistleEnv.gain.linearRampToValueAtTime(0.75, start + 0.02);
      whistleEnv.gain.setValueAtTime(0.72, start + duration - 0.05);
      whistleEnv.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      const overtoneMix = ctx.createGain();
      overtoneMix.gain.setValueAtTime(0.32, start);

      carrier.connect(whistleEnv);
      overtone.connect(overtoneMix);
      overtoneMix.connect(whistleEnv);
      whistleEnv.connect(masterGain);

      // Bandpass white noise breath turbulence
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3000, start);
      bp.Q.setValueAtTime(3.2, start);

      const noiseEnv = ctx.createGain();
      noiseEnv.gain.setValueAtTime(0.0001, start);
      noiseEnv.gain.linearRampToValueAtTime(0.32, start + 0.015);
      noiseEnv.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      noise.connect(bp);
      bp.connect(noiseEnv);
      noiseEnv.connect(masterGain);

      carrier.start(start);
      overtone.start(start);
      lfo.start(start);
      noise.start(start);

      const stopAt = start + duration + 0.02;
      carrier.stop(stopAt);
      overtone.stop(stopAt);
      lfo.stop(stopAt);
      noise.stop(stopAt);
      break;
    }

    case 'pro-airhorn': {
      // Detuned Sawtooth stadium chord stack + punchy upward pitch bend
      const duration = compact ? 0.24 : 0.64;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2900, start);
      lp.Q.setValueAtTime(1.8, start);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.95, start + 0.012);
      env.gain.setValueAtTime(0.9, start + duration - 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      lp.connect(env);
      env.connect(masterGain);

      const chord = [440, 554.37, 659.25, 882, 887];
      const pitchShift = finalSecond ? 1.06 : 1.0;

      chord.forEach((baseFreq, i) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = 'sawtooth';
        const targetFreq = baseFreq * pitchShift;
        osc.frequency.setValueAtTime(targetFreq * 0.85, start);
        osc.frequency.exponentialRampToValueAtTime(targetFreq, start + 0.048);
        oscGain.gain.setValueAtTime(i >= 3 ? 0.22 : 0.3, start);

        osc.connect(oscGain);
        oscGain.connect(lp);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
      break;
    }

    case 'sharp-beep': {
      // High-visibility 2400Hz Square + Triangle blend (single for countdown, crisp punchy double for phase cues)
      const hits = compact ? [0] : [0, 0.14];
      const hitDur = compact ? 0.11 : 0.11;
      const freq = finalSecond ? 2680 : 2400;

      hits.forEach((delay, idx) => {
        const t = start + delay;
        const sq = ctx.createOscillator();
        const tri = ctx.createOscillator();
        const sqGain = ctx.createGain();
        const triGain = ctx.createGain();
        const env = ctx.createGain();

        sq.type = 'square';
        tri.type = 'triangle';
        const f = idx === 1 ? freq * 1.12 : freq;
        sq.frequency.setValueAtTime(f, t);
        tri.frequency.setValueAtTime(f, t);

        sqGain.gain.setValueAtTime(0.32, t);
        triGain.gain.setValueAtTime(0.55, t);

        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.9, t + 0.004);
        env.gain.setValueAtTime(0.85, t + hitDur - 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, t + hitDur);

        sq.connect(sqGain);
        tri.connect(triGain);
        sqGain.connect(env);
        triGain.connect(env);
        env.connect(masterGain);

        sq.start(t);
        tri.start(t);
        sq.stop(t + hitDur + 0.015);
        tri.stop(t + hitDur + 0.015);
      });
      break;
    }

    case 'double-chirp': {
      // Rapid 2-burst high electronic whistle sweep
      const bursts = compact ? [0, 0.095] : [0, 0.135];
      const burstDur = compact ? 0.075 : 0.095;
      const fLow = finalSecond ? 2450 : 2200;
      const fHigh = finalSecond ? 3400 : 3150;

      bursts.forEach((delay) => {
        const t = start + delay;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const env = ctx.createGain();

        osc1.type = 'triangle';
        osc2.type = 'sine';

        osc1.frequency.setValueAtTime(fLow, t);
        osc1.frequency.exponentialRampToValueAtTime(fHigh, t + burstDur);

        osc2.frequency.setValueAtTime(fLow * 1.25, t);
        osc2.frequency.exponentialRampToValueAtTime(fHigh * 1.15, t + burstDur);

        const mix2 = ctx.createGain();
        mix2.gain.setValueAtTime(0.4, t);

        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.88, t + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, t + burstDur);

        osc1.connect(env);
        osc2.connect(mix2);
        mix2.connect(env);
        env.connect(masterGain);

        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + burstDur + 0.015);
        osc2.stop(t + burstDur + 0.015);
      });
      break;
    }

    case 'woodblock-tick': {
      // Crisp percussive woodblock strike: rapid 800Hz -> 400Hz pitch drop + resonant click
      const duration = 0.09;
      const fStart = finalSecond ? 940 : 800;
      const fEnd = finalSecond ? 470 : 400;

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(fStart, start);
      body.frequency.exponentialRampToValueAtTime(fEnd, start + 0.036);

      const bodyEnv = ctx.createGain();
      bodyEnv.gain.setValueAtTime(0.0001, start);
      bodyEnv.gain.linearRampToValueAtTime(0.95, start + 0.002);
      bodyEnv.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      body.connect(bodyEnv);
      bodyEnv.connect(masterGain);

      // High hollow wood resonance overtone
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(fStart * 2.15, start);
      ping.frequency.exponentialRampToValueAtTime(fEnd * 2.3, start + 0.022);

      const pingEnv = ctx.createGain();
      pingEnv.gain.setValueAtTime(0.0001, start);
      pingEnv.gain.linearRampToValueAtTime(0.45, start + 0.002);
      pingEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      ping.connect(pingEnv);
      pingEnv.connect(masterGain);

      // Sharp mallet click transient
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, start);
      bp.Q.setValueAtTime(2.5, start);
      const clickEnv = ctx.createGain();
      clickEnv.gain.setValueAtTime(0.5, start);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.015);

      noise.connect(bp);
      bp.connect(clickEnv);
      clickEnv.connect(masterGain);

      body.start(start);
      ping.start(start);
      noise.start(start);
      body.stop(start + duration + 0.015);
      ping.stop(start + 0.06);
      noise.stop(start + 0.02);
      break;
    }
  }
}

export function useTimerAudio(rawSettings: TimerSettings) {
  const normalized = normalizeSettings(rawSettings);
  const settingsRef = useRef(normalized);

  useEffect(() => {
    settingsRef.current = normalized;
    if (sharedGraph) {
      const { ctx, masterGain } = sharedGraph;
      masterGain.gain.setTargetAtTime(normalized.volumeBoost, ctx.currentTime, 0.015);
    }
  }, [normalized]);

  const unlockAudio = useCallback(() => {
    unlockSharedAudioEngine();
    if (sharedGraph) {
      const { ctx, masterGain } = sharedGraph;
      masterGain.gain.setTargetAtTime(settingsRef.current.volumeBoost, ctx.currentTime, 0.01);
    }
  }, []);

  const vibrate = useCallback((pattern: number | number[]) => {
    if (!settingsRef.current.vibrationEnabled) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore unsupported browsers
      }
    }
  }, []);

  const triggerSound = useCallback(
    (preset: SoundPresetId, options?: SynthOptions & { forcePlay?: boolean }) => {
      if (!options?.forcePlay && !settingsRef.current.soundEnabled) return;
      const graph = ensureMasteringGraph();
      if (!graph) return;

      if (graph.ctx.state === 'suspended') {
        void graph.ctx.resume().catch(() => {});
      }
      graph.masterGain.gain.setTargetAtTime(
        settingsRef.current.volumeBoost,
        graph.ctx.currentTime,
        0.01
      );
      synthesizePreset(graph, preset, options);
    },
    []
  );

  const speakText = useCallback((text: string) => {
    if (!settingsRef.current.ttsEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const lang = settingsRef.current.ttsLang;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = lang === 'ko-KR' ? 1.08 : 1.05;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = voices.find((v) =>
        v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase())
      );
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis restrictions
    }
  }, []);

  const speak = useCallback(
    (key: PhaseType | 'complete' | 'halfway', customSuffix?: string) => {
      const baseText = TTS_PHRASES[settingsRef.current.ttsLang][key];
      speakText(customSuffix ? `${baseText}, ${customSuffix}` : baseText);
    },
    [speakText]
  );

  const playCountdownTick = useCallback(
    (secondRemaining: number) => {
      const preset = settingsRef.current.soundMap.countdown;
      triggerSound(preset, {
        compact: true,
        finalSecond: secondRemaining === 1,
      });
      vibrate(35);
    },
    [triggerSound, vibrate]
  );

  const playPhaseStart = useCallback(
    (
      phase: PhaseType,
      roundInfo?: { round: number; totalRounds: number },
      overrides?: { sound?: SoundPresetId; spokenName?: string }
    ) => {
      const { soundMap } = settingsRef.current;
      const customSound = overrides?.sound;
      const spokenName = overrides?.spokenName;

      switch (phase) {
        case 'prepare':
          triggerSound(customSound ?? soundMap.countdown, { compact: true });
          vibrate(60);
          speak('prepare');
          break;
        case 'work':
          triggerSound(customSound ?? soundMap.workStart);
          vibrate([130, 45, 130]);
          if (spokenName) {
            speakText(spokenName);
          } else if (roundInfo && roundInfo.round > 0 && roundInfo.totalRounds > 1) {
            const suffix =
              settingsRef.current.ttsLang === 'ko-KR'
                ? `${roundInfo.round} 라운드`
                : `Round ${roundInfo.round}`;
            speak('work', suffix);
          } else {
            speak('work');
          }
          break;
        case 'rest':
          triggerSound(customSound ?? soundMap.restStart);
          vibrate(170);
          if (spokenName) speakText(spokenName);
          else speak('rest');
          break;
        case 'cycleRest':
          triggerSound(soundMap.restStart, { offsetSec: 0, compact: true });
          triggerSound(soundMap.restStart, { offsetSec: 0.3 });
          vibrate([120, 60, 120]);
          speak('cycleRest');
          break;
        case 'coolDown':
          triggerSound(soundMap.restStart);
          vibrate(140);
          speak('coolDown');
          break;
      }
    },
    [speak, speakText, triggerSound, vibrate]
  );

  const playHalfwayAlert = useCallback(() => {
    triggerSound('double-chirp', { compact: true });
    vibrate([45, 45, 45]);
    speak('halfway');
  }, [speak, triggerSound, vibrate]);

  const playTripleFinish = useCallback(
    (preset: SoundPresetId, forcePlay = false) => {
      // Boxing bell 3-ring or rhythmic 3-strike finale
      const spacing =
        preset === 'gym-buzzer' || preset === 'pro-airhorn' ? 0.34 : 0.24;
      triggerSound(preset, { offsetSec: 0, compact: preset !== 'boxing-bell', forcePlay });
      triggerSound(preset, { offsetSec: spacing, compact: preset !== 'boxing-bell', forcePlay });
      triggerSound(preset, { offsetSec: spacing * 2, finalSecond: true, forcePlay });
    },
    [triggerSound]
  );

  const playWorkoutComplete = useCallback(() => {
    playTripleFinish(settingsRef.current.soundMap.workoutComplete, false);
    vibrate([120, 60, 120, 60, 260]);
    speak('complete');
  }, [playTripleFinish, speak, vibrate]);

  /**
   * Immediate audition preview for Settings / Routine Editor (always plays regardless of mute switch).
   */
  const previewPreset = useCallback(
    (preset: SoundPresetId, mode: 'single' | 'countdown' | 'triple' = 'single') => {
      unlockAudio();
      if (mode === 'triple') {
        playTripleFinish(preset, true);
        vibrate([80, 50, 80, 50, 160]);
      } else if (mode === 'countdown') {
        triggerSound(preset, { offsetSec: 0, compact: true, forcePlay: true });
        triggerSound(preset, { offsetSec: 0.32, compact: true, forcePlay: true });
        triggerSound(preset, { offsetSec: 0.64, compact: true, finalSecond: true, forcePlay: true });
        vibrate([30, 60, 30, 60, 50]);
      } else {
        triggerSound(preset, { forcePlay: true });
        vibrate(70);
      }
    },
    [playTripleFinish, triggerSound, unlockAudio, vibrate]
  );

  const playTestSound = useCallback(() => {
    unlockAudio();
    const { soundMap } = settingsRef.current;
    triggerSound(soundMap.workStart, { forcePlay: true });
    vibrate([70, 40, 110]);
    speak('work');
  }, [speak, triggerSound, unlockAudio, vibrate]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    unlockAudio,
    vibrate,
    playCountdownTick,
    playPhaseStart,
    playHalfwayAlert,
    playWorkoutComplete,
    previewPreset,
    playTestSound,
  };
}
