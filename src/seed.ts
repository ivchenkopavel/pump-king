import type { Exercise, Settings, Template, TemplateExercise } from './types';
import { DEFAULT_PHASES } from './lib/cycle';
import { isoDate, uid, weekKey } from './lib/util';

type ExSeed = Omit<Exercise, 'updatedAt'>;

const E = (id: string, name: string, extra: Partial<ExSeed> = {}): ExSeed => ({
  id,
  name,
  tonnage: 'weight',
  perSide: false,
  step: 2.5,
  ...extra,
});

/** Exercise library from the program (Goncharov 4-day split: back + delts priority). */
export const SEED_EXERCISES: ExSeed[] = [
  // Day I / III
  E('leg-curl', 'Lying leg curl', { notes: 'Hamstrings first — they limit thigh development.' }),
  E('leg-press', 'Leg press, wide high stance', { step: 5, notes: 'Hits hamstrings and adductors.' }),
  E('front-squat', 'Front squat', { notes: 'Alternative to leg press if you want a barbell.' }),
  E('pullup', 'Wide-grip pull-up to chest', {
    tonnage: 'bodyweight',
    step: 2.5,
    notes: 'Weight = added weight. Tonnage counts bodyweight + added.',
  }),
  E('lat-pulldown', 'Lat pulldown to chest', { step: 5 }),
  E('bb-row', 'Barbell bent-over row', { step: 5, notes: 'Use straps. Pull with the back, not the arms.' }),
  E('tbar-row', 'Chest-supported T-bar row', { step: 5 }),
  E('db-row', 'One-arm dumbbell row', { perSide: true, step: 2, notes: 'Reps per arm (8 + 8).' }),
  E('cable-row', 'Seated cable row', { step: 5, notes: 'Shoulder blades all the way back, no torso swing.' }),
  E('cable-row-rear', 'Wide-grip cable row to rear delts', {
    step: 5,
    notes: 'Very wide grip, elbows above wrists, pull to shoulder level.',
  }),
  E('bent-fly', 'Bent-over dumbbell reverse fly', {
    step: 1,
    notes: 'Snappy, elbows back in the shoulder plane, pinkies out.',
  }),
  E('hanging-leg-raise', 'Hanging leg raise', { tonnage: 'none', step: 1 }),
  // Day II / IV
  E('incline-db-press', 'Incline dumbbell press 30°', { step: 2, notes: 'Upper chest — main focus of the day.' }),
  E('bench-wide', 'Wide-grip bench press', { notes: "Don't chase weight — shoulder joints." }),
  E('incline-fly', 'Incline dumbbell fly', { step: 2, notes: 'Second upper-chest movement.' }),
  E('seated-db-press', 'Seated dumbbell press, wide', {
    step: 2,
    notes: 'Start low, dumbbells beside shoulders, no touching at top, arms slightly bent.',
  }),
  E('lateral-raise', 'Standing lateral raise', {
    step: 1,
    notes: 'Torso slightly forward, thumbs below pinkies, no leaning back.',
  }),
  E('cable-lateral', 'Low-cable lateral raise', {
    perSide: true,
    step: 1.25,
    notes: 'Reps per arm. Keep the shoulder down, pivot at the shoulder joint.',
  }),
  E('cable-rear-fly', 'Bent-over cable reverse fly', { step: 1.25, notes: 'Passive elbows, move out to the sides.' }),
  E('reverse-pec-deck', 'Reverse pec deck', { step: 2.5 }),
  E('cable-crunch', 'Cable crunch', { tonnage: 'none', step: 2.5, notes: 'Not counted in tonnage.' }),
];

const T = (
  exerciseId: string,
  sets: number,
  reps: number | [number, number] | 'max',
  restSec: number,
  alternatives: string[] = [],
  note?: string,
): TemplateExercise => ({
  id: uid(),
  exerciseId,
  sets,
  repsMin: reps === 'max' ? 8 : Array.isArray(reps) ? reps[0] : reps,
  repsMax: reps === 'max' ? 12 : Array.isArray(reps) ? reps[1] : reps,
  isMax: reps === 'max' || undefined,
  restSec,
  alternatives,
  note,
});

export function seedTemplates(now: number): Template[] {
  return [
    {
      id: 'tpl-a',
      name: 'Legs · Back · Rear delts',
      short: 'I / III',
      focus: 'Legs (short), back, rear delts, abs',
      order: 0,
      weekdays: [1, 4],
      updatedAt: now,
      exercises: [
        T('leg-curl', 4, 10, 90),
        T('leg-press', 4, 10, 120, ['front-squat']),
        T('pullup', 5, 'max', 120, ['lat-pulldown'], 'Under 8 reps → lat pulldown 5×10'),
        T('bb-row', 5, 8, 120, ['tbar-row'], 'Straps'),
        T('db-row', 5, 8, 90, [], 'Short on time? Cut this one to 3 sets first'),
        T('cable-row', 5, 10, 90),
        T('cable-row-rear', 5, 10, 60),
        T('bent-fly', 5, 10, 45),
        T('hanging-leg-raise', 4, 'max', 45),
      ],
    },
    {
      id: 'tpl-b',
      name: 'Chest · Delts',
      short: 'II / IV',
      focus: 'Chest (upper focus), full delts, abs',
      order: 1,
      weekdays: [2, 5],
      updatedAt: now,
      exercises: [
        T('incline-db-press', 5, 8, 105),
        T('bench-wide', 5, 8, 120),
        T('incline-fly', 5, 10, 60),
        T('seated-db-press', 5, 10, 60),
        T('lateral-raise', 5, 10, 45, [], 'Rest strictly by timer — density drives delt growth'),
        T('cable-lateral', 5, 12, 40),
        T('cable-rear-fly', 5, 12, 45, ['reverse-pec-deck']),
        T('cable-crunch', 4, [12, 15], 45),
      ],
    },
  ];
}

export function seedSettings(now: number): Settings {
  return {
    id: 'settings',
    updatedAt: now,
    bodyweight: 80,
    phases: DEFAULT_PHASES,
    // Cycle starts this week's Monday with the Entry phase.
    anchors: [{ phaseIdx: 0, date: weekKey(now) ?? isoDate(now) }],
    autoRestTimer: true,
  };
}
