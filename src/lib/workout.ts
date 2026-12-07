import type { Exercise, Phase, Program, Settings, Template, TemplateExercise, Workout, WorkoutExercise, WorkoutSet } from '../types';
import { phaseAt, resolveExercise } from './cycle';
import { roundTo, uid } from './util';

export interface AutofillOpts {
  /** Workout being edited — never use it as its own history. */
  excludeId?: string;
  /** Wave periodization: prefer the last workout of the same phase; else convert weight by reps (Epley). */
  wave?: boolean;
}

/** Last finished workout with completed sets of `exerciseId` (optionally preferring one phase). */
export function lastPerformance(exerciseId: string, history: Workout[], excludeId?: string, phaseName?: string) {
  let any: { workout: Workout; sets: WorkoutSet[] } | null = null;
  for (const w of history) {
    if (w.id === excludeId || w.deleted || !w.finishedAt) continue;
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      const sets = we.sets.filter((s) => s.done && s.reps > 0);
      if (!sets.length) continue;
      if (!phaseName || w.phase === phaseName) return { workout: w, sets };
      any ??= { workout: w, sets };
    }
  }
  return any;
}

interface Target {
  repsMin: number;
  repsMax: number;
  isMax?: boolean;
}

/** Same effort at a different rep count: ratio of Epley estimates, kept within ±25%. */
export const repScale = (fromReps: number, toReps: number) =>
  Math.min(1.25, Math.max(0.8, (1 + fromReps / 30) / (1 + toReps / 30)));

/**
 * Autocomplete: weights and reps come from the same set number of the previous
 * workout with this exercise (or its last set).
 * - Phase with a weight factor (e.g. Recovery −12.5%) scales the suggestion.
 * - Wave programs use the last workout of the same phase (last Light week for a Light week);
 *   with no such history yet, the weight is converted to the new rep range.
 * Weights are rounded to the exercise's step.
 */
export function suggestSets(
  exercise: Exercise | undefined,
  count: number,
  target: Target,
  history: Workout[],
  phase: Phase,
  opts: AutofillOpts = {},
): WorkoutSet[] {
  const prev = exercise ? lastPerformance(exercise.id, history, opts.excludeId, opts.wave ? phase.name : undefined) : null;
  const otherPhase = !!prev && prev.workout.phase !== phase.name;
  const pct = otherPhase && phase.weightPct !== 100 ? phase.weightPct / 100 : 1;
  const step = exercise?.step || 2.5;
  const cardio = exercise?.unit === 'min';
  return Array.from({ length: count }, (_, i) => {
    const src = prev?.sets[Math.min(i, prev.sets.length - 1)];
    let reps = target.repsMax;
    if (target.isMax) reps = src?.reps ?? target.repsMax;
    else if (target.repsMin !== target.repsMax)
      reps = Math.min(target.repsMax, Math.max(target.repsMin, src?.reps ?? target.repsMin));
    let weight = 0;
    if (src && !cardio) {
      const byReps = opts.wave && otherPhase && !target.isMax ? repScale(src.reps, reps) : 1;
      weight = roundTo(src.weight * pct * byReps, step);
    }
    return { id: uid(), weight, reps, done: false };
  });
}

export function createWorkout(
  template: Template | null,
  program: Program,
  settings: Settings,
  history: Workout[],
  exMap: Map<string, Exercise>,
  now = Date.now(),
): Workout {
  const ps = phaseAt(program, new Date(now));
  const exercises: WorkoutExercise[] = (template?.exercises ?? [])
    .map((te) => fromTemplateExercise(te, ps.phase, ps.weekInPhase, history, exMap, program.wave))
    .filter((we): we is WorkoutExercise => !!we);
  return {
    id: uid(),
    programId: program.id,
    templateId: template?.id,
    name: template ? `${template.short} · ${template.name}` : 'Free workout',
    startedAt: now,
    phase: ps.phase.name,
    cycleWeek: ps.cycleWeek,
    bodyweight: settings.bodyweight,
    exercises,
    updatedAt: now,
  };
}

function fromTemplateExercise(
  te: TemplateExercise,
  phase: Phase,
  week: number,
  history: Workout[],
  exMap: Map<string, Exercise>,
  wave?: boolean,
): WorkoutExercise | null {
  const r = resolveExercise(te, phase, week, exMap);
  const ex = exMap.get(r.exerciseId);
  if (!ex || ex.deleted) return null;
  return {
    id: uid(),
    exerciseId: r.exerciseId,
    templateExerciseId: te.id,
    repsMin: r.repsMin,
    repsMax: r.repsMax,
    isMax: r.isMax,
    restSec: te.restSec,
    note: te.note,
    sets: suggestSets(ex, r.sets, r, history, phase, { wave }),
  };
}

/** Add an exercise to a running workout (from library). */
export function newWorkoutExercise(
  ex: Exercise,
  sets: number,
  history: Workout[],
  phase: Phase,
  opts: AutofillOpts = {},
): WorkoutExercise {
  const target = ex.unit === 'min' ? { repsMin: 5, repsMax: 5 } : (phase.reps ? { repsMin: phase.reps.min, repsMax: phase.reps.max } : { repsMin: 10, repsMax: 10 });
  return {
    id: uid(),
    exerciseId: ex.id,
    ...target,
    restSec: ex.unit === 'min' ? 0 : 90,
    sets: suggestSets(ex, ex.unit === 'min' ? 1 : sets, target, history, phase, opts),
  };
}

/**
 * Switch an exercise mid-workout. Completed sets stay with the old exercise (so its
 * tonnage stays correct); pending sets move to the new one, autofilled from its history.
 */
export function swapExercise(
  we: WorkoutExercise,
  next: Exercise,
  history: Workout[],
  phase: Phase,
  opts: AutofillOpts = {},
): WorkoutExercise[] {
  const done = we.sets.filter((s) => s.done);
  const pending = we.sets.length - done.length || 1;
  const swapped: WorkoutExercise = {
    ...we,
    id: done.length ? uid() : we.id,
    exerciseId: next.id,
    originalExerciseId: we.originalExerciseId ?? we.exerciseId,
    sets: suggestSets(next, pending, we, history, phase, opts),
  };
  return done.length ? [{ ...we, sets: done }, swapped] : [swapped];
}

/** After completing set `i`, carry its weight/reps to later untouched pending sets. */
export function propagate(we: WorkoutExercise, i: number): WorkoutExercise {
  const src = we.sets[i];
  return {
    ...we,
    sets: we.sets.map((s, j) =>
      j > i && !s.done && !s.touched ? { ...s, weight: src.weight, reps: we.isMax ? s.reps : src.reps } : s,
    ),
  };
}
