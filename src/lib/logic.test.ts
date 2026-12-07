import { describe, expect, it } from 'vitest';
import { DEFAULT_PHASES, phaseAt, plannedSets, resolveExercise, WAVE_PHASES } from './cycle';
import { weeklyMetrics, workoutMetrics } from './metrics';
import { mergeRecords } from './sync';
import { createWorkout, propagate, repScale, swapExercise } from './workout';
import { goncharovProgram, pushPullProgram, SEED_EXERCISES, seedPushPullTemplates, seedSettings, seedTemplates } from '../seed';
import type { Exercise, Workout } from '../types';
import { addDays } from './util';

const exMap = new Map<string, Exercise>(SEED_EXERCISES.map((e) => [e.id, { ...e, updatedAt: 0 }]));
const settings = seedSettings(0);
const prog = goncharovProgram(0, DEFAULT_PHASES, [{ phaseIdx: 0, date: '2026-11-30' }]); // Monday
const [tplA, tplB] = seedTemplates(0);
const at = (d: string) => new Date(d + 'T10:00:00');

const mkWorkout = (sets: Record<string, [number, number][]>, start = at('2026-12-01').getTime(), bw = 80): Workout => ({
  id: 'w' + start,
  name: 'test',
  startedAt: start,
  finishedAt: start + 3_600_000,
  bodyweight: bw,
  updatedAt: 0,
  exercises: Object.entries(sets).map(([exerciseId, s], i) => ({
    id: 'e' + i,
    exerciseId,
    repsMin: 8,
    repsMax: 10,
    restSec: 60,
    sets: s.map(([weight, reps], j) => ({ id: `s${i}${j}`, weight, reps, done: true, at: start + (i * 10 + j) * 60_000 })),
  })),
});

describe('metrics (V, n, I, t)', () => {
  it('sums weight × reps, excludes abs, counts bodyweight and both sides', () => {
    const w = mkWorkout({
      'bb-row': [[60, 8], [60, 8]], // 960 kg, 16 lifts
      'db-row': [[30, 8]], // per side: 30×8×2 = 480 kg, 16 lifts
      pullup: [[0, 10]], // bodyweight 80 × 10 = 800 kg
      'hanging-leg-raise': [[0, 15]], // excluded
    });
    const m = workoutMetrics(w, exMap);
    expect(m.V).toBe(960 + 480 + 800);
    expect(m.n).toBe(16 + 16 + 10);
    expect(m.I).toBeCloseTo(2240 / 42);
    expect(m.sets).toBe(5);
    // first set at +0 min, last (abs, i=3, j=0) at +30 min
    expect(m.t).toBe(30);
  });

  it('ignores sets that are not done', () => {
    const w = mkWorkout({ 'bb-row': [[100, 8]] });
    w.exercises[0].sets.push({ id: 'x', weight: 100, reps: 8, done: false });
    expect(workoutMetrics(w, exMap).V).toBe(800);
  });

  it('groups weeks Monday–Sunday', () => {
    const a = mkWorkout({ 'bb-row': [[50, 10]] }, at('2026-11-30').getTime()); // Mon
    const b = mkWorkout({ 'bb-row': [[50, 10]] }, at('2026-12-06').getTime()); // Sun
    const c = mkWorkout({ 'bb-row': [[50, 10]] }, at('2026-12-07').getTime()); // next Mon
    const weeks = weeklyMetrics([a, b, c], exMap);
    expect(weeks.map((w) => [w.week, w.V, w.workouts])).toEqual([
      ['2026-11-30', 1000, 2],
      ['2026-12-07', 500, 1],
    ]);
  });
});

describe('cycle phases', () => {
  it('Entry drops 2 sets → 2–3 sets for 2 weeks, then Loading with full sets', () => {
    const wk1 = phaseAt(prog, at('2026-12-02'));
    expect(wk1.phase.name).toBe('Entry');
    expect(wk1.weekInPhase).toBe(1);
    expect(plannedSets(5, wk1.phase, 1)).toBe(3);
    expect(plannedSets(4, wk1.phase, 1)).toBe(2);
    expect(phaseAt(prog, at('2026-12-13')).phase.name).toBe('Entry');
    const load = phaseAt(prog, at('2026-12-14'));
    expect(load.phase.name).toBe('Loading');
    expect(load.cycleWeek).toBe(3);
    expect(plannedSets(5, load.phase, 1)).toBe(5);
    // Loading is open-ended
    expect(phaseAt(prog, at('2027-06-01')).phase.name).toBe('Loading');
  });

  it('manual anchor starts Recovery, which auto-advances to Supercompensation after 3 weeks', () => {
    const s = { ...prog, anchors: [...prog.anchors, { phaseIdx: 2, date: '2027-02-01' }] };
    const rec = phaseAt(s, at('2027-02-03'));
    expect(rec.phase.name).toBe('Recovery');
    expect(plannedSets(5, rec.phase, 1)).toBe(3);
    expect(phaseAt(s, at('2027-02-22')).phase.name).toBe('Supercompensation');
    expect(phaseAt(s, at('2027-04-05')).phase.name).toBe('Stabilization');
  });

  it('stabilization pattern 4;5;4;5;5;4 scales for 4-set exercises', () => {
    const st = DEFAULT_PHASES[4];
    expect([1, 2, 3, 4, 5, 6, 7].map((w) => plannedSets(5, st, w))).toEqual([4, 5, 4, 5, 5, 4, 4]);
    expect(plannedSets(4, st, 1)).toBe(3);
  });
});

describe('workout creation & autofill', () => {
  const prev = mkWorkout({ 'bb-row': [[70, 8], [70, 8], [65, 8]] }, at('2026-11-26').getTime());
  prev.phase = 'Entry';

  it('applies phase sets and fills weights from the previous workout, set by set', () => {
    const w = createWorkout(tplA, prog, settings, [prev], exMap, at('2026-12-03').getTime());
    expect(w.phase).toBe('Entry');
    const row = w.exercises.find((e) => e.exerciseId === 'bb-row')!;
    expect(row.sets.map((s) => s.weight)).toEqual([70, 70, 65]);
    expect(row.sets.every((s) => s.reps === 8)).toBe(true);
    expect(w.exercises[0].sets).toHaveLength(2); // leg curl 4 − 2
  });

  it('scales suggestions when entering Recovery (87.5%), rounded to the step', () => {
    const s = { ...prog, anchors: [{ phaseIdx: 2, date: '2026-11-30' }] };
    const w = createWorkout(tplA, s, settings, [prev], exMap, at('2026-12-03').getTime());
    const row = w.exercises.find((e) => e.exerciseId === 'bb-row')!;
    expect(row.sets.map((s) => s.weight)).toEqual([60, 60, 55]); // 61.25→60, 56.9→55 (step 5)
  });

  it('propagates a completed set to untouched pending sets only', () => {
    const w = createWorkout(tplB, { ...prog, anchors: [{ phaseIdx: 1, date: '2026-11-30' }] }, settings, [], exMap);
    const we = w.exercises[0];
    we.sets[0] = { ...we.sets[0], weight: 24, reps: 8, done: true };
    we.sets[2] = { ...we.sets[2], weight: 20, touched: true };
    const out = propagate(we, 0);
    expect(out.sets.map((s) => s.weight)).toEqual([24, 24, 20, 24, 24]);
  });

  it('swap keeps done sets with the old exercise and moves pending ones', () => {
    const w = createWorkout(tplA, { ...prog, anchors: [{ phaseIdx: 1, date: '2026-11-30' }] }, settings, [], exMap);
    const pull = w.exercises.find((e) => e.exerciseId === 'pullup')!;
    pull.sets[0].done = true;
    pull.sets[1].done = true;
    const res = swapExercise(pull, exMap.get('lat-pulldown')!, [], DEFAULT_PHASES[1]);
    expect(res).toHaveLength(2);
    expect(res[0].exerciseId).toBe('pullup');
    expect(res[0].sets).toHaveLength(2);
    expect(res[1].exerciseId).toBe('lat-pulldown');
    expect(res[1].originalExerciseId).toBe('pullup');
    expect(res[1].sets).toHaveLength(3);
  });
});

describe('sync merge', () => {
  it('newest updatedAt wins and tombstones propagate', () => {
    const local = [
      { id: 'a', updatedAt: 5, v: 'local' } as { id: string; updatedAt: number; v: string; deleted?: boolean },
      { id: 'b', updatedAt: 1, v: 'local' },
    ];
    const remote = [
      { id: 'a', updatedAt: 3, v: 'remote' },
      { id: 'b', updatedAt: 9, v: 'remote', deleted: true },
      { id: 'c', updatedAt: 2, v: 'remote' },
    ];
    const r = mergeRecords(local, remote);
    const byId = Object.fromEntries(r.merged.map((x) => [x.id, x]));
    expect(byId.a.v).toBe('local');
    expect(byId.b.deleted).toBe(true);
    expect(byId.c.v).toBe('remote');
    expect(r.toLocal.map((x) => x.id).sort()).toEqual(['b', 'c']);
    expect(r.remoteNeedsUpdate).toBe(true);
  });
});

describe('push / pull wave program', () => {
  const pp = pushPullProgram(0, '2026-12-07'); // Monday
  const [pullA, pushA, , pushB] = seedPushPullTemplates(0);

  it('runs Light → Medium → Hard weekly and repeats; 6 weeks planned', () => {
    const names = [0, 1, 2, 3, 4, 5, 6].map((w) => phaseAt(pp, addDays(at('2026-12-08'), w * 7)));
    expect(names.map((n) => n.phase.name)).toEqual(['Light', 'Medium', 'Hard', 'Light', 'Medium', 'Hard', 'Light']);
    expect(names.map((n) => n.round)).toEqual([1, 1, 1, 2, 2, 2, 3]);
    expect(names[5].finished).toBe(false);
    expect(names[6].finished).toBe(true); // week 7 > 6
  });

  it('phase sets the rep range; cardio keeps minutes', () => {
    const [light, medium, hard] = WAVE_PHASES;
    const lat = pullA.exercises[1];
    expect([light, medium, hard].map((p) => resolveExercise(lat, p, 1, exMap)).map((r) => [r.repsMin, r.repsMax, r.sets])).toEqual([
      [12, 15, 4],
      [10, 12, 4],
      [6, 8, 4],
    ]);
    const walk = resolveExercise(pullA.exercises[0], hard, 1, exMap);
    expect([walk.exerciseId, walk.repsMax, walk.sets]).toEqual(['treadmill-walk', 5, 1]);
  });

  it('switches front raise and triceps cable from week 2', () => {
    const [light, medium, hard] = WAVE_PHASES;
    expect([light, medium, hard].map((p) => resolveExercise(pushA.exercises[2], p, 1).exerciseId)).toEqual([
      'db-front-raise',
      'bb-front-raise',
      'bb-front-raise',
    ]);
    expect([light, medium, hard].map((p) => resolveExercise(pushB.exercises[4], p, 1).exerciseId)).toEqual([
      'cable-overhead-ext',
      'cable-pushdown',
      'cable-pushdown',
    ]);
  });

  it('autofills from the same phase, else converts weight by reps', () => {
    const lightW = { ...mkWorkout({ 'lat-pulldown': [[50, 15], [50, 14]] }, at('2026-12-07').getTime()), phase: 'Light' };
    // Medium week, no Medium history yet → heavier than Light by the Epley ratio
    const med = createWorkout(pullA, pp, settings, [lightW], exMap, at('2026-12-14').getTime());
    const lat = med.exercises.find((e) => e.exerciseId === 'lat-pulldown')!;
    expect(lat.repsMin).toBe(10);
    expect(lat.sets[0].reps).toBe(12);
    expect(lat.sets[0].weight).toBe(Math.round((50 * repScale(15, 12)) / 5) * 5); // step 5
    expect(lat.sets[0].weight).toBeGreaterThan(50);
    // Next Light week → uses the last Light workout, not the more recent Medium one
    const medW = { ...mkWorkout({ 'lat-pulldown': [[60, 12]] }, at('2026-12-14').getTime()), phase: 'Medium' };
    const light2 = createWorkout(pullA, pp, settings, [medW, lightW], exMap, at('2026-12-28').getTime());
    expect(light2.phase).toBe('Light');
    expect(light2.exercises.find((e) => e.exerciseId === 'lat-pulldown')!.sets.map((s) => s.weight)).toEqual([50, 50, 50, 50]);
    expect(light2.exercises[0].sets[0].weight).toBe(0); // cardio has no weight
  });
});
