import type { Exercise, Phase, Settings, Template, TemplateExercise, Workout, WorkoutExercise, WorkoutSet } from '../types';
import { phaseAt, plannedSets } from './cycle';
import { roundTo, uid } from './util';

/** Last finished workout that has completed sets of `exerciseId`. */
export function lastPerformance(exerciseId: string, history: Workout[], excludeId?: string) {
  for (const w of history) {
    if (w.id === excludeId || w.deleted || !w.finishedAt) continue;
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      const sets = we.sets.filter((s) => s.done && s.reps > 0);
      if (sets.length) return { workout: w, sets };
    }
  }
  return null;
}

interface Target {
  repsMin: number;
  repsMax: number;
  isMax?: boolean;
}

/**
 * Autocomplete: weights and reps come from the same set number of the previous
 * workout with this exercise (or its last set). When the phase changes into one with
 * a weight factor (e.g. Recovery −12.5%), the suggestion is scaled and rounded to the
 * exercise's step.
 */
export function suggestSets(
  exercise: Exercise | undefined,
  count: number,
  target: Target,
  history: Workout[],
  phase: Phase,
  excludeId?: string,
): WorkoutSet[] {
  const prev = exercise ? lastPerformance(exercise.id, history, excludeId) : null;
  const scale = prev && phase.weightPct !== 100 && prev.workout.phase !== phase.name ? phase.weightPct / 100 : 1;
  const step = exercise?.step || 2.5;
  return Array.from({ length: count }, (_, i) => {
    const src = prev?.sets[Math.min(i, prev.sets.length - 1)];
    const weight = src ? roundTo(src.weight * scale, step) : 0;
    let reps = target.repsMax;
    if (target.isMax) reps = src?.reps ?? target.repsMax;
    else if (target.repsMin !== target.repsMax)
      reps = Math.min(target.repsMax, Math.max(target.repsMin, src?.reps ?? target.repsMin));
    return { id: uid(), weight, reps, done: false };
  });
}

export function createWorkout(
  template: Template | null,
  settings: Settings,
  history: Workout[],
  exMap: Map<string, Exercise>,
  now = Date.now(),
): Workout {
  const ps = phaseAt(settings, new Date(now));
  const exercises: WorkoutExercise[] = (template?.exercises ?? [])
    .filter((te) => exMap.has(te.exerciseId))
    .map((te) => fromTemplateExercise(te, exMap.get(te.exerciseId), ps.phase, ps.weekInPhase, history));
  return {
    id: uid(),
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
  ex: Exercise | undefined,
  phase: Phase,
  week: number,
  history: Workout[],
): WorkoutExercise {
  const n = plannedSets(te.sets, phase, week);
  return {
    id: uid(),
    exerciseId: te.exerciseId,
    templateExerciseId: te.id,
    repsMin: te.repsMin,
    repsMax: te.repsMax,
    isMax: te.isMax,
    restSec: te.restSec,
    note: te.note,
    sets: suggestSets(ex, n, te, history, phase),
  };
}

/** Add an exercise to a running workout (from library). */
export function newWorkoutExercise(
  ex: Exercise,
  sets: number,
  history: Workout[],
  phase: Phase,
  excludeId?: string,
): WorkoutExercise {
  const target = { repsMin: 10, repsMax: 10 };
  return {
    id: uid(),
    exerciseId: ex.id,
    ...target,
    restSec: 90,
    sets: suggestSets(ex, sets, target, history, phase, excludeId),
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
  excludeId?: string,
): WorkoutExercise[] {
  const done = we.sets.filter((s) => s.done);
  const pending = we.sets.length - done.length || 1;
  const swapped: WorkoutExercise = {
    ...we,
    id: done.length ? uid() : we.id,
    exerciseId: next.id,
    originalExerciseId: we.originalExerciseId ?? we.exerciseId,
    sets: suggestSets(next, pending, we, history, phase, excludeId),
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
