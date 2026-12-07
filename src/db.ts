import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import type { Exercise, Program, Settings, SyncConfig, Template, Workout } from './types';
import { goncharovProgram, pushPullProgram, seedPushPullTemplates, seedSettings, seedTemplates, SEED_EXERCISES } from './seed';
import type { ExMap } from './lib/metrics';

class PumpKingDB extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<Template, string>;
  workouts!: Table<Workout, string>;
  settings!: Table<Settings, string>;
  programs!: Table<Program, string>;
  /** Device-local key/value (sync credentials). Never synced. */
  local!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super('pump-king');
    this.version(1).stores({
      exercises: 'id, updatedAt',
      templates: 'id, order, updatedAt',
      workouts: 'id, startedAt, templateId, updatedAt',
      settings: 'id',
      local: 'key',
    });
    // v2: several programs, each with its own cycle. Moves the v1 cycle (settings.phases/anchors)
    // into the Goncharov program and adds the Push / Pull wave program as the active one.
    this.version(2)
      .stores({ programs: 'id, order, updatedAt' })
      .upgrade(async (tx) => {
        const s = (await tx.table('settings').get('settings')) as Settings | undefined;
        await tx.table('programs').bulkPut([
          goncharovProgram(s?.updatedAt ?? 0, s?.phases ?? undefined, s?.anchors ?? undefined),
          pushPullProgram(0),
        ]);
        const haveEx = new Set((await tx.table('exercises').toCollection().primaryKeys()) as string[]);
        await tx.table('exercises').bulkAdd(SEED_EXERCISES.filter((e) => !haveEx.has(e.id)).map((e) => ({ ...e, updatedAt: 0 })));
        const haveTpl = new Set((await tx.table('templates').toCollection().primaryKeys()) as string[]);
        await tx.table('templates').bulkAdd(seedPushPullTemplates(0).filter((t) => !haveTpl.has(t.id)));
        if (s) await tx.table('settings').put({ ...s, activeProgramId: 'push-pull', updatedAt: Date.now() });
      });
    this.on('populate', (tx) => {
      // Seed with updatedAt 0 so any synced copy from another device wins.
      tx.table('exercises').bulkAdd(SEED_EXERCISES.map((e) => ({ ...e, updatedAt: 0 })));
      tx.table('templates').bulkAdd([...seedTemplates(0), ...seedPushPullTemplates(0)]);
      tx.table('programs').bulkAdd([pushPullProgram(0), goncharovProgram(0)]);
      tx.table('settings').add(seedSettings(0));
    });
  }
}

export const db = new PumpKingDB();

// Ask the browser not to evict our data under storage pressure.
if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  navigator.storage.persist().catch(() => undefined);
}

/** Notify sync of local changes (debounced listener lives in sync.ts). */
type Listener = () => void;
const listeners = new Set<Listener>();
export const onLocalChange = (fn: Listener) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const touch = () => listeners.forEach((l) => l());

export async function saveWorkout(w: Workout) {
  await db.workouts.put({ ...w, updatedAt: Date.now() });
  touch();
}
/** Atomic read-modify-write, so quick successive taps never overwrite each other. */
export async function mutateWorkout(id: string, fn: (w: Workout) => Workout) {
  await db.transaction('rw', db.workouts, async () => {
    const cur = await db.workouts.get(id);
    if (cur) await db.workouts.put({ ...fn(cur), updatedAt: Date.now() });
  });
  touch();
}
export async function saveTemplate(t: Template) {
  await db.templates.put({ ...t, updatedAt: Date.now() });
  touch();
}
export async function saveExercise(e: Exercise) {
  await db.exercises.put({ ...e, updatedAt: Date.now() });
  touch();
}
export async function saveProgram(p: Program) {
  await db.programs.put({ ...p, updatedAt: Date.now() });
  touch();
}
export async function saveSettings(patch: Partial<Settings>) {
  const cur = (await db.settings.get('settings')) ?? seedSettings(Date.now());
  await db.settings.put({ ...cur, ...patch, id: 'settings', updatedAt: Date.now() });
  touch();
}
/** Soft delete so the deletion syncs to other devices. */
export async function removeWorkout(id: string) {
  await db.workouts.update(id, { deleted: true, updatedAt: Date.now() });
  touch();
}
export async function removeTemplate(id: string) {
  await db.templates.update(id, { deleted: true, updatedAt: Date.now() });
  touch();
}
export async function removeExercise(id: string) {
  await db.exercises.update(id, { deleted: true, updatedAt: Date.now() });
  touch();
}

export async function getSync(): Promise<SyncConfig> {
  const row = await db.local.get('sync');
  return { token: '', gistId: '', auto: true, ...(row?.value as Partial<SyncConfig>) };
}
export async function setSync(patch: Partial<SyncConfig>) {
  const cur = await getSync();
  await db.local.put({ key: 'sync', value: { ...cur, ...patch } });
}

// ---------- hooks ----------

const alive = <T extends { deleted?: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);

export function useExercises() {
  return useLiveQuery(async () => alive(await db.exercises.toArray()).sort((a, b) => a.name.localeCompare(b.name)));
}

/** Includes deleted exercises so old workouts still resolve names. */
export function useExerciseMap(): ExMap | undefined {
  const all = useLiveQuery(() => db.exercises.toArray());
  return useMemo(() => (all ? new Map(all.map((e) => [e.id, e])) : undefined), [all]);
}

/** Legacy templates (v1) have no programId: they belong to the Goncharov program. */
export const programOf = (t: Pick<Template, 'programId'>) => t.programId ?? 'goncharov';

/** Workout templates, optionally only one program's. */
export function useTemplates(programId?: string) {
  return useLiveQuery(
    async () => alive(await db.templates.orderBy('order').toArray()).filter((t) => !programId || programOf(t) === programId),
    [programId],
  );
}

export function usePrograms() {
  return useLiveQuery(async () => alive(await db.programs.orderBy('order').toArray()));
}

/** The program you're currently training (falls back to the first one). */
export function useActiveProgram() {
  return useLiveQuery(async () => {
    const [s, programs] = await Promise.all([db.settings.get('settings'), db.programs.orderBy('order').toArray()]);
    const list = alive(programs);
    return list.find((p) => p.id === s?.activeProgramId) ?? list[0] ?? null;
  });
}

/** Finished workouts, newest first. */
export function useWorkouts() {
  return useLiveQuery(async () =>
    alive(await db.workouts.orderBy('startedAt').reverse().toArray()).filter((w) => w.finishedAt),
  );
}

export function useActiveWorkout() {
  return useLiveQuery(async () => {
    const rows = alive(await db.workouts.orderBy('startedAt').reverse().limit(20).toArray());
    return rows.find((w) => !w.finishedAt) ?? null;
  });
}

export function useSettings() {
  return useLiveQuery(() => db.settings.get('settings'));
}
