import { db, getSync, onLocalChange, setSync } from '../db';
import type { Exercise, Program, Settings, Synced, Template, Workout } from '../types';

/**
 * Device sync through a private GitHub Gist.
 * GitHub Pages has no backend, so the gist is the shared store: every device pulls,
 * merges record-by-record (newest `updatedAt` wins, deletions are tombstones) and pushes
 * the merged snapshot back. The token never leaves this device except to api.github.com.
 */

const FILE = 'pump-king.json';
const DESCRIPTION = 'Pump King sync — do not edit';
const API = 'https://api.github.com';

export interface Snapshot {
  app: 'pump-king';
  version: 1;
  exportedAt: number;
  exercises: Exercise[];
  templates: Template[];
  workouts: Workout[];
  settings: Settings[];
  programs: Program[];
}

export async function snapshot(): Promise<Snapshot> {
  const [exercises, templates, workouts, settings, programs] = await Promise.all([
    db.exercises.toArray(),
    db.templates.toArray(),
    db.workouts.toArray(),
    db.settings.toArray(),
    db.programs.toArray(),
  ]);
  return { app: 'pump-king', version: 1, exportedAt: Date.now(), exercises, templates, workouts, settings, programs };
}

/**
 * Merge two record lists by id: newer updatedAt wins. On a tie with different content
 * (e.g. both devices seeded the same record) the remote copy wins, so every device
 * converges on whatever reached the gist first. Returns merged list + what changed locally.
 */
export function mergeRecords<T extends Synced | Settings>(local: T[], remote: T[]) {
  const byId = new Map<string, T>(local.map((r) => [r.id, r]));
  const toLocal: T[] = [];
  let remoteNeedsUpdate = false;
  const remoteIds = new Set<string>();
  for (const r of remote) {
    remoteIds.add(r.id);
    const l = byId.get(r.id);
    if (!l || r.updatedAt > l.updatedAt || (r.updatedAt === l.updatedAt && JSON.stringify(r) !== JSON.stringify(l))) {
      byId.set(r.id, r);
      toLocal.push(r);
    } else if (l.updatedAt > r.updatedAt) remoteNeedsUpdate = true;
  }
  for (const id of byId.keys()) if (!remoteIds.has(id)) remoteNeedsUpdate = true;
  return { merged: [...byId.values()], toLocal, remoteNeedsUpdate };
}

/** Apply a snapshot (from sync or a JSON backup) into the local DB. */
export async function applySnapshot(remote: Partial<Snapshot>) {
  const local = await snapshot();
  const ex = mergeRecords(local.exercises, remote.exercises ?? []);
  const tp = mergeRecords(local.templates, remote.templates ?? []);
  const wk = mergeRecords(local.workouts, remote.workouts ?? []);
  const st = mergeRecords(local.settings, remote.settings ?? []);
  const pr = mergeRecords(local.programs, remote.programs ?? []);
  await db.transaction('rw', [db.exercises, db.templates, db.workouts, db.settings, db.programs], async () => {
    if (ex.toLocal.length) await db.exercises.bulkPut(ex.toLocal);
    if (tp.toLocal.length) await db.templates.bulkPut(tp.toLocal);
    if (wk.toLocal.length) await db.workouts.bulkPut(wk.toLocal);
    if (st.toLocal.length) await db.settings.bulkPut(st.toLocal);
    if (pr.toLocal.length) await db.programs.bulkPut(pr.toLocal);
  });
  const merged: Snapshot = {
    app: 'pump-king',
    version: 1,
    exportedAt: Date.now(),
    exercises: ex.merged,
    templates: tp.merged,
    workouts: wk.merged,
    settings: st.merged,
    programs: pr.merged,
  };
  const all = [ex, tp, wk, st, pr];
  const pulled = all.reduce((a, m) => a + m.toLocal.length, 0);
  const dirty = all.some((m) => m.remoteNeedsUpdate);
  return { merged, pulled, dirty };
}

async function gh(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const msg = res.status === 401 ? 'Token rejected (401). Check the token and its "gist" scope.' : `GitHub ${res.status}`;
    throw new Error(msg);
  }
  return res.json();
}

async function findGist(token: string): Promise<string | null> {
  for (let page = 1; page <= 5; page++) {
    const list: { id: string; description: string; files: Record<string, unknown> }[] = await gh(
      `/gists?per_page=100&page=${page}`,
      token,
    );
    const hit = list.find((g) => g.description === DESCRIPTION || FILE in g.files);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return null;
}

async function readGist(token: string, id: string): Promise<Partial<Snapshot> | null> {
  const g = await gh(`/gists/${id}`, token);
  const f = g.files?.[FILE];
  if (!f) return null;
  let content: string = f.content;
  if (f.truncated) content = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

export type SyncStatus = { state: 'idle' | 'syncing' | 'ok' | 'error' | 'offline'; message?: string; at?: number };
let status: SyncStatus = { state: 'idle' };
const statusListeners = new Set<(s: SyncStatus) => void>();
const setStatus = (s: SyncStatus) => {
  status = s;
  statusListeners.forEach((l) => l(s));
};
export const getStatus = () => status;
export const onStatus = (fn: (s: SyncStatus) => void) => {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
};

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  const cfg = await getSync();
  if (!cfg.token) return;
  if (!navigator.onLine) return setStatus({ state: 'offline', message: 'Offline — will sync when back online' });
  setStatus({ state: 'syncing' });
  try {
    let gistId = cfg.gistId || (await findGist(cfg.token)) || '';
    const remote = gistId ? await readGist(cfg.token, gistId) : null;
    const { merged, pulled, dirty } = await applySnapshot(remote ?? {});
    if (!gistId) {
      const g = await gh('/gists', cfg.token, {
        method: 'POST',
        body: JSON.stringify({ description: DESCRIPTION, public: false, files: { [FILE]: { content: JSON.stringify(merged) } } }),
      });
      gistId = g.id;
    } else if (dirty || !remote) {
      await gh(`/gists/${gistId}`, cfg.token, {
        method: 'PATCH',
        body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(merged) } } }),
      });
    }
    const at = Date.now();
    await setSync({ gistId, lastSyncAt: at });
    setStatus({ state: 'ok', at, message: pulled ? `Pulled ${pulled} change${pulled > 1 ? 's' : ''}` : 'Up to date' });
  } catch (e) {
    setStatus({ state: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

/** Auto-sync: on start, when back online, when the app regains focus, and 4 s after local edits. */
export function startAutoSync() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const maybe = async () => {
    const cfg = await getSync();
    if (cfg.token && cfg.auto) void syncNow();
  };
  onLocalChange(() => {
    clearTimeout(timer);
    timer = setTimeout(maybe, 4000);
  });
  window.addEventListener('online', maybe);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && maybe());
  void maybe();
}
