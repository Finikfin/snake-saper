import { GAME_VERSION } from '../config';
import { encodeLog } from '../core/replay';
import type { InputEntry, ModeId } from '../core/types';

/** Клиент онлайн-рейтинга (15.14). Сервер может быть недоступен — тогда работает локальный рейтинг. */

const BASE = (import.meta.env.VITE_API ?? './api').replace(/\/$/, '');

export type Period = 'day' | 'week' | 'all';
export type BoardMode = 'daily' | 'campaign' | 'marathon' | 'chaos' | 'hunt';

export interface BoardRow {
  place: number;
  nickname: string;
  score: number;
  stars?: number;
  me?: boolean;
}

export interface BoardResult {
  rows: BoardRow[];
  mine: BoardRow | null;
}

export interface RunSubmit {
  mode: ModeId;
  levelId?: string;
  dailyKey?: string;
  seed: number;
  startLevel?: number;
  zenSize?: number;
  endless?: boolean;
  inputs: InputEntry[];
  clientScore: number;
  nickname: string;
  deviceId: string;
}

async function call<T>(path: string, init?: RequestInit, timeoutMs = 6000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, { ...init, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => '')}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  online: false,

  async ping(): Promise<boolean> {
    try {
      await call<{ ok: boolean }>('/health', undefined, 2500);
      this.online = true;
    } catch {
      this.online = false;
    }
    return this.online;
  },

  daily(): Promise<{ key: string; seed: number }> {
    return call('/daily');
  },

  async submit(run: RunSubmit): Promise<{ accepted: boolean; score?: number; reason?: string }> {
    const body = { ...run, inputs: encodeLog(run.inputs), gameVersion: GAME_VERSION };
    return call('/runs', { method: 'POST', body: JSON.stringify(body) }, 15000);
  },

  leaderboard(mode: BoardMode, period: Period, deviceId: string): Promise<BoardResult> {
    return call(`/leaderboard?mode=${mode}&period=${period}&limit=50&deviceId=${encodeURIComponent(deviceId)}`);
  },
};
