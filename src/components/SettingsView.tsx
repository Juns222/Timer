import React, { useRef, useState } from 'react';
import { Download, FileArchive, Play, RotateCcw, Upload, Volume2 } from 'lucide-react';
import { DEFAULT_SOUND_MAP, normalizeSettings, SOUND_PRESETS } from '../data/presets';
import { SOURCE_ZIP_BASE64 } from '../data/sourceZipPayload';
import { useTimerAudio } from '../hooks/useTimerAudio';
import type { SoundCueMapping, SoundPresetId, TimerSettings } from '../types/workout';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: TimerSettings;
  onChangeSettings: (next: TimerSettings) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetPresets: () => void;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, description, checked, onToggle }) => (
  <div className="flex items-center justify-between gap-4 py-4">
    <div className="min-w-0">
      <div className="text-sm font-semibold text-white">{label}</div>
      <div className="mt-0.5 text-xs text-slate-400">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? 'bg-emerald-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

interface EventCueConfig {
  key: keyof SoundCueMapping;
  title: string;
  subtitle: string;
  accentClass: string;
  previewMode: 'single' | 'countdown' | 'triple';
}

const EVENT_CUE_ROWS: EventCueConfig[] = [
  {
    key: 'countdown',
    title: '카운트다운 (3-2-1초 전)',
    subtitle: '구간 종료 직전 3, 2, 1초에 울리는 카운트다운 틱음',
    accentClass: 'text-amber-400',
    previewMode: 'countdown',
  },
  {
    key: 'workStart',
    title: '운동 시작 (Work Start)',
    subtitle: '고강도 운동 구간 돌입 시 울리는 신호음',
    accentClass: 'text-emerald-400',
    previewMode: 'single',
  },
  {
    key: 'restStart',
    title: '휴식 시작 (Rest Start)',
    subtitle: '라운드 휴식 및 사이클 휴식 진입 시 울리는 신호음',
    accentClass: 'text-rose-400',
    previewMode: 'single',
  },
  {
    key: 'workoutComplete',
    title: '운동 전체 완료 (3연타)',
    subtitle: '모든 사이클 종료 시 3연타 피날레로 재생되는 종료음',
    accentClass: 'text-sky-400',
    previewMode: 'triple',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings: rawSettings,
  onChangeSettings,
  onExportBackup,
  onImportBackup,
  onResetPresets,
}) => {
  const settings = normalizeSettings(rawSettings);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { playTestSound, previewPreset } = useTimerAudio(settings);
  const [activeAuditionId, setActiveAuditionId] = useState<SoundPresetId | null>(null);

  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const update = <K extends keyof TimerSettings>(key: K, value: TimerSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
  };

  const updateSoundMap = (eventKey: keyof SoundCueMapping, presetId: SoundPresetId) => {
    onChangeSettings({
      ...settings,
      soundMap: {
        ...settings.soundMap,
        [eventKey]: presetId,
      },
    });
  };

  const handleAudition = (presetId: SoundPresetId) => {
    setActiveAuditionId(presetId);
    previewPreset(presetId, 'single');
    window.setTimeout(() => {
      setActiveAuditionId((curr) => (curr === presetId ? null : curr));
    }, 650);
  };

  const handleDownloadSourceZip = async () => {
    let bytes: Uint8Array | null = null;

    if (SOURCE_ZIP_BASE64) {
      const binary = window.atob(SOURCE_ZIP_BASE64);
      const arr = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        arr[i] = binary.charCodeAt(i);
      }
      bytes = arr;
    } else {
      const res = await fetch(`/cadence-source.zip?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length > 100 && buf[0] === 0x50 && buf[1] === 0x4b) {
          bytes = buf;
        }
      }
    }

    if (!bytes || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      return;
    }

    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cadence-source.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const boostPct = Math.round(settings.volumeBoost * 100);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            프로 사운드 및 환경 설정
          </h1>
          <p className="text-sm text-slate-400">
            체육관·야외 소음을 뚫고 들리는 다이나믹 컴프레서 음량 부스터와 7종 스포츠 사운드를 설정하세요.
          </p>
        </div>

        <button
          type="button"
          onClick={playTestSound}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          사운드 미리듣기
        </button>
      </div>

      {/* Section 1: Loudness Maximizer + Per-Event Sound Mapping */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6 lg:col-span-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">구간별 사운드 지정</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                각 타이머 이벤트에 7종 스포츠 사운드를 개별 할당하고 즉시 미리듣기 할 수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => update('soundMap', { ...DEFAULT_SOUND_MAP })}
              className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              기본 매핑 복원
            </button>
          </div>

          <div className="divide-y divide-slate-800">
            {EVENT_CUE_ROWS.map((row) => {
              const selectedPreset = settings.soundMap[row.key];
              return (
                <div
                  key={row.key}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${row.accentClass}`}>{row.title}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{row.subtitle}</div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={row.title}
                      value={selectedPreset}
                      onChange={(e) => {
                        const nextId = e.target.value as SoundPresetId;
                        updateSoundMap(row.key, nextId);
                        previewPreset(nextId, row.previewMode);
                      }}
                      className="min-h-[44px] min-w-[190px] rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-white focus:border-emerald-500 focus:outline-none"
                    >
                      {SOUND_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} ({preset.nameKo})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => previewPreset(selectedPreset, row.previewMode)}
                      className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-emerald-400 transition-colors hover:border-emerald-500/50 hover:bg-slate-800 active:scale-95 whitespace-nowrap"
                      aria-label={`${row.title} 미리듣기`}
                      title="미리듣기"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span className="hidden sm:inline">듣기</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Loudness Maximizer & Coaching Controls */}
        <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6 lg:col-span-5">
          <h2 className="text-base font-semibold text-white">음량 부스터 및 음성 코칭</h2>

          {/* Volume Booster 100% ~ 250% */}
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="volume-boost-slider" className="text-sm font-semibold text-white">
                볼륨 부스터 (Loudness Maximizer)
              </label>
              <span className="font-numeric text-base font-bold text-emerald-400">
                {boostPct}%
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              3kHz 명료도 EQ(+4dB) + 다이나믹 컴프레서로 클리핑 없이 체감 음량을 증폭합니다.
            </p>
            <input
              id="volume-boost-slider"
              type="range"
              min={1.0}
              max={2.5}
              step={0.1}
              value={settings.volumeBoost}
              onChange={(e) => update('volumeBoost', Number.parseFloat(e.target.value))}
              className="mt-3.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-emerald-500"
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 font-numeric">
              <span>100% 기본</span>
              <span>175% 체육관</span>
              <span>250% 야외 최대</span>
            </div>
            <button
              type="button"
              onClick={() => previewPreset(settings.soundMap.workStart, 'single')}
              className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 active:scale-[0.98]"
            >
              <Volume2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              현재 부스트({boostPct}%)로 사운드 미리듣기
            </button>
          </div>

          <div className="mt-2 divide-y divide-slate-800">
            <ToggleRow
              label="스포츠 사운드 엔진 활성화"
              description="Web Audio 합성 사운드(부저·링 벨·호루라기 등)를 출력합니다."
              checked={settings.soundEnabled}
              onToggle={() => update('soundEnabled', !settings.soundEnabled)}
            />
            <ToggleRow
              label="음성 안내 (Web Speech TTS)"
              description="구간 시작 시 운동 시작, 휴식, 완료를 음성으로 안내합니다."
              checked={settings.ttsEnabled}
              onToggle={() => update('ttsEnabled', !settings.ttsEnabled)}
            />

            <div className="flex items-center justify-between gap-4 py-4">
              <div>
                <div className="text-sm font-semibold text-white">음성 안내 언어</div>
                <div className="mt-0.5 text-xs text-slate-400">
                  한국어와 영어 코칭 음성을 즉시 전환합니다.
                </div>
              </div>
              <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => update('ttsLang', 'ko-KR')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    settings.ttsLang === 'ko-KR'
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  한국어
                </button>
                <button
                  type="button"
                  onClick={() => update('ttsLang', 'en-US')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    settings.ttsLang === 'en-US'
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 py-4">
              <div>
                <div className="text-sm font-semibold text-white">종료 카운트다운 비프</div>
                <div className="mt-0.5 text-xs text-slate-400">
                  구간 종료 직전 카운트다운 틱음 시작 시점
                </div>
              </div>
              <div className="flex rounded-xl border border-slate-700 bg-slate-900 p-1">
                {[0, 3, 5].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => update('countdownSeconds', sec)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors tabular-nums ${
                      settings.countdownSeconds === sec
                        ? 'bg-slate-100 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sec === 0 ? '끄기' : `${sec}초`}
                  </button>
                ))}
              </div>
            </div>

            <ToggleRow
              label="운동 구간 절반 지점 알림"
              description="20초 이상 운동 구간의 50% 지점에서 더블 칩 알림을 울립니다."
              checked={settings.halfwayAlert}
              onToggle={() => update('halfwayAlert', !settings.halfwayAlert)}
            />
          </div>
        </section>
      </div>

      {/* Section 2: 7-Preset Sports Soundboard Audition Grid */}
      <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">스포츠 사운드 7종 전체 미리듣기</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              외부 음원 파일 없이 Web Audio 배음·FM·노이즈 합성으로 생성되는 7가지 사운드를 직접 비교해 보세요.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            카드를 탭하면 즉시 재생됩니다
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SOUND_PRESETS.map((preset) => {
            const isPlaying = activeAuditionId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleAudition(preset.id)}
                className={`flex min-h-[96px] flex-col justify-between rounded-xl border p-4 text-left transition-all active:scale-[0.98] ${
                  isPlaying
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{preset.name}</div>
                    <div className="text-xs font-medium text-emerald-400">{preset.nameKo}</div>
                  </div>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      isPlaying
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Device & Backup Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6">
          <h2 className="text-base font-semibold text-white">기기 및 화면 제어</h2>
          <div className="mt-2 divide-y divide-slate-800">
            <ToggleRow
              label="화면 꺼짐 방지 (Screen Wake Lock)"
              description={
                wakeLockSupported
                  ? '타이머 실행 중 디스플레이가 자동으로 잠기지 않도록 유지합니다.'
                  : '현재 브라우저는 Wake Lock API를 지원하지 않아 기기 설정을 따릅니다.'
              }
              checked={settings.keepAwake}
              onToggle={() => update('keepAwake', !settings.keepAwake)}
            />
            <ToggleRow
              label="진동 햅틱 피드백"
              description="구간 전환과 카운트다운 시 기기 진동(지원 모바일 기기)을 함께 제공합니다."
              checked={settings.vibrationEnabled}
              onToggle={() => update('vibrationEnabled', !settings.vibrationEnabled)}
            />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">데이터 백업 및 앱 설치</h2>
            <p className="mt-1 text-xs text-slate-400">
              모든 루틴, 사운드 설정, 운동 기록은 브라우저 LocalStorage에 자동 저장됩니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              JSON 백업 내보내기
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              JSON 백업 복원
            </button>
            <button
              type="button"
              onClick={onResetPresets}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-amber-500/50 hover:text-amber-300"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              기본 프리셋 복구
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadSourceZip()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98]"
            >
              <FileArchive className="h-4 w-4" aria-hidden="true" />
              소스 코드 ZIP 다운로드
            </button>
            <PWAInstallButton variant="card" />

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportBackup(file);
                  e.target.value = '';
                }
              }}
            />
          </div>
        </section>
      </div>
    </div>
  );
};
