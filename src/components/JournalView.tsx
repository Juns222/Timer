import React, { useMemo, useRef, useState } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';
import { COLOR_TAG_META } from '../data/presets';
import type { WorkoutLog } from '../types/workout';
import { formatClock, formatDurationHuman } from '../utils/workoutTimeline';

interface JournalViewProps {
  logs: WorkoutLog[];
  onDeleteLog: (id: string) => void;
  onUpdateLogNote: (id: string, notes: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

function calculateStreakDays(logs: WorkoutLog[]): number {
  if (logs.length === 0) return 0;
  const dayKeys = new Set(
    logs.map((l) => {
      const d = new Date(l.completedAt);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    })
  );

  let streak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  const todayKey = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
  if (!dayKeys.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (true) {
    const key = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
    if (dayKeys.has(key)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export const JournalView: React.FC<JournalViewProps> = ({
  logs,
  onDeleteLog,
  onUpdateLogNote,
  onExportBackup,
  onImportBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const summary = useMemo(() => {
    const totalSessions = logs.length;
    const totalSeconds = logs.reduce((acc, item) => acc + item.totalDurationSec, 0);
    const totalRounds = logs.reduce((acc, item) => acc + item.completedRounds, 0);
    const streakDays = calculateStreakDays(logs);
    return { totalSessions, totalSeconds, totalRounds, streakDays };
  }, [logs]);

  const formatDateKo = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            운동 기록
          </h1>
          <p className="text-sm text-slate-400">
            완료된 모든 세션이 자동 기록되며 JSON으로 안전하게 백업할 수 있습니다.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#1E293B] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            JSON 내보내기
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#1E293B] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            JSON 가져오기
          </button>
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
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#1E293B] p-5">
          <div className="text-xs text-slate-400">완료 세션</div>
          <div className="mt-2 font-timer text-4xl font-bold text-white">
            {summary.totalSessions}
            <span className="ml-1 font-sans text-sm font-normal text-slate-400">회</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#1E293B] p-5">
          <div className="text-xs text-slate-400">누적 운동 시간</div>
          <div className="mt-2 font-timer text-4xl font-bold text-emerald-400">
            {formatClock(summary.totalSeconds)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#1E293B] p-5">
          <div className="text-xs text-slate-400">완료 라운드</div>
          <div className="mt-2 font-timer text-4xl font-bold text-white">
            {summary.totalRounds}
            <span className="ml-1 font-sans text-sm font-normal text-slate-400">R</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#1E293B] p-5">
          <div className="text-xs text-slate-400">연속 훈련</div>
          <div className="mt-2 font-timer text-4xl font-bold text-amber-400">
            {summary.streakDays}
            <span className="ml-1 font-sans text-sm font-normal text-slate-400">일</span>
          </div>
        </div>
      </div>

      {/* History List */}
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#1E293B]/60 px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-200">아직 완료된 운동 기록이 없습니다</p>
          <p className="mt-1.5 text-sm text-slate-400">
            루틴 탭에서 타이머를 완료하면 날짜, 총 시간, 라운드 수가 자동으로 저장됩니다.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-[#1E293B]">
          {logs.map((log) => {
            const tag = COLOR_TAG_META[log.colorTag] ?? COLOR_TAG_META.emerald;
            const isEditingNote = editingNoteId === log.id;

            return (
              <div
                key={log.id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className={`font-medium ${tag.text}`}>{log.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateKo(log.completedAt)}</span>
                  </div>
                  <h3 className="truncate text-base font-semibold text-white">
                    {log.routineName}
                  </h3>
                  <div className="text-xs text-slate-400 tabular-nums">
                    완료 라운드 {log.completedRounds}/{log.totalRounds} · 사이클{' '}
                    {log.completedCycles}/{log.totalCycles} ·{' '}
                    {formatDurationHuman(log.totalDurationSec)}
                  </div>

                  {isEditingNote ? (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="훈련 메모 (예: 버피 페이스 유지 성공)"
                        className="min-h-[38px] flex-1 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateLogNote(log.id, noteDraft.trim());
                          setEditingNoteId(null);
                        }}
                        className="min-h-[38px] rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        저장
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <div className="pt-1">
                      {log.notes ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(log.id);
                            setNoteDraft(log.notes ?? '');
                          }}
                          className="text-left text-xs text-slate-300 underline decoration-slate-700 underline-offset-4 hover:text-white"
                        >
                          {log.notes}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(log.id);
                            setNoteDraft('');
                          }}
                          className="text-xs text-slate-500 hover:text-slate-300"
                        >
                          + 메모 추가
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="font-timer text-3xl font-bold text-white">
                    {formatClock(log.totalDurationSec)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteLog(log.id)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label="기록 삭제"
                    title="기록 삭제"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
