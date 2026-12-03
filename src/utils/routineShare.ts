import type { WorkoutRoutine } from '../types/workout';
import { normalizeRoutine } from './workoutTimeline';

/** URL hash key used for shared routine links: `https://host/#import=<base64url>` */
export const SHARE_HASH_KEY = 'import';

interface SharePayloadV1 {
  v: 1;
  r: Omit<WorkoutRoutine, 'id' | 'createdAt' | 'updatedAt'>;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeRoutineForShare(routine: WorkoutRoutine): string {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = routine;
  const payload: SharePayloadV1 = { v: 1, r: rest };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeSharedRoutine(encoded: string): WorkoutRoutine | null {
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encoded.trim()));
    const parsed = JSON.parse(json) as Partial<SharePayloadV1>;
    if (!parsed || parsed.v !== 1 || !parsed.r) return null;
    const now = new Date().toISOString();
    return normalizeRoutine({
      ...parsed.r,
      id: `routine-shared-${Date.now()}`,
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    return null;
  }
}

export function buildShareUrl(routine: WorkoutRoutine): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#${SHARE_HASH_KEY}=${encodeRoutineForShare(routine)}`;
}

/** Reads a share token from `#import=...` (or `?import=...`) in the current URL. */
export function readShareTokenFromLocation(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  const fromHash = new URLSearchParams(hash).get(SHARE_HASH_KEY);
  if (fromHash) return fromHash;
  return new URLSearchParams(window.location.search).get(SHARE_HASH_KEY);
}

export function clearShareTokenFromLocation(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete(SHARE_HASH_KEY);
  url.hash = '';
  window.history.replaceState(null, '', `${url.pathname}${url.search}`);
}

/** Copies text with Clipboard API → execCommand fallback. Resolves true on success. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/** Builds the link and copies it; returns the URL and whether copying succeeded. */
export async function shareRoutineLink(
  routine: WorkoutRoutine
): Promise<{ url: string; copied: boolean }> {
  const url = buildShareUrl(routine);
  const copied = await copyTextToClipboard(url);
  return { url, copied };
}
