import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Dumbbell, Plus, SlidersHorizontal } from 'lucide-react';
import { JournalView } from './components/JournalView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RoutineListView } from './components/RoutineListView';
import { SettingsView } from './components/SettingsView';
import { TimerPlayerView } from './components/TimerPlayerView';
import { WorkoutEditor } from './components/WorkoutEditor';
import { DEFAULT_PRESETS, DEFAULT_SETTINGS, normalizeSettings } from './data/presets';
import type { TimerCompletionSummary } from './hooks/useIntervalTimer';
import { useLocalStorage } from './hooks/useLocalStorage';
import { unlockSharedAudioEngine } from './hooks/useTimerAudio';
import type {
  AppBackupPayload,
  TimerSettings,
  WorkoutLog,
  WorkoutRoutine,
} from './types/workout';
import {
  clearShareTokenFromLocation,
  decodeSharedRoutine,
  readShareTokenFromLocation,
  shareRoutineLink,
} from './utils/routineShare';
import { getRoutineMode, normalizeRoutine } from './utils/workoutTimeline';

type TabKey = 'routines' | 'journal' | 'settings';

export default function App() {
  const [routines, setRoutines] = useLocalStorage<WorkoutRoutine[]>(
    'cadence_routines_v1',
    DEFAULT_PRESETS
  );
  const [logs, setLogs] = useLocalStorage<WorkoutLog[]>('cadence_logs_v1', []);
  const [rawSettings, setRawSettings] = useLocalStorage<TimerSettings>(
    'cadence_settings_v1',
    DEFAULT_SETTINGS
  );

  const settings = useMemo(() => normalizeSettings(rawSettings), [rawSettings]);
  const setSettings = useCallback(
    (next: TimerSettings) => {
      setRawSettings(normalizeSettings(next));
    },
    [setRawSettings]
  );

  const [activeTab, setActiveTab] = useState<TabKey>('routines');
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null | undefined>(
    undefined
  );
  const [activeRoutine, setActiveRoutine] = useState<WorkoutRoutine | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(
    null
  );

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  // Auto-import shared routine from URL (#import=... or ?import=...)
  useEffect(() => {
    const processShareLink = () => {
      const token = readShareTokenFromLocation();
      if (!token) return;
      clearShareTokenFromLocation();
      const imported = decodeSharedRoutine(token);
      if (imported) {
        setRoutines((prev) => [imported, ...prev]);
        setEditingRoutine(undefined);
        setActiveTab('routines');
        showToast(`공유된 "${imported.name}" 루틴을 가져왔습니다.`);
      } else {
        showToast('공유된 루틴 링크를 해석할 수 없습니다.', 'error');
      }
    };

    processShareLink();
    window.addEventListener('hashchange', processShareLink);
    return () => window.removeEventListener('hashchange', processShareLink);
  }, [setRoutines, showToast]);

  const handleStartRoutine = useCallback((routine: WorkoutRoutine) => {
    unlockSharedAudioEngine();
    setActiveRoutine(routine);
  }, []);

  const handleSaveRoutine = useCallback(
    (saved: WorkoutRoutine, startImmediately?: boolean) => {
      setRoutines((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        if (exists) {
          return prev.map((r) => (r.id === saved.id ? saved : r));
        }
        return [saved, ...prev];
      });
      setEditingRoutine(undefined);
      setActiveTab('routines');
      if (startImmediately) {
        unlockSharedAudioEngine();
        setActiveRoutine(saved);
      } else {
        showToast(`"${saved.name}" 루틴이 저장되었습니다.`);
      }
    },
    [setRoutines, showToast]
  );

  const handleDuplicateRoutine = useCallback(
    (routine: WorkoutRoutine) => {
      const now = new Date().toISOString();
      const copy: WorkoutRoutine = {
        ...routine,
        id: `routine-${Date.now()}`,
        name: `${routine.name} (복사본)`,
        createdAt: now,
        updatedAt: now,
      };
      setRoutines((prev) => [copy, ...prev]);
      showToast(`"${routine.name}" 루틴을 복제했습니다.`);
    },
    [setRoutines, showToast]
  );

  const handleDeleteRoutine = useCallback(
    (id: string) => {
      setRoutines((prev) => {
        if (prev.length <= 1) return prev;
        return prev.filter((r) => r.id !== id);
      });
      showToast('루틴이 삭제되었습니다.');
    },
    [setRoutines, showToast]
  );

  const handleShareRoutine = useCallback(
    (routine: WorkoutRoutine) => {
      void shareRoutineLink(routine).then(({ copied }) => {
        if (copied) {
          showToast(`"${routine.name}" 공유 링크를 클립보드에 복사했습니다.`);
        } else {
          showToast('클립보드 복사에 실패했습니다.', 'error');
        }
      });
    },
    [showToast]
  );

  const handleWorkoutComplete = useCallback(
    (
      routine: WorkoutRoutine,
      summary: TimerCompletionSummary,
      extras?: { avgHeartRate?: number; maxHeartRate?: number }
    ): string => {
      const id = `log-${Date.now()}`;
      const entry: WorkoutLog = {
        id,
        routineId: routine.id,
        routineName: routine.name,
        category: routine.category,
        colorTag: routine.colorTag,
        mode: getRoutineMode(routine),
        completedAt: new Date().toISOString(),
        totalDurationSec: summary.totalElapsedSec,
        completedRounds: summary.completedRounds,
        totalRounds: summary.totalRounds,
        completedCycles: summary.completedCycles,
        totalCycles: summary.totalCycles,
        avgHeartRate: extras?.avgHeartRate,
        maxHeartRate: extras?.maxHeartRate,
      };
      setLogs((prev) => [entry, ...prev]);
      return id;
    },
    [setLogs]
  );

  const handleUpdateLog = useCallback(
    (id: string, patch: { rpe?: number; notes?: string }) => {
      setLogs((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
      showToast('운동 기록이 저장되었습니다.');
    },
    [setLogs, showToast]
  );

  const handleDeleteLog = useCallback(
    (id: string) => {
      setLogs((prev) => prev.filter((item) => item.id !== id));
      showToast('운동 기록을 삭제했습니다.');
    },
    [setLogs, showToast]
  );

  const handleUpdateLogNote = useCallback(
    (id: string, notes: string) => {
      setLogs((prev) => prev.map((item) => (item.id === id ? { ...item, notes } : item)));
      showToast('메모가 저장되었습니다.');
    },
    [setLogs, showToast]
  );

  const handleExportBackup = useCallback(() => {
    const payload: AppBackupPayload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      routines,
      logs,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `cadence-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('루틴 및 기록 JSON 백업 파일을 다운로드했습니다.');
  }, [logs, routines, settings, showToast]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Partial<AppBackupPayload>;
          if (!parsed || !Array.isArray(parsed.routines)) {
            throw new Error('Invalid format');
          }
          const validRoutines = parsed.routines
            .filter(
              (r): r is WorkoutRoutine =>
                Boolean(r && typeof r.id === 'string' && typeof r.name === 'string')
            )
            .map((r) => normalizeRoutine(r))
            .filter((r): r is WorkoutRoutine => r !== null);

          if (validRoutines.length === 0) {
            throw new Error('No valid routines');
          }

          setRoutines(validRoutines);
          if (Array.isArray(parsed.logs)) {
            setLogs(parsed.logs);
          }
          if (parsed.settings && typeof parsed.settings === 'object') {
            setSettings(normalizeSettings(parsed.settings));
          }
          showToast(
            `${validRoutines.length}개 루틴과 ${parsed.logs?.length ?? 0}개 기록을 복원했습니다.`
          );
        } catch {
          showToast('올바른 Cadence JSON 백업 파일이 아닙니다.', 'error');
        }
      };
      reader.onerror = () => {
        showToast('파일을 읽는 중 오류가 발생했습니다.', 'error');
      };
      reader.readAsText(file);
    },
    [setLogs, setRoutines, setSettings, showToast]
  );

  const handleResetPresets = useCallback(() => {
    setRoutines((prev) => {
      const existingIds = new Set(prev.map((r) => r.id));
      const missingPresets = DEFAULT_PRESETS.filter((p) => !existingIds.has(p.id));
      if (missingPresets.length === 0) {
        return DEFAULT_PRESETS;
      }
      return [...missingPresets, ...prev];
    });
    showToast('기본 프리셋 4종을 복구했습니다.');
  }, [setRoutines, showToast]);

  const isEditing = editingRoutine !== undefined;

  return (
    <div className="min-h-dvh bg-[#0F172A] text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0F172A]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:h-16 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setEditingRoutine(undefined);
              setActiveTab('routines');
            }}
            className="font-timer timer-digits text-2xl font-bold tracking-wider text-white whitespace-nowrap shrink-0"
          >
            CADENCE
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav
            aria-label="주요 메뉴"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => {
                setEditingRoutine(undefined);
                setActiveTab('routines');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'routines' && !isEditing
                ? 'text-white underline decoration-emerald-400 decoration-2 underline-offset-8'
                : 'text-slate-400 hover:text-slate-100'
                }`}
            >
              루틴
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRoutine(undefined);
                setActiveTab('journal');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'journal' && !isEditing
                ? 'text-white underline decoration-emerald-400 decoration-2 underline-offset-8'
                : 'text-slate-400 hover:text-slate-100'
                }`}
            >
              운동 기록
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRoutine(undefined);
                setActiveTab('settings');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'settings' && !isEditing
                ? 'text-white underline decoration-emerald-400 decoration-2 underline-offset-8'
                : 'text-slate-400 hover:text-slate-100'
                }`}
            >
              설정
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setEditingRoutine(null)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] whitespace-nowrap shrink-0 sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              새 루틴
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-10 lg:px-8">
        {isEditing ? (
          <WorkoutEditor
            initialRoutine={editingRoutine}
            settings={settings}
            onChangeSettings={setSettings}
            onSave={handleSaveRoutine}
            onShare={handleShareRoutine}
            onCancel={() => setEditingRoutine(undefined)}
          />
        ) : activeTab === 'routines' ? (
          <RoutineListView
            routines={routines}
            onStartRoutine={handleStartRoutine}
            onCreateNew={() => setEditingRoutine(null)}
            onEditRoutine={(routine) => setEditingRoutine(routine)}
            onDuplicateRoutine={handleDuplicateRoutine}
            onDeleteRoutine={handleDeleteRoutine}
          />
        ) : activeTab === 'journal' ? (
          <JournalView
            logs={logs}
            onDeleteLog={handleDeleteLog}
            onUpdateLogNote={handleUpdateLogNote}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        ) : (
          <SettingsView
            settings={settings}
            onChangeSettings={setSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetPresets={handleResetPresets}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="모바일 하단 탐색"
        className="pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800 bg-[#0F172A]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-16 grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => {
              setEditingRoutine(undefined);
              setActiveTab('routines');
            }}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${activeTab === 'routines' && !isEditing ? 'text-emerald-400' : 'text-slate-400'
              }`}
          >
            <Dumbbell className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-medium">루틴</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingRoutine(undefined);
              setActiveTab('journal');
            }}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${activeTab === 'journal' && !isEditing ? 'text-emerald-400' : 'text-slate-400'
              }`}
          >
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-medium">기록</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingRoutine(undefined);
              setActiveTab('settings');
            }}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${activeTab === 'settings' && !isEditing ? 'text-emerald-400' : 'text-slate-400'
              }`}
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-medium">설정</span>
          </button>
        </div>
      </nav>

      {/* Fullscreen Active Timer Player */}
      {activeRoutine && (
        <TimerPlayerView
          routine={activeRoutine}
          settings={settings}
          onUpdateSettings={setSettings}
          onComplete={(summary, extras) => handleWorkoutComplete(activeRoutine, summary, extras)}
          onUpdateLog={handleUpdateLog}
          onExit={() => setActiveRoutine(null)}
          onOpenJournal={() => {
            setActiveRoutine(null);
            setEditingRoutine(undefined);
            setActiveTab('journal');
          }}
        />
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 right-4 z-40 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md md:bottom-6 ${toast.tone === 'error'
            ? 'border-rose-500/40 bg-rose-950/95 text-rose-100'
            : 'border-emerald-500/30 bg-slate-900/95 text-emerald-200'
            }`}
        >
          {toast.message}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}