import type { Exercise, Phase, Program, Settings, Template, TemplateExercise } from './types';
import { DEFAULT_PHASES, WAVE_PHASES } from './lib/cycle';
import { uid, weekKey } from './lib/util';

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
  // Push / Pull wave program
  E('treadmill-walk', 'Treadmill walk', { tonnage: 'none', unit: 'min', step: 1, notes: 'Warm-up cardio, minutes.' }),
  E('back-extension', 'Back extension', { step: 2.5, notes: 'Weight = plate held; 0 if bodyweight only.' }),
  E('concentration-curl', 'Seated concentration curl', { step: 1, perSide: true, notes: 'Reps per arm.' }),
  E('barbell-curl', 'Standing barbell curl', { step: 2.5 }),
  E('db-front-raise', 'Dumbbell front raise', { step: 1 }),
  E('bb-front-raise', 'Barbell front raise', { step: 2.5 }),
  E('cable-pushdown', 'Cable triceps pushdown', { step: 2.5 }),
  E('pec-deck', 'Pec deck (butterfly)', { step: 2.5 }),
  E('db-overhead-ext', 'Seated overhead dumbbell extension', { step: 2 }),
  E('neutral-pullup', 'Neutral-grip pull-up', { tonnage: 'bodyweight', step: 2.5, notes: 'Weight = added weight.' }),
  E('upright-row', 'Barbell upright row', { step: 2.5, notes: 'Watch the neck and shoulders; swap for lateral raises if it hurts.' }),
  E('cable-curl', 'Cable curl', { step: 2.5 }),
  E('db-curl', 'Standing dumbbell curl', { step: 1 }),
  E('leg-extension', 'Seated leg extension', { step: 5 }),
  E('cable-overhead-ext', 'Overhead cable triceps extension', { step: 2.5 }),
  E('french-press', 'French press (skull crusher)', { step: 2.5 }),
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
      programId: 'goncharov',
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
      programId: 'goncharov',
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

/**
 * Push / Pull (4 days): the same exercises every week, wave-periodized by rep range.
 * Week 1 Light 12–15, week 2 Medium 10–12, week 3 Hard 6–8 to failure.
 * Front raise and the Push B triceps cable switch exercise from week 2.
 */
export function seedPushPullTemplates(now: number): Template[] {
  const P = (exerciseId: string, sets: number, restSec: number, extra: Partial<TemplateExercise> = {}) =>
    ({ ...T(exerciseId, sets, [12, 15], restSec), ...extra }) as TemplateExercise;
  const walk = () => T('treadmill-walk', 1, 5, 0);
  const base = { programId: 'push-pull', updatedAt: now, focus: '' };
  return [
    {
      ...base,
      id: 'pp-pull-a',
      name: 'Back · Biceps · Side delts',
      short: 'Pull A',
      order: 0,
      weekdays: [1],
      exercises: [
        walk(),
        P('lat-pulldown', 4, 90, { alternatives: ['neutral-pullup'] }),
        P('lateral-raise', 3, 60),
        P('cable-row', 3, 90),
        P('back-extension', 3, 60),
        P('concentration-curl', 3, 60),
        P('barbell-curl', 3, 60),
      ],
    },
    {
      ...base,
      id: 'pp-push-a',
      name: 'Legs · Chest · Triceps · Front delts',
      short: 'Push A',
      order: 1,
      weekdays: [2],
      exercises: [
        walk(),
        P('leg-press', 3, 120),
        P('db-front-raise', 3, 60, {
          alternatives: ['bb-front-raise'],
          variants: { medium: 'bb-front-raise', hard: 'bb-front-raise' },
          note: 'Dumbbells in Light week, barbell in Medium/Hard',
        }),
        P('bench-wide', 4, 120),
        P('cable-pushdown', 3, 60),
        P('pec-deck', 4, 60),
        P('db-overhead-ext', 3, 60),
      ],
    },
    {
      ...base,
      id: 'pp-pull-b',
      name: 'Back · Biceps · Side delts',
      short: 'Pull B',
      order: 2,
      weekdays: [4],
      exercises: [
        walk(),
        P('neutral-pullup', 4, 120, { alternatives: ['lat-pulldown'] }),
        P('upright-row', 3, 60, { alternatives: ['lateral-raise', 'cable-lateral'] }),
        P('db-row', 4, 90),
        P('back-extension', 3, 60),
        P('cable-curl', 3, 60),
        P('db-curl', 3, 60),
      ],
    },
    {
      ...base,
      id: 'pp-push-b',
      name: 'Legs · Chest · Triceps · Front delts',
      short: 'Push B',
      order: 3,
      weekdays: [5],
      exercises: [
        walk(),
        P('leg-extension', 3, 90),
        P('seated-db-press', 3, 90),
        P('incline-db-press', 4, 105),
        P('cable-overhead-ext', 3, 60, {
          alternatives: ['cable-pushdown'],
          variants: { medium: 'cable-pushdown', hard: 'cable-pushdown' },
          note: 'Overhead in Light week, pushdown in Medium/Hard',
        }),
        P('pec-deck', 4, 60),
        P('french-press', 3, 60),
      ],
    },
  ];
}

export function goncharovProgram(updatedAt: number, phases: Phase[] = DEFAULT_PHASES, anchors = [{ phaseIdx: 0, date: weekKey(Date.now()) }]): Program {
  return {
    id: 'goncharov',
    name: 'Goncharov 4-day: back + delts',
    description: 'Active cycle: Entry → Loading → Recovery → Supercompensation → Stabilization.',
    order: 1,
    phases,
    anchors,
    loop: false,
    updatedAt,
  };
}

export function pushPullProgram(updatedAt: number, start = weekKey(Date.now())): Program {
  return {
    id: 'push-pull',
    name: 'Push / Pull wave',
    description: '3-week wave (Light 12–15 → Medium 10–12 → Hard 6–8 to failure), repeated. 6 weeks planned.',
    order: 0,
    phases: WAVE_PHASES,
    anchors: [{ phaseIdx: 0, date: start }],
    loop: true,
    totalWeeks: 6,
    wave: true,
    updatedAt,
  };
}

export function seedSettings(now: number): Settings {
  return {
    id: 'settings',
    updatedAt: now,
    bodyweight: 80,
    activeProgramId: 'push-pull',
    autoRestTimer: true,
  };
}
