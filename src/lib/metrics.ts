import type { Exercise, Workout, WorkoutSet } from '../types';
import { weekKey } from './util';

/**
 * Load accounting from the program ("Учёт нагрузки"):
 *   V — volume, kg  = Σ weight × reps            (per exercise, summed)
 *   n — lifts       = Σ reps
 *   I — intensity   = V / n                      (average working weight, kg)
 *   t — time, min   = first → last completed set
 * Abs/calves (tonnage: 'none') are excluded from V and n.
 * Bodyweight lifts count (bodyweight + added weight). Per-side lifts count both sides.
 */
export interface Metrics {
  V: number;
  n: number;
  I: number;
  t: number;
  sets: number;
}

export interface ExerciseMetrics extends Metrics {
  exerciseId: string;
  topWeight: number;
  best1RM: number;
}

export type ExMap = Map<string, Exercise>;

export const setLoad = (ex: Exercise | undefined, s: Pick<WorkoutSet, 'weight'>, bodyweight: number) =>
  ex?.tonnage === 'bodyweight' ? bodyweight + (s.weight || 0) : s.weight || 0;

/** Epley estimate, only meaningful up to ~12 reps. */
export const est1RM = (load: number, reps: number) =>
  reps <= 0 || load <= 0 ? 0 : reps === 1 ? load : load * (1 + Math.min(reps, 12) / 30);

const empty = (): Metrics => ({ V: 0, n: 0, I: 0, t: 0, sets: 0 });

export function exerciseMetrics(
  w: Workout,
  idx: number,
  exMap: ExMap,
): ExerciseMetrics {
  const we = w.exercises[idx];
  const ex = exMap.get(we.exerciseId);
  const m: ExerciseMetrics = { ...empty(), exerciseId: we.exerciseId, topWeight: 0, best1RM: 0 };
  const counted = ex?.tonnage !== 'none';
  const sides = ex?.perSide ? 2 : 1;
  const stamps: number[] = [];
  for (const s of we.sets) {
    if (!s.done || s.reps <= 0) continue;
    m.sets++;
    if (s.at) stamps.push(s.at);
    const load = setLoad(ex, s, w.bodyweight);
    m.topWeight = Math.max(m.topWeight, load);
    m.best1RM = Math.max(m.best1RM, est1RM(load, s.reps));
    if (counted) {
      m.V += load * s.reps * sides;
      m.n += s.reps * sides;
    }
  }
  m.I = m.n ? m.V / m.n : 0;
  m.t = stamps.length > 1 ? (Math.max(...stamps) - Math.min(...stamps)) / 60000 : 0;
  return m;
}

export function workoutMetrics(w: Workout, exMap: ExMap): Metrics & { byExercise: ExerciseMetrics[] } {
  const byExercise = w.exercises.map((_, i) => exerciseMetrics(w, i, exMap));
  const m = empty();
  const stamps: number[] = [];
  for (const e of byExercise) {
    m.V += e.V;
    m.n += e.n;
    m.sets += e.sets;
  }
  for (const we of w.exercises) for (const s of we.sets) if (s.done && s.at) stamps.push(s.at);
  m.I = m.n ? m.V / m.n : 0;
  m.t = stamps.length > 1 ? (Math.max(...stamps) - Math.min(...stamps)) / 60000 : 0;
  return { ...m, byExercise };
}

export interface WeekMetrics extends Metrics {
  week: string; // Monday yyyy-mm-dd
  workouts: number;
}

export function weeklyMetrics(workouts: Workout[], exMap: ExMap): WeekMetrics[] {
  const byWeek = new Map<string, WeekMetrics>();
  for (const w of workouts) {
    const key = weekKey(w.startedAt);
    const m = workoutMetrics(w, exMap);
    const acc = byWeek.get(key) ?? { ...empty(), week: key, workouts: 0 };
    acc.V += m.V;
    acc.n += m.n;
    acc.t += m.t;
    acc.sets += m.sets;
    acc.workouts++;
    byWeek.set(key, acc);
  }
  return [...byWeek.values()]
    .map((w) => ({ ...w, I: w.n ? w.V / w.n : 0 }))
    .sort((a, b) => a.week.localeCompare(b.week));
}

/** Weekly volume reference levels from the book, tonnes/week and kg intensity. */
export const LEVELS = [
  { name: 'Intro', V: [60, 70], I: [40, 50] },
  { name: 'Initial volume', V: [90, 120], I: [50, 60] },
  { name: 'Intermediate', V: [120, 160], I: [55, 65] },
] as const;

export function levelFor(weekTons: number): string {
  let name = 'Below intro';
  for (const l of LEVELS) if (weekTons >= l.V[0]) name = l.name;
  return name;
}
