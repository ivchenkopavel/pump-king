import { useLiveQuery } from 'dexie-react-hooks';
import { db, removeWorkout, useExerciseMap, useWorkouts } from '../db';
import { Delta, Empty, Icon, go, toast } from '../components/ui';
import { weekKey, fmtDate, fmtWeekday, num, tons, addDays, parseDate } from '../lib/util';
import { weeklyMetrics, workoutMetrics } from '../lib/metrics';

export default function History() {
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  if (!workouts || !exMap) return null;

  const weeks = weeklyMetrics(workouts, exMap).reverse();
  const byWeek = new Map<string, typeof workouts>();
  for (const w of workouts) {
    const k = weekKey(w.startedAt);
    byWeek.set(k, [...(byWeek.get(k) ?? []), w]);
  }

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>History</h1>
        <span className="faint small">{workouts.length} workouts</span>
      </div>
      {!workouts.length && <Empty icon="history">Finished workouts will appear here.</Empty>}
      {weeks.map((wk) => (
        <section key={wk.week}>
          <div className="section-title">
            <h2>
              {fmtDate(parseDate(wk.week))} – {fmtDate(addDays(parseDate(wk.week), 6))}
            </h2>
            <span className="small muted num">
              {tons(wk.V, 1)} t · I {num(wk.I)} kg
            </span>
          </div>
          <div className="list">
            {byWeek.get(wk.week)!.map((w) => {
              const m = workoutMetrics(w, exMap);
              return (
                <a key={w.id} className="list-item" href={`#/history/${w.id}`}>
                  <div className="grow">
                    <div className="ellipsis" style={{ fontWeight: 600 }}>
                      {w.name}
                    </div>
                    <div className="xs faint">
                      {fmtWeekday(w.startedAt)} · {w.phase} · {Math.round(m.t)} min
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="num" style={{ fontWeight: 650 }}>
                      {tons(m.V)} t
                    </div>
                    <div className="xs faint num">{m.sets} sets</div>
                  </div>
                  <Icon name="chevron" size={16} />
                </a>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function WorkoutDetail({ id }: { id: string }) {
  const w = useLiveQuery(() => db.workouts.get(id), [id]);
  const exMap = useExerciseMap();
  const all = useWorkouts();
  if (w === undefined || !exMap || !all) return null;
  if (!w || w.deleted) return <Empty icon="history">Workout not found.</Empty>;

  const m = workoutMetrics(w, exMap);
  const prev = all.find((x) => x.id !== w.id && x.startedAt < w.startedAt && (w.templateId ? x.templateId === w.templateId : true));
  const pm = prev ? workoutMetrics(prev, exMap) : null;

  return (
    <div className="stack-lg">
      <div>
        <button className="icon-btn" onClick={() => go('history')} aria-label="Back" style={{ marginLeft: -10 }}>
          <Icon name="back" />
        </button>
        <div className="eyebrow" style={{ marginTop: 4 }}>
          {new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </div>
        <h1 style={{ marginTop: 4 }}>{w.name}</h1>
        <div className="small muted">
          {w.phase} · cycle week {w.cycleWeek} · bodyweight {w.bodyweight} kg
        </div>
      </div>

      <section>
        <div className="hero-num">
          {tons(m.V)}
          <small>t</small>
        </div>
        {pm && (
          <div className="small muted" style={{ marginTop: 6 }}>
            <Delta value={(m.V - pm.V) / 1000} unit=" t" digits={2} /> vs {fmtDate(prev!.startedAt)}
          </div>
        )}
      </section>

      <div className="metric-strip">
        <div>
          <b>{tons(m.V)}</b>
          <span>V, t</span>
        </div>
        <div>
          <b>{m.n}</b>
          <span>n, lifts</span>
        </div>
        <div>
          <b>{num(m.I)}</b>
          <span>I, kg</span>
        </div>
        <div>
          <b>{Math.round(m.t)}</b>
          <span>t, min</span>
        </div>
      </div>
      {pm && (
        <div className="grid-3 small" style={{ marginTop: -12 }}>
          <span>
            n <Delta value={m.n - pm.n} digits={0} />
          </span>
          <span style={{ textAlign: 'center' }}>
            I <Delta value={m.I - pm.I} unit=" kg" />
          </span>
          <span style={{ textAlign: 'right' }}>
            t <Delta value={m.t - pm.t} unit=" min" digits={0} invert />
          </span>
        </div>
      )}

      <section className="list">
        {w.exercises.map((we, i) => {
          const ex = exMap.get(we.exerciseId);
          const em = m.byExercise[i];
          return (
            <div key={we.id} style={{ padding: '12px 16px' }}>
              <div className="row between" style={{ alignItems: 'baseline' }}>
                <div style={{ fontWeight: 600 }}>{ex?.name}</div>
                <div className="small num muted">{ex?.tonnage === 'none' ? '—' : `${num(em.V, 0)} kg`}</div>
              </div>
              {we.originalExerciseId && <div className="swapped">↺ instead of {exMap.get(we.originalExerciseId)?.name}</div>}
              <div className="small muted num" style={{ marginTop: 2 }}>
                {we.sets
                  .filter((s) => s.done)
                  .map((s) => `${ex?.tonnage === 'bodyweight' ? (s.weight ? `BW+${num(s.weight)}` : 'BW') : num(s.weight)}×${s.reps}`)
                  .join('  ·  ')}
              </div>
            </div>
          );
        })}
      </section>

      {w.notes && (
        <section className="card flat small" style={{ whiteSpace: 'pre-wrap' }}>
          {w.notes}
        </section>
      )}

      <div className="grid-2">
        <button className="btn" onClick={() => go(`workout/${w.id}`)}>
          <Icon name="edit" size={18} /> Edit
        </button>
        <button className="btn" onClick={() => go(`stats/compare/${[w.id, prev?.id].filter(Boolean).join(',')}`)}>
          <Icon name="stats" size={18} /> Compare
        </button>
      </div>
      <button
        className="btn ghost danger block"
        onClick={async () => {
          if (!confirm('Delete this workout? It will also be removed on synced devices.')) return;
          await removeWorkout(w.id);
          toast('Workout deleted');
          go('history');
        }}
      >
        <Icon name="trash" size={18} /> Delete workout
      </button>
    </div>
  );
}
