import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { db, mutateWorkout, programOf, removeWorkout, useActiveProgram, useSettings, useExerciseMap, usePrograms, useTemplates, useWorkouts } from '../db';
import { ExercisePicker } from '../components/ExercisePicker';
import { Icon, Sheet, Stepper, go, toast } from '../components/ui';
import { phaseAt, repsLabel } from '../lib/cycle';
import { exerciseMetrics, workoutMetrics } from '../lib/metrics';
import { lastPerformance, newWorkoutExercise, propagate, swapExercise } from '../lib/workout';
import { fmtDate, fmtDuration, num, tons, uid } from '../lib/util';
import type { Exercise, Workout, WorkoutExercise } from '../types';

// ---------- rest timer ----------
interface Rest {
  endsAt: number;
  total: number;
}
const REST_KEY = 'pk-rest';
const loadRest = (): Rest | null => {
  try {
    const r = JSON.parse(sessionStorage.getItem(REST_KEY) ?? 'null');
    return r && r.endsAt > Date.now() - 60_000 ? r : null;
  } catch {
    return null;
  }
};
const storeRest = (r: Rest | null) => {
  try {
    sessionStorage.setItem(REST_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
};

function RestTimer({ rest, onChange }: { rest: Rest; onChange: (r: Rest | null) => void }) {
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = rest.endsAt - now;
  useEffect(() => {
    if (left <= 0 && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [left]);
  const pct = Math.max(0, Math.min(100, (left / rest.total) * 100));
  return (
    <div className={'rest' + (left <= 0 ? ' over' : '')} role="timer" aria-live="off">
      <span className="time">{left > 0 ? fmtDuration(left + 999) : '+' + fmtDuration(-left)}</span>
      <span className="bar">
        <i style={{ width: `${pct}%` }} />
      </span>
      <button onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15_000 })}>−15</button>
      <button onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15_000, total: rest.total + 15_000 })}>+15</button>
      <button onClick={() => onChange(null)} aria-label="Stop rest timer">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

// ---------- screen ----------
export default function WorkoutScreen({ id }: { id: string }) {
  const w = useLiveQuery(() => db.workouts.get(id), [id]);
  const exMap = useExerciseMap();
  const history = useWorkouts();
  const settings = useSettings();
  const programs = usePrograms();
  const activeProgram = useActiveProgram();
  const templates = useTemplates();
  const [picker, setPicker] = useState<{ mode: 'swap'; idx: number } | { mode: 'add' } | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [rest, setRestState] = useState<Rest | null>(loadRest);
  const [, tick] = useState(0);
  const setRest = (r: Rest | null) => {
    setRestState(r);
    storeRest(r);
  };

  useEffect(() => {
    if (!w || w.finishedAt) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [w]);

  if (w === undefined || !settings || !exMap || !history || !programs || activeProgram === undefined || !templates) return null;
  if (!w || w.deleted)
    return (
      <div className="empty">
        Workout not found. <a href="#/">Back to Today</a>
      </div>
    );

  const live = !w.finishedAt;
  const template = templates.find((t) => t.id === w.templateId);
  const program =
    programs.find((p) => p.id === (w.programId ?? (template ? programOf(template) : undefined))) ?? activeProgram ?? programs[0];
  const ps = program ? phaseAt(program, new Date(w.startedAt)) : null;
  const phase = ps?.phase ?? { id: 'none', name: w.phase ?? '', weeks: null, sets: { mode: 'delta' as const, value: 0 }, weightPct: 100 };
  const fill = { excludeId: w.id, wave: program?.wave };
  const m = workoutMetrics(w, exMap);

  const update = (fn: (w: Workout) => Workout) => mutateWorkout(w.id, fn);
  const updateEx = (i: number, fn: (we: WorkoutExercise) => WorkoutExercise | WorkoutExercise[]) =>
    update((x) => {
      const r = fn(x.exercises[i]);
      x.exercises.splice(i, 1, ...(Array.isArray(r) ? r : [r]));
      return x;
    });

  const toggleSet = (i: number, j: number) => {
    const we = w.exercises[i];
    const s = we.sets[j];
    const done = !s.done;
    updateEx(i, (we) => {
      we.sets[j] = { ...we.sets[j], done, at: done ? Date.now() : undefined };
      return done ? propagate(we, j) : we;
    });
    if (done && live && settings.autoRestTimer && we.restSec > 0) {
      const lastSet = j === we.sets.length - 1;
      setRest({ endsAt: Date.now() + we.restSec * 1000, total: we.restSec * 1000 });
      if (lastSet) navigator.vibrate?.(30);
    }
  };

  const finish = async () => {
    const anyDone = w.exercises.some((e) => e.sets.some((s) => s.done));
    if (!anyDone) {
      await removeWorkout(w.id);
      toast('Empty workout discarded');
      go('');
      return;
    }
    // Drop pending sets so tonnage and history reflect what was actually done.
    await update((x) => ({
      ...x,
      finishedAt: Date.now(),
      exercises: x.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length),
    }));
    setRest(null);
    go(`history/${w.id}`);
  };

  const prevFor = (exId: string) => lastPerformance(exId, history, w.id);
  const allDone = w.exercises.length > 0 && w.exercises.every((e) => e.sets.every((s) => s.done));

  return (
    <div>
      <div className="wk-head">
        <div className="row between">
          <button className="icon-btn" onClick={() => go(live ? '' : `history/${w.id}`)} aria-label="Back" style={{ marginLeft: -10 }}>
            <Icon name="back" />
          </button>
          <div className="grow" style={{ textAlign: 'center' }}>
            <div className="ellipsis" style={{ fontWeight: 650 }}>
              {w.name}
            </div>
            <div className="xs faint">
              {live ? fmtDuration(Date.now() - w.startedAt) : `Editing · ${fmtDate(w.startedAt)}`} · {w.phase}
              {ps && ps.phase.name === w.phase && ps.phase.effort ? ` · ${ps.phase.effort}` : ''}
            </div>
          </div>
          {live ? (
            <button className={'btn sm ' + (allDone ? 'accent' : 'primary')} onClick={() => setFinishing(true)}>
              Finish
            </button>
          ) : (
            <button className="btn sm primary" onClick={() => go(`history/${w.id}`)}>
              Done
            </button>
          )}
        </div>
        <div className="wk-live" style={{ justifyContent: 'center', marginTop: 6 }}>
          <span>
            V <b>{tons(m.V)}</b> t
          </span>
          <span>
            n <b>{m.n}</b>
          </span>
          <span>
            I <b>{num(m.I)}</b> kg
          </span>
          <span>
            t <b>{Math.round(m.t)}</b> min
          </span>
        </div>
      </div>

      <div className="stack" style={{ paddingBottom: rest && live ? 72 : 0 }}>
        {w.exercises.map((we, i) => {
          const ex = exMap.get(we.exerciseId);
          const em = exerciseMetrics(w, i, exMap);
          const prev = prevFor(we.exerciseId);
          const complete = we.sets.length > 0 && we.sets.every((s) => s.done);
          const reps = repsLabel(we);
          const cardio = ex?.unit === 'min';
          return (
            <section key={we.id} className={'ex-card' + (complete && live ? ' complete' : '')}>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div className="grow">
                  <div className="ex-title">{ex?.name ?? 'Unknown exercise'}</div>
                  {we.originalExerciseId && <div className="swapped">↺ instead of {exMap.get(we.originalExerciseId)?.name}</div>}
                  <div className="ex-meta" style={{ marginTop: 2 }}>
                    {cardio ? (
                      <>Cardio · {we.repsMax} min</>
                    ) : (
                      <>
                        {we.sets.length} × {reps}
                        {ex?.perSide ? ' per side' : ''} · rest {fmtDuration(we.restSec * 1000)}
                      </>
                    )}
                    {prev && !cardio && (
                      <>
                        {' '}
                        · last {fmtDate(prev.workout.startedAt)}: {prev.sets.map((s) => `${num(s.weight)}×${s.reps}`).slice(0, 3).join(', ')}
                        {prev.sets.length > 3 ? '…' : ''}
                      </>
                    )}
                  </div>
                  {we.note && <div className="xs muted" style={{ marginTop: 4 }}>{we.note}</div>}
                </div>
                <button className="icon-btn" aria-label="Swap exercise" onClick={() => setPicker({ mode: 'swap', idx: i })}>
                  <Icon name="swap" />
                </button>
                <button className="icon-btn" aria-label="Exercise options" onClick={() => setMenu(i)} style={{ marginRight: -8 }}>
                  <Icon name="more" />
                </button>
              </div>

              <div className="set-grid">
                {we.sets.map((s, j) => (
                  <div key={s.id} className={'set-row' + (s.done ? ' done' : '')}>
                    <span className="idx">{j + 1}</span>
                    {cardio ? (
                      <div style={{ gridColumn: '2 / 4' }}>
                        <Stepper
                          label={`Set ${j + 1} minutes`}
                          value={s.reps}
                          step={1}
                          unit="min"
                          onChange={(v) =>
                            updateEx(i, (we) => {
                              we.sets[j] = { ...we.sets[j], reps: Math.round(v), touched: true };
                              return we;
                            })
                          }
                        />
                      </div>
                    ) : (
                      <>
                        <Stepper
                          label={`Set ${j + 1} weight`}
                          value={s.weight}
                          step={ex?.step ?? 2.5}
                          unit={ex?.tonnage === 'bodyweight' ? '+kg' : 'kg'}
                          onChange={(v) =>
                            updateEx(i, (we) => {
                              we.sets[j] = { ...we.sets[j], weight: v, touched: true };
                              // Editing a done set re-feeds the untouched pending sets below it.
                              return we.sets[j].done ? propagate(we, j) : we;
                            })
                          }
                        />
                        <Stepper
                          label={`Set ${j + 1} reps`}
                          value={s.reps}
                          step={1}
                          onChange={(v) =>
                            updateEx(i, (we) => {
                              we.sets[j] = { ...we.sets[j], reps: Math.round(v), touched: true };
                              return we;
                            })
                          }
                        />
                      </>
                    )}
                    <button className={'check' + (s.done ? ' on' : '')} aria-label={s.done ? `Undo set ${j + 1}` : `Complete set ${j + 1}`} aria-pressed={s.done} onClick={() => toggleSet(i, j)}>
                      <Icon name="check" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="ex-foot">
                <div className="row" style={{ gap: 4 }}>
                  <button
                    className="btn sm ghost"
                    onClick={() =>
                      updateEx(i, (we) => {
                        const last = we.sets[we.sets.length - 1];
                        we.sets.push({ id: uid(), weight: last?.weight ?? 0, reps: last?.reps ?? we.repsMax, done: false });
                        return we;
                      })
                    }
                  >
                    <Icon name="plus" size={16} /> Set
                  </button>
                  {we.sets.length > 0 && !we.sets[we.sets.length - 1].done && (
                    <button
                      className="btn sm ghost"
                      onClick={() =>
                        updateEx(i, (we) => {
                          we.sets.pop();
                          return we;
                        })
                      }
                    >
                      <Icon name="minus" size={16} /> Set
                    </button>
                  )}
                </div>
                <span className="xs faint num">
                  {ex?.tonnage === 'none' ? 'not in V' : `${num(em.V, 0)} kg · I ${num(em.I)}`}
                </span>
              </div>
            </section>
          );
        })}

        <button className="btn block" onClick={() => setPicker({ mode: 'add' })}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
        {live && (
          <button className="btn block ghost danger" onClick={async () => {
            if (!confirm('Discard this workout? Logged sets will be lost.')) return;
            await removeWorkout(w.id);
            setRest(null);
            go('');
          }}>
            Discard workout
          </button>
        )}
      </div>

      {rest && live && <RestTimer rest={rest} onChange={setRest} />}

      {picker && (
        <ExercisePicker
          title={picker.mode === 'swap' ? 'Switch exercise' : 'Add exercise'}
          exclude={picker.mode === 'swap' ? w.exercises[picker.idx].exerciseId : undefined}
          suggested={
            picker.mode === 'swap'
              ? [
                  ...(template?.exercises.find((te) => te.id === w.exercises[picker.idx].templateExerciseId)?.alternatives ?? []),
                  ...(w.exercises[picker.idx].originalExerciseId ? [w.exercises[picker.idx].originalExerciseId!] : []),
                ]
              : []
          }
          onClose={() => setPicker(null)}
          onPick={(ex: Exercise) => {
            if (picker.mode === 'swap') {
              updateEx(picker.idx, (we) => swapExercise(we, ex, history, phase, fill));
              toast(`Switched to ${ex.name}`);
            } else {
              const sets = Math.max(1, w.exercises[w.exercises.length - 1]?.sets.length ?? 3);
              update((x) => ({ ...x, exercises: [...x.exercises, newWorkoutExercise(ex, sets, history, phase, fill)] }));
            }
            setPicker(null);
          }}
        />
      )}

      {menu != null && w.exercises[menu] && (
        <Sheet title={exMap.get(w.exercises[menu].exerciseId)?.name} onClose={() => setMenu(null)}>
          <div className="stack">
            <div className="grid-2">
              <label className="field">
                <span>Rest, sec</span>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  defaultValue={w.exercises[menu].restSec}
                  onBlur={(e) => updateEx(menu, (we) => ({ ...we, restSec: Math.max(0, +e.target.value || 0) }))}
                />
              </label>
              <label className="field">
                <span>Target reps</span>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  defaultValue={w.exercises[menu].repsMax}
                  onBlur={(e) => updateEx(menu, (we) => ({ ...we, repsMax: Math.max(1, +e.target.value || 1), repsMin: Math.min(we.repsMin, Math.max(1, +e.target.value || 1)) }))}
                />
              </label>
            </div>
            <div className="list">
              <button className="list-item" disabled={menu === 0} onClick={() => {
                update((x) => {
                  const [e] = x.exercises.splice(menu, 1);
                  x.exercises.splice(menu - 1, 0, e);
                  return x;
                });
                setMenu(null);
              }}>
                <Icon name="up" size={18} /> Move up
              </button>
              <button className="list-item" disabled={menu === w.exercises.length - 1} onClick={() => {
                update((x) => {
                  const [e] = x.exercises.splice(menu, 1);
                  x.exercises.splice(menu + 1, 0, e);
                  return x;
                });
                setMenu(null);
              }}>
                <Icon name="down" size={18} /> Move down
              </button>
              <button className="list-item" onClick={() => { setPicker({ mode: 'swap', idx: menu }); setMenu(null); }}>
                <Icon name="swap" size={18} /> Switch exercise
              </button>
              <button className="list-item" style={{ color: 'var(--danger)' }} onClick={() => {
                update((x) => ({ ...x, exercises: x.exercises.filter((_, k) => k !== menu) }));
                setMenu(null);
              }}>
                <Icon name="trash" size={18} /> Remove from workout
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {finishing && (
        <Sheet title="Finish workout?" onClose={() => setFinishing(false)}>
          <div className="stack">
            <div className="metric-strip">
              <div><b>{tons(m.V)}</b><span>V, t</span></div>
              <div><b>{m.n}</b><span>n</span></div>
              <div><b>{num(m.I)}</b><span>I, kg</span></div>
              <div><b>{Math.round(m.t)}</b><span>t, min</span></div>
            </div>
            {w.exercises.some((e) => e.sets.some((s) => !s.done)) && (
              <div className="small muted">
                {w.exercises.reduce((a, e) => a + e.sets.filter((s) => !s.done).length, 0)} unfinished sets will be dropped.
              </div>
            )}
            <label className="field">
              <span>Notes</span>
              <textarea className="input" defaultValue={w.notes} placeholder="How did it feel? Signs of decline?" onBlur={(e) => update((x) => ({ ...x, notes: e.target.value }))} />
            </label>
            <button className="btn primary lg block" onClick={finish}>
              <Icon name="flag" size={18} /> Finish & save
            </button>
            <button className="btn ghost block" onClick={() => setFinishing(false)}>
              Keep training
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
