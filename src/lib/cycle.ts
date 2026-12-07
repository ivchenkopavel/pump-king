import type { CycleAnchor, Exercise, Phase, Program, TemplateExercise } from '../types';
import { addDays, daysBetween, isoDate, parseDate } from './util';

export interface PhaseState {
  phaseIdx: number;
  phase: Phase;
  start: Date;
  /** null for open-ended phases. */
  end: Date | null;
  weekInPhase: number; // 1-based
  cycleWeek: number; // 1-based, from the first anchor
  /** Which pass through the phases (looping programs), 1-based. */
  round: number;
  /** Past the program's planned length. */
  finished: boolean;
}

type CycleSource = Pick<Program, 'phases' | 'anchors'> & Partial<Pick<Program, 'loop' | 'totalWeeks'>>;

/**
 * Resolve the active phase for `today`.
 * The latest anchor on or before today pins a phase start; from there timed phases
 * roll forward automatically, open-ended phases (weeks = null) hold until a new anchor.
 * Looping programs (wave periodization) wrap from the last phase back to the first.
 */
export function phaseAt(program: CycleSource, today = new Date()): PhaseState {
  const { phases } = program;
  const sorted = [...program.anchors].sort((a, b) => a.date.localeCompare(b.date));
  const past = sorted.filter((a) => daysBetween(parseDate(a.date), today) >= 0);
  const anchor: CycleAnchor = past[past.length - 1] ?? { phaseIdx: 0, date: isoDate(today) };
  const first = sorted[0] ?? anchor;
  const loop = !!program.loop && phases.every((p) => p.weeks != null && p.weeks > 0);

  let idx = Math.min(Math.max(anchor.phaseIdx, 0), phases.length - 1);
  let start = parseDate(anchor.date);
  let round = 1;
  for (let guard = 0; guard < 10_000; guard++) {
    const p = phases[idx];
    if (p.weeks == null || (idx === phases.length - 1 && !loop)) break;
    const end = addDays(start, p.weeks * 7);
    if (daysBetween(end, today) < 0) break;
    start = end;
    if (idx === phases.length - 1) {
      idx = 0;
      round++;
    } else idx++;
  }
  const phase = phases[idx];
  const end = phase.weeks == null ? null : addDays(start, phase.weeks * 7);
  const cycleWeek = Math.max(1, Math.floor(daysBetween(parseDate(first.date), today) / 7) + 1);
  return {
    phaseIdx: idx,
    phase,
    start,
    end,
    weekInPhase: Math.floor(daysBetween(start, today) / 7) + 1,
    cycleWeek,
    round,
    finished: !!program.totalWeeks && cycleWeek > program.totalWeeks,
  };
}

/** What a template exercise turns into in a given phase: variant exercise, sets and rep range. */
export function resolveExercise(
  te: TemplateExercise,
  phase: Phase,
  weekInPhase: number,
  exMap?: Map<string, Exercise>,
) {
  const exerciseId = te.variants?.[phase.id] ?? te.exerciseId;
  const cardio = exMap?.get(exerciseId)?.unit === 'min';
  const reps = phase.reps && !cardio && !te.isMax ? phase.reps : { min: te.repsMin, max: te.repsMax };
  return {
    exerciseId,
    sets: cardio ? te.sets : plannedSets(te.sets, phase, weekInPhase),
    repsMin: reps.min,
    repsMax: reps.max,
    isMax: te.isMax,
  };
}

export const repsLabel = (r: { repsMin: number; repsMax: number; isMax?: boolean }) =>
  r.isMax ? 'max' : r.repsMin === r.repsMax ? `${r.repsMax}` : `${r.repsMin}–${r.repsMax}`;

/** Number of sets for an exercise with `base` sets (written at the 5-set level). */
export function plannedSets(base: number, phase: Phase, weekInPhase: number): number {
  const r = phase.sets;
  let n = base;
  if (r.mode === 'delta') n = base + r.value;
  else if (r.mode === 'fixed') n = Math.min(base, r.value);
  else if (r.values.length) n = base + r.values[(weekInPhase - 1) % r.values.length] - 5;
  return Math.max(1, n);
}

export function describeSets(phase: Phase): string {
  const r = phase.sets;
  if (r.mode === 'delta') return r.value === 0 ? 'Full sets' : `${r.value > 0 ? '+' : '−'}${Math.abs(r.value)} sets`;
  if (r.mode === 'fixed') return `${r.value} sets`;
  return `Sets ${r.values.join(';')}`;
}

export const DEFAULT_PHASES: Phase[] = [
  {
    id: 'entry',
    name: 'Entry',
    weeks: 2,
    sets: { mode: 'delta', value: -2 },
    weightPct: 100,
    hint: 'Technique and working weights. 2 sets dropped → 2–3 sets per exercise.',
  },
  {
    id: 'load',
    name: 'Loading',
    weeks: null,
    sets: { mode: 'delta', value: 0 },
    weightPct: 100,
    hint: 'Full 5 sets until decline: weights drop, failure on last reps. Then start Recovery.',
  },
  {
    id: 'recovery',
    name: 'Recovery',
    weeks: 3,
    sets: { mode: 'fixed', value: 3 },
    weightPct: 87.5,
    hint: 'Weights −10–15%, 3 sets. Feeling worse in week 1 is normal.',
  },
  {
    id: 'supercomp',
    name: 'Supercompensation',
    weeks: 6,
    sets: { mode: 'delta', value: 0 },
    weightPct: 100,
    hint: 'Back to 5 sets with pre-decline weights. 6 weeks without decline = level mastered.',
  },
  {
    id: 'stabilization',
    name: 'Stabilization',
    weeks: null,
    sets: { mode: 'pattern', values: [4, 5, 4, 5, 5, 4] },
    weightPct: 100,
    hint: 'Hold the level while muscles grow. On a calorie deficit use 4;5;4;5.',
  },
];

/** 3-week wave: Light → Medium → Hard, repeated. */
export const WAVE_PHASES: Phase[] = [
  {
    id: 'light',
    name: 'Light',
    weeks: 1,
    sets: { mode: 'delta', value: 0 },
    weightPct: 100,
    reps: { min: 12, max: 15 },
    effort: '1–2 reps in reserve',
    hint: '12–15 reps, leave 1–2 reps in reserve on every set.',
  },
  {
    id: 'medium',
    name: 'Medium',
    weeks: 1,
    sets: { mode: 'delta', value: 0 },
    weightPct: 100,
    reps: { min: 10, max: 12 },
    effort: '1–2 reps in reserve',
    hint: '10–12 reps, still 1–2 reps in reserve. Heavier than Light.',
  },
  {
    id: 'hard',
    name: 'Hard',
    weeks: 1,
    sets: { mode: 'delta', value: 0 },
    weightPct: 100,
    reps: { min: 6, max: 8 },
    effort: 'To failure',
    hint: '6–8 reps, every exercise to failure.',
  },
];
