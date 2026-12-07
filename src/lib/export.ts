import { db } from '../db';
import { applySnapshot, snapshot } from './sync';
import { setLoad, weeklyMetrics, workoutMetrics } from './metrics';
import { isoDate } from './util';

const r2 = (n: number) => Math.round(n * 100) / 100;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Excel workbook: Workouts, Sets, Weeks, Exercises. SheetJS is lazy-loaded (offline-cached). */
export async function exportXlsx() {
  const XLSX = await import('xlsx');
  const [exAll, wAll, progs, tpls] = await Promise.all([db.exercises.toArray(), db.workouts.toArray(), db.programs.toArray(), db.templates.toArray()]);
  const progName = new Map(progs.map((p) => [p.id, p.name]));
  const tplProg = new Map(tpls.map((t) => [t.id, t.programId ?? 'goncharov']));
  const programOfWorkout = (w: (typeof wAll)[number]) =>
    progName.get(w.programId ?? (w.templateId ? tplProg.get(w.templateId) ?? '' : '')) ?? '';
  const exMap = new Map(exAll.map((e) => [e.id, e]));
  const workouts = wAll.filter((w) => !w.deleted && w.finishedAt).sort((a, b) => a.startedAt - b.startedAt);
  const name = (id: string) => exMap.get(id)?.name ?? id;

  const summary = workouts.map((w) => {
    const m = workoutMetrics(w, exMap);
    return {
      Date: isoDate(w.startedAt),
      Program: programOfWorkout(w),
      Workout: w.name,
      Phase: w.phase ?? '',
      'Cycle week': w.cycleWeek ?? '',
      'V, t': r2(m.V / 1000),
      'V, kg': Math.round(m.V),
      n: m.n,
      'I, kg': r2(m.I),
      't, min': Math.round(m.t),
      Sets: m.sets,
      'Bodyweight, kg': w.bodyweight,
      Notes: w.notes ?? '',
    };
  });

  const sets = workouts.flatMap((w) =>
    w.exercises.flatMap((we) => {
      const ex = exMap.get(we.exerciseId);
      return we.sets
        .filter((s) => s.done)
        .map((s, i) => {
          const load = setLoad(ex, s, w.bodyweight);
          const sides = ex?.perSide ? 2 : 1;
          return {
            Date: isoDate(w.startedAt),
            Workout: w.name,
            Exercise: name(we.exerciseId),
            'Switched from': we.originalExerciseId ? name(we.originalExerciseId) : '',
            Set: i + 1,
            'Weight, kg': s.weight,
            Reps: s.reps,
            'Per side': ex?.perSide ? 'yes' : '',
            'Load, kg': load,
            'Tonnage, kg': ex?.tonnage === 'none' ? 0 : r2(load * s.reps * sides),
            Time: s.at ? new Date(s.at).toLocaleTimeString() : '',
          };
        });
    }),
  );

  const weeks = weeklyMetrics(workouts, exMap).map((w, i, arr) => ({
    'Week of': w.week,
    Workouts: w.workouts,
    'V, t': r2(w.V / 1000),
    'ΔV, t': i ? r2((w.V - arr[i - 1].V) / 1000) : '',
    n: w.n,
    'I, kg': r2(w.I),
    't, min': Math.round(w.t),
  }));

  const exercises = exAll
    .filter((e) => !e.deleted)
    .map((e) => ({ Exercise: e.name, Tonnage: e.tonnage, 'Per side': e.perSide ? 'yes' : '', Notes: e.notes ?? '' }));

  const wb = XLSX.utils.book_new();
  const add = (rows: object[], title: string, widths: number[]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{}]);
    ws['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, title);
  };
  add(summary, 'Workouts', [11, 24, 32, 16, 10, 8, 8, 7, 8, 7, 6, 13, 30]);
  add(sets, 'Sets', [11, 32, 34, 24, 5, 10, 6, 8, 9, 11, 10]);
  add(weeks, 'Weeks', [11, 9, 8, 8, 7, 8, 7]);
  add(exercises, 'Exercises', [34, 11, 8, 50]);
  XLSX.writeFile(wb, `pump-king-${isoDate(Date.now())}.xlsx`, { compression: true });
}

export async function exportJson() {
  const snap = await snapshot();
  download(new Blob([JSON.stringify(snap, null, 1)], { type: 'application/json' }), `pump-king-backup-${isoDate(Date.now())}.json`);
}

export async function importJson(file: File) {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'pump-king') throw new Error('Not a Pump King backup file');
  const { pulled } = await applySnapshot(data);
  return pulled;
}
