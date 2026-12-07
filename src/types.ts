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
  /** 'min' = cardio logged in minutes (no weight). Default: reps. */
  unit?: 'reps' | 'min';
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
  /** Per-phase exercise substitutes: phaseId → exerciseId (e.g. barbell instead of dumbbells in week 2). */
  variants?: Record<string, string>;
}

export interface Template extends Synced {
  /** Program this workout belongs to. Missing on legacy records → the Goncharov program. */
  programId?: string;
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
  programId?: string;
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
  /** Rep range for every exercise in this phase (wave periodization). Omit to use each exercise's own. */
  reps?: { min: number; max: number };
  /** Effort instruction shown while training, e.g. "1–2 reps in reserve", "to failure". */
  effort?: string;
}

export interface CycleAnchor {
  phaseIdx: number;
  date: string; // yyyy-mm-dd (Monday-aligned week start not required)
}

export interface Program extends Synced {
  name: string;
  description?: string;
  order: number;
  phases: Phase[];
  anchors: CycleAnchor[];
  /** After the last timed phase, start again from the first (wave periodization). */
  loop: boolean;
  /** Planned length in weeks; after it the program shows as complete. */
  totalWeeks?: number;
  /** Autofill prefers the last workout of the same phase (e.g. last Light week). */
  wave?: boolean;
}

export interface Settings {
  id: 'settings';
  updatedAt: number;
  bodyweight: number;
  activeProgramId?: string;
  /** Legacy (v1): cycle lived in settings. Migrated into the Goncharov program. */
  phases?: Phase[];
  anchors?: CycleAnchor[];
  autoRestTimer: boolean;
}

export interface SyncConfig {
  token: string;
  gistId: string;
  lastSyncAt?: number;
  auto: boolean;
}
