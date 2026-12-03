import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md md:bottom-5"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
      <span>오프라인 모드 — 로컬 저장 데이터로 타이머가 정상 작동합니다.</span>
    </div>
  );
};
