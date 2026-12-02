/** How an exercise contributes to tonnage (V). */
export type TonnageMode =
  | 'weight' // weight × reps
  | 'bodyweight' // (bodyweight + added weight) × reps  — pull-ups, dips
  | 'none'; // abs, calves: tracked but excluded from V, n, I (per the program)

export interface Synced {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Exercise extends Synced {
  name: string;
  tonnage: TonnageMode;
  /** Reps are logged per side (e.g. one-arm row 8+8): tonnage counts both sides. */
  perSide: boolean;
  /** Weight increment for the +/− stepper, kg. */
  step: number;
  notes?: string;
}

export interface TemplateExercise {
  id: string;
  exerciseId: string;
  /** Base number of working sets (at the 5-set level). */
  sets: number;
  repsMin: number;
  repsMax: number;
  /** True for "max" sets: target is as many reps as possible. */
  isMax?: boolean;
  restSec: number;
  note?: string;
  alternatives: string[];
}

export interface Template extends Synced {
  name: string;
  short: string; // "I/III"
  focus: string;
  order: number;
  /** Weekdays this template is scheduled on (0 = Sun … 6 = Sat). */
  weekdays: number[];
  exercises: TemplateExercise[];
}

export interface WorkoutSet {
  id: string;
  weight: number;
  reps: number;
  done: boolean;
  /** ms timestamp when marked done — used for workout time t. */
  at?: number;
  /** User edited the values by hand — autofill must not overwrite them. */
  touched?: boolean;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  /** Set if the exercise was switched during the workout. */
  originalExerciseId?: string;
  templateExerciseId?: string;
  repsMin: number;
  repsMax: number;
  isMax?: boolean;
  restSec: number;
  note?: string;
  sets: WorkoutSet[];
}

export interface Workout extends Synced {
  templateId?: string;
  name: string;
  startedAt: number;
  finishedAt?: number;
  phase?: string;
  /** Week number within the cycle (1-based), for reference. */
  cycleWeek?: number;
  bodyweight: number;
  exercises: WorkoutExercise[];
  notes?: string;
}

export type SetsRule =
  | { mode: 'delta'; value: number } // base sets + value
  | { mode: 'fixed'; value: number } // exactly N sets
  | { mode: 'pattern'; values: number[] }; // per-week sets at the 5-set level, repeated

export interface Phase {
  id: string;
  name: string;
  /** Duration in weeks; null = open-ended (until you switch manually). */
  weeks: number | null;
  sets: SetsRule;
  /** Weight suggestion factor, % of last working weight. */
  weightPct: number;
  hint?: string;
}

export interface CycleAnchor {
  phaseIdx: number;
  date: string; // yyyy-mm-dd (Monday-aligned week start not required)
}

export interface Settings {
  id: 'settings';
  updatedAt: number;
  bodyweight: number;
  phases: Phase[];
  anchors: CycleAnchor[];
  autoRestTimer: boolean;
}

export interface SyncConfig {
  token: string;
  gistId: string;
  lastSyncAt?: number;
  auto: boolean;
}
