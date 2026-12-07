import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import {
  db,
  removeExercise,
  removeTemplate,
  saveExercise,
  saveProgram,
  saveSettings,
  saveTemplate,
  useActiveProgram,
  useExerciseMap,
  useExercises,
  usePrograms,
  useTemplates,
} from '../db';
import { ExercisePicker } from '../components/ExercisePicker';
import { Empty, Icon, Sheet, Switch, go, toast } from '../components/ui';
import { describeSets, phaseAt } from '../lib/cycle';
import { fmtDate, fmtDuration, isoDate, uid, weekKey, WEEKDAYS } from '../lib/util';
import type { Exercise, Phase, Program as ProgramT, Template, TemplateExercise, TonnageMode } from '../types';

export default function Program({ route }: { route: string[] }) {
  if (route[0] === 't' && route[1]) return <TemplateEditor id={route[1]} />;
  if (route[0] === 'exercises') return <Library />;
  return <Overview selected={route[0] === 'p' ? route[1] : undefined} />;
}

const phaseSummary = (p: Phase) =>
  [
    p.weeks ? `${p.weeks} wk` : 'Until you switch',
    p.reps ? `${p.reps.min}–${p.reps.max} reps` : describeSets(p),
    p.effort,
    p.weightPct !== 100 ? `weights ${p.weightPct}%` : '',
  ]
    .filter(Boolean)
    .join(' · ');

function Overview({ selected }: { selected?: string }) {
  const programs = usePrograms();
  const active = useActiveProgram();
  const program = programs?.find((p) => p.id === selected) ?? active ?? undefined;
  const templates = useTemplates(program?.id ?? '-');
  const exMap = useExerciseMap();
  const [editPhase, setEditPhase] = useState<number | null>(null);
  const [restart, setRestart] = useState(false);
  const [editProgram, setEditProgram] = useState<ProgramT | null>(null);
  if (!programs || active === undefined || !program || !templates || !exMap) return null;
  const ps = phaseAt(program);
  const isActive = active?.id === program.id;

  const newTemplate = async () => {
    const t: Template = {
      id: uid(),
      programId: program.id,
      name: 'New workout',
      short: String.fromCharCode(65 + templates.length),
      focus: '',
      order: templates.length,
      weekdays: [],
      exercises: [],
      updatedAt: Date.now(),
    };
    await saveTemplate(t);
    go(`program/t/${t.id}`);
  };

  const newProgram = () =>
    setEditProgram({
      id: uid(),
      name: '',
      order: programs.length,
      phases: [{ id: uid(), name: 'Base', weeks: null, sets: { mode: 'delta', value: 0 }, weightPct: 100 }],
      anchors: [{ phaseIdx: 0, date: weekKey(Date.now()) }],
      loop: false,
      updatedAt: 0,
    });

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Program</h1>
        <button className="btn sm ghost" onClick={newProgram}>
          <Icon name="plus" size={16} /> Program
        </button>
      </div>

      {programs.length > 1 && (
        <div className="chips" role="tablist" aria-label="Programs">
          {programs.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={p.id === program.id}
              className={'chip' + (p.id === program.id ? ' on' : '')}
              onClick={() => go(`program/p/${p.id}`)}
            >
              {p.id === active?.id && <i className="dot" style={{ background: 'var(--accent)' }} />}
              {p.name}
            </button>
          ))}
        </div>
      )}

      <section className="card stack" style={{ gap: 10 }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            <h2>{program.name}</h2>
            {program.description && <div className="small muted" style={{ marginTop: 2 }}>{program.description}</div>}
          </div>
          <button className="icon-btn" aria-label="Program settings" onClick={() => setEditProgram(program)}>
            <Icon name="edit" size={18} />
          </button>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {isActive ? <span className="pill accent">Active</span> : null}
          {program.loop && <span className="pill">Repeats</span>}
          {program.totalWeeks && (
            <span className="pill">
              Week {Math.min(ps.cycleWeek, program.totalWeeks)} of {program.totalWeeks}
              {ps.finished ? ' · done' : ''}
            </span>
          )}
        </div>
        {!isActive && (
          <button
            className="btn primary block"
            onClick={async () => {
              await saveSettings({ activeProgramId: program.id });
              toast(`Now training: ${program.name}`);
            }}
          >
            Train this program
          </button>
        )}
      </section>

      <section>
        <div className="section-title">
          <h2>{program.loop ? 'Wave' : 'Cycle'}</h2>
          <button className="btn sm ghost" onClick={() => setRestart(true)}>
            Restart…
          </button>
        </div>
        <div className="list">
          {program.phases.map((p, i) => {
            const on = i === ps.phaseIdx;
            return (
              <div key={p.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <span className="dot" style={{ marginTop: 7, background: on ? 'var(--accent)' : i < ps.phaseIdx ? 'var(--ink-3)' : 'var(--line)' }} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>
                    {p.name}{' '}
                    {on && (
                      <span className="pill accent" style={{ marginLeft: 6 }}>
                        Now · wk {program.loop ? ps.cycleWeek : ps.weekInPhase}
                      </span>
                    )}
                  </div>
                  <div className="xs faint">{phaseSummary(p)}</div>
                  {on && ps.end && <div className="xs muted">Next phase from {fmtDate(ps.end)}</div>}
                </div>
                {!on && (
                  <button
                    className="btn sm"
                    onClick={async () => {
                      await saveProgram({ ...program, anchors: [...program.anchors, { phaseIdx: i, date: isoDate(new Date()) }] });
                      toast(`${p.name} starts today`);
                    }}
                  >
                    Start
                  </button>
                )}
                <button className="icon-btn" aria-label={`Edit ${p.name}`} onClick={() => setEditPhase(i)}>
                  <Icon name="edit" size={18} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="xs faint" style={{ margin: '8px 2px 0' }}>
          {program.loop
            ? 'Phases advance weekly and start over after the last one. Autofill uses your last workout of the same phase.'
            : 'Timed phases advance automatically. Open-ended ones hold until you press Start on the next phase — e.g. when signs of decline appear.'}
        </div>
      </section>

      <section>
        <div className="section-title">
          <h2>Workouts</h2>
          <button className="btn sm ghost" onClick={newTemplate}>
            <Icon name="plus" size={16} /> New
          </button>
        </div>
        <div className="list">
          {templates.map((t) => (
            <a key={t.id} className="list-item" href={`#/program/t/${t.id}`}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>
                  <span className="faint">{t.short}</span> {t.name}
                </div>
                <div className="xs faint">
                  {t.exercises.length} exercises · {t.exercises.reduce((a, e) => a + e.sets, 0)} sets ·{' '}
                  {t.weekdays.map((d) => WEEKDAYS[d]).join(', ') || 'unscheduled'}
                </div>
              </div>
              <Icon name="chevron" size={16} />
            </a>
          ))}
          {!templates.length && <div className="list-item faint small">No workouts yet.</div>}
        </div>
      </section>

      <a className="list list-item" href="#/program/exercises">
        <div className="grow">
          <div style={{ fontWeight: 600 }}>Exercise library</div>
          <div className="xs faint">Names, tonnage rules, weight steps</div>
        </div>
        <Icon name="chevron" size={16} />
      </a>

      {editPhase != null && <PhaseSheet program={program} idx={editPhase} onClose={() => setEditPhase(null)} />}
      {restart && <RestartSheet program={program} onClose={() => setRestart(false)} />}
      {editProgram && <ProgramSheet program={editProgram} onClose={() => setEditProgram(null)} />}
    </div>
  );
}

function ProgramSheet({ program, onClose }: { program: ProgramT; onClose: () => void }) {
  const [p, setP] = useState(program);
  const isNew = !program.name;
  return (
    <Sheet title={isNew ? 'New program' : 'Program settings'} onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Name</span>
          <input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea className="input" value={p.description ?? ''} onChange={(e) => setP({ ...p, description: e.target.value || undefined })} />
        </label>
        <label className="field">
          <span>Planned length, weeks (empty = no end)</span>
          <input
            className="input"
            type="number"
            inputMode="numeric"
            value={p.totalWeeks ?? ''}
            onChange={(e) => setP({ ...p, totalWeeks: e.target.value ? Math.max(1, +e.target.value) : undefined })}
          />
        </label>
        <div className="list-item" style={{ padding: 0 }}>
          <div className="grow">
            <div className="small" style={{ fontWeight: 550 }}>Repeat phases</div>
            <div className="xs faint">Start over after the last phase (wave periodization)</div>
          </div>
          <Switch label="Repeat phases" checked={p.loop} onChange={(v) => setP({ ...p, loop: v })} />
        </div>
        <div className="list-item" style={{ padding: 0 }}>
          <div className="grow">
            <div className="small" style={{ fontWeight: 550 }}>Autofill by phase</div>
            <div className="xs faint">Weights from your last workout of the same phase</div>
          </div>
          <Switch label="Autofill by phase" checked={!!p.wave} onChange={(v) => setP({ ...p, wave: v || undefined })} />
        </div>
        <button
          className="btn primary block"
          disabled={!p.name.trim()}
          onClick={async () => {
            await saveProgram({ ...p, name: p.name.trim() });
            if (isNew) go(`program/p/${p.id}`);
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}

function RestartSheet({ program, onClose }: { program: ProgramT; onClose: () => void }) {
  const [date, setDate] = useState(weekKey(Date.now()));
  const [phase, setPhase] = useState(0);
  return (
    <Sheet title="Restart cycle" onClose={onClose}>
      <div className="stack">
        <div className="small muted">Clears the phase history and starts again from the chosen phase and date. Workouts are kept.</div>
        <label className="field">
          <span>Start date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>From phase</span>
          <select className="input" value={phase} onChange={(e) => setPhase(+e.target.value)}>
            {program.phases.map((p, i) => (
              <option key={p.id} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="btn primary block"
          onClick={async () => {
            await saveProgram({ ...program, anchors: [{ phaseIdx: phase, date }] });
            onClose();
          }}
        >
          Restart
        </button>
      </div>
    </Sheet>
  );
}

function PhaseSheet({ program, idx, onClose }: { program: ProgramT; idx: number; onClose: () => void }) {
  const [p, setP] = useState<Phase>(program.phases[idx]);
  const [pattern, setPattern] = useState(p.sets.mode === 'pattern' ? p.sets.values.join(';') : '4;5;4;5;5;4');
  const save = async () => {
    const phases = [...program.phases];
    const sets =
      p.sets.mode === 'pattern'
        ? { mode: 'pattern' as const, values: pattern.split(/[;, ]+/).map(Number).filter((n) => n > 0) }
        : p.sets;
    const reps = p.reps && p.reps.min > 0 ? { min: p.reps.min, max: Math.max(p.reps.min, p.reps.max) } : undefined;
    phases[idx] = { ...p, sets, reps };
    await saveProgram({ ...program, phases });
    onClose();
  };
  const val = p.sets.mode === 'pattern' ? 0 : p.sets.value;
  const setReps = (k: 'min' | 'max', v: string) => {
    const n = Math.max(0, Math.round(+v || 0));
    const cur = p.reps ?? { min: 0, max: 0 };
    setP({ ...p, reps: n || (k === 'min' ? cur.max : cur.min) ? { ...cur, [k]: n } : undefined });
  };
  return (
    <Sheet title={`Edit ${program.phases[idx].name}`} onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Name</span>
          <input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Weeks (empty = open-ended)</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              value={p.weeks ?? ''}
              onChange={(e) => setP({ ...p, weeks: e.target.value ? Math.max(1, +e.target.value) : null })}
            />
          </label>
          <label className="field">
            <span>Weight suggestion, %</span>
            <input className="input" type="number" inputMode="decimal" value={p.weightPct} onChange={(e) => setP({ ...p, weightPct: +e.target.value || 100 })} />
          </label>
        </div>
        <div className="grid-2">
          <label className="field">
            <span>Reps min (all exercises)</span>
            <input className="input" type="number" inputMode="numeric" placeholder="per exercise" value={p.reps?.min || ''} onChange={(e) => setReps('min', e.target.value)} />
          </label>
          <label className="field">
            <span>Reps max</span>
            <input className="input" type="number" inputMode="numeric" placeholder="per exercise" value={p.reps?.max || ''} onChange={(e) => setReps('max', e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Effort</span>
          <input className="input" placeholder="e.g. 1–2 reps in reserve, to failure" value={p.effort ?? ''} onChange={(e) => setP({ ...p, effort: e.target.value || undefined })} />
        </label>
        <label className="field">
          <span>Sets rule</span>
          <select
            className="input"
            value={p.sets.mode}
            onChange={(e) => {
              const mode = e.target.value as Phase['sets']['mode'];
              setP({ ...p, sets: mode === 'pattern' ? { mode, values: [] } : { mode, value: mode === 'fixed' ? 3 : 0 } });
            }}
          >
            <option value="delta">Add / remove sets vs program</option>
            <option value="fixed">Fixed number of sets</option>
            <option value="pattern">Weekly pattern (at 5-set level)</option>
          </select>
        </label>
        {p.sets.mode === 'pattern' ? (
          <label className="field">
            <span>Sets per week, repeating (e.g. 4;5;4;5;5;4)</span>
            <input className="input" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          </label>
        ) : (
          <label className="field">
            <span>{p.sets.mode === 'delta' ? 'Sets to add (negative = drop), e.g. −2 → 5 becomes 3' : 'Sets per exercise'}</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              value={val}
              onChange={(e) => setP({ ...p, sets: { mode: p.sets.mode as 'delta' | 'fixed', value: +e.target.value || 0 } })}
            />
          </label>
        )}
        <label className="field">
          <span>Hint</span>
          <textarea className="input" value={p.hint ?? ''} onChange={(e) => setP({ ...p, hint: e.target.value })} />
        </label>
        <button className="btn primary block" onClick={save}>
          Save phase
        </button>
      </div>
    </Sheet>
  );
}

// ---------------- Template editor ----------------
function TemplateEditor({ id }: { id: string }) {
  const t = useLiveQuery(() => db.templates.get(id), [id]);
  const exMap = useExerciseMap();
  const [edit, setEdit] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  if (t === undefined || !exMap) return null;
  if (!t || t.deleted) return <Empty icon="program">Workout not found.</Empty>;

  const save = (patch: Partial<Template>) => saveTemplate({ ...t, ...patch });
  const move = (i: number, d: number) => {
    const ex = [...t.exercises];
    const [x] = ex.splice(i, 1);
    ex.splice(i + d, 0, x);
    save({ exercises: ex });
  };

  return (
    <div className="stack-lg">
      <div>
        <button className="icon-btn" onClick={() => go(`program/p/${t.programId ?? 'goncharov'}`)} aria-label="Back" style={{ marginLeft: -10 }}>
          <Icon name="back" />
        </button>
      </div>
      <div className="stack">
        <div className="grid-2" style={{ gridTemplateColumns: '1fr 3fr' }}>
          <label className="field">
            <span>Label</span>
            <input className="input" defaultValue={t.short} onBlur={(e) => save({ short: e.target.value })} />
          </label>
          <label className="field">
            <span>Name</span>
            <input className="input" defaultValue={t.name} onBlur={(e) => save({ name: e.target.value })} />
          </label>
        </div>
        <div className="field">
          <span>Scheduled days</span>
          <div className="chips">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                key={d}
                className={'chip' + (t.weekdays.includes(d) ? ' on' : '')}
                aria-pressed={t.weekdays.includes(d)}
                onClick={() => save({ weekdays: t.weekdays.includes(d) ? t.weekdays.filter((x) => x !== d) : [...t.weekdays, d].sort() })}
              >
                {WEEKDAYS[d]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section>
        <div className="section-title">
          <h2>Exercises</h2>
          {(t.programId ?? 'goncharov') === 'goncharov' && <span className="xs faint">sets at the full 5-set level</span>}
        </div>
        <div className="list drag-list">
          {t.exercises.map((te, i) => (
            <div key={te.id} className="list-item">
              <button className="grow" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => setEdit(i)}>
                <div style={{ fontWeight: 600 }}>
                  <span className="faint num">{i + 1}.</span> {exMap.get(te.exerciseId)?.name ?? '—'}
                </div>
                <div className="xs faint num">
                  {te.sets} × {te.isMax ? 'max' : te.repsMin === te.repsMax ? te.repsMax : `${te.repsMin}–${te.repsMax}`} · rest {fmtDuration(te.restSec * 1000)}
                  {te.alternatives.length ? ` · ${te.alternatives.length} alt.` : ''}
                </div>
                {te.variants &&
                  [...new Set(Object.values(te.variants))].map((v) => (
                    <div key={v} className="xs muted">
                      ↺ {exMap.get(v)?.name} in {Object.keys(te.variants!).filter((k) => te.variants![k] === v).map((k) => k[0].toUpperCase() + k.slice(1)).join(', ')} weeks
                    </div>
                  ))}
              </button>
              <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                <Icon name="up" size={18} />
              </button>
              <button className="icon-btn" aria-label="Move down" disabled={i === t.exercises.length - 1} onClick={() => move(i, 1)}>
                <Icon name="down" size={18} />
              </button>
            </div>
          ))}
        </div>
        <button className="btn block" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
      </section>

      <button
        className="btn ghost danger block"
        onClick={async () => {
          if (!confirm(`Delete “${t.name}”? Past workouts are kept.`)) return;
          await removeTemplate(t.id);
          go('program');
        }}
      >
        <Icon name="trash" size={18} /> Delete workout scheme
      </button>

      {adding && (
        <ExercisePicker
          title="Add exercise"
          onClose={() => setAdding(false)}
          onPick={(e) => {
            const te: TemplateExercise = { id: uid(), exerciseId: e.id, sets: 5, repsMin: 10, repsMax: 10, restSec: 90, alternatives: [] };
            save({ exercises: [...t.exercises, te] });
            setAdding(false);
            setEdit(t.exercises.length);
          }}
        />
      )}
      {edit != null && t.exercises[edit] && (
        <TemplateExerciseSheet
          te={t.exercises[edit]}
          exMap={exMap}
          onClose={() => setEdit(null)}
          onSave={(te) => {
            const ex = [...t.exercises];
            ex[edit] = te;
            save({ exercises: ex });
            setEdit(null);
          }}
          onRemove={() => {
            save({ exercises: t.exercises.filter((_, k) => k !== edit) });
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

function TemplateExerciseSheet({
  te: initial,
  exMap,
  onSave,
  onRemove,
  onClose,
}: {
  te: TemplateExercise;
  exMap: Map<string, Exercise>;
  onSave: (te: TemplateExercise) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [te, setTe] = useState(initial);
  const [pick, setPick] = useState<'main' | 'alt' | null>(null);
  const n = (v: string, min = 0) => Math.max(min, Math.round(+v || 0));

  if (pick)
    return (
      <ExercisePicker
        title={pick === 'main' ? 'Change exercise' : 'Add alternative'}
        exclude={te.exerciseId}
        onClose={() => setPick(null)}
        onPick={(e) => {
          setTe(pick === 'main' ? { ...te, exerciseId: e.id } : { ...te, alternatives: [...new Set([...te.alternatives, e.id])] });
          setPick(null);
        }}
      />
    );

  return (
    <Sheet title={exMap.get(te.exerciseId)?.name} onClose={onClose}>
      <div className="stack">
        <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => setPick('main')}>
          <Icon name="swap" size={16} /> Change exercise
        </button>
        <div className="grid-3">
          <label className="field">
            <span>Sets</span>
            <input className="input" type="number" inputMode="numeric" value={te.sets} onChange={(e) => setTe({ ...te, sets: n(e.target.value, 1) })} />
          </label>
          <label className="field">
            <span>Reps min</span>
            <input className="input" type="number" inputMode="numeric" value={te.repsMin} disabled={te.isMax} onChange={(e) => setTe({ ...te, repsMin: n(e.target.value, 1) })} />
          </label>
          <label className="field">
            <span>Reps max</span>
            <input className="input" type="number" inputMode="numeric" value={te.repsMax} disabled={te.isMax} onChange={(e) => setTe({ ...te, repsMax: n(e.target.value, 1) })} />
          </label>
        </div>
        <div className="grid-2">
          <label className="field">
            <span>Rest, sec</span>
            <input className="input" type="number" inputMode="numeric" value={te.restSec} onChange={(e) => setTe({ ...te, restSec: n(e.target.value) })} />
          </label>
          <div className="field">
            <span>Reps “max”</span>
            <div className="row" style={{ minHeight: 44 }}>
              <Switch label="As many reps as possible" checked={!!te.isMax} onChange={(v) => setTe({ ...te, isMax: v || undefined })} />
            </div>
          </div>
        </div>
        <label className="field">
          <span>Note</span>
          <input className="input" value={te.note ?? ''} onChange={(e) => setTe({ ...te, note: e.target.value || undefined })} />
        </label>
        <div className="field">
          <span>Alternatives (offered first when switching)</span>
          <div className="chips">
            {te.alternatives.map((id) => (
              <button key={id} className="chip" onClick={() => setTe({ ...te, alternatives: te.alternatives.filter((x) => x !== id) })}>
                {exMap.get(id)?.name} <Icon name="x" size={14} />
              </button>
            ))}
            <button className="chip" onClick={() => setPick('alt')}>
              <Icon name="plus" size={14} /> Add
            </button>
          </div>
        </div>
        <button className="btn primary block" onClick={() => onSave({ ...te, repsMax: Math.max(te.repsMin, te.repsMax) })}>
          Save
        </button>
        <button className="btn ghost danger block" onClick={onRemove}>
          Remove from workout
        </button>
      </div>
    </Sheet>
  );
}

// ---------------- Library ----------------
function Library() {
  const exercises = useExercises();
  const [edit, setEdit] = useState<Exercise | null>(null);
  if (!exercises) return null;
  return (
    <div className="stack-lg">
      <div>
        <button className="icon-btn" onClick={() => go('program')} aria-label="Back" style={{ marginLeft: -10 }}>
          <Icon name="back" />
        </button>
        <div className="page-head" style={{ marginTop: 0 }}>
          <h1>Exercises</h1>
          <button
            className="btn sm"
            onClick={() => setEdit({ id: uid(), name: '', tonnage: 'weight', perSide: false, step: 2.5, updatedAt: 0 })}
          >
            <Icon name="plus" size={16} /> New
          </button>
        </div>
      </div>
      <div className="list">
        {exercises.map((e) => (
          <button key={e.id} className="list-item" onClick={() => setEdit(e)}>
            <div className="grow">
              <div style={{ fontWeight: 550 }}>{e.name}</div>
              <div className="xs faint">
                {e.tonnage === 'none' ? 'Not in tonnage' : e.tonnage === 'bodyweight' ? 'Bodyweight + added' : 'Weighted'}
                {e.perSide ? ' · per side' : ''} · step {e.step} kg
              </div>
            </div>
            <Icon name="chevron" size={16} />
          </button>
        ))}
      </div>
      {edit && <ExerciseSheet ex={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ExerciseSheet({ ex: initial, onClose }: { ex: Exercise; onClose: () => void }) {
  const [e, setE] = useState(initial);
  const isNew = !initial.name;
  return (
    <Sheet title={isNew ? 'New exercise' : 'Edit exercise'} onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Name</span>
          <input className="input" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} />
        </label>
        <label className="field">
          <span>Tonnage</span>
          <select className="input" value={e.tonnage} onChange={(x) => setE({ ...e, tonnage: x.target.value as TonnageMode })}>
            <option value="weight">Weight × reps</option>
            <option value="bodyweight">(Bodyweight + added) × reps</option>
            <option value="none">Not counted (abs, calves)</option>
          </select>
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Weight step, kg</span>
            <input className="input" type="number" inputMode="decimal" value={e.step} onChange={(x) => setE({ ...e, step: Math.max(0.25, +x.target.value || 2.5) })} />
          </label>
          <div className="field">
            <span>Reps per side (×2)</span>
            <div className="row" style={{ minHeight: 44 }}>
              <Switch label="Reps per side" checked={e.perSide} onChange={(v) => setE({ ...e, perSide: v })} />
            </div>
          </div>
        </div>
        <label className="field">
          <span>Technique notes</span>
          <textarea className="input" value={e.notes ?? ''} onChange={(x) => setE({ ...e, notes: x.target.value || undefined })} />
        </label>
        <button
          className="btn primary block"
          disabled={!e.name.trim()}
          onClick={async () => {
            await saveExercise({ ...e, name: e.name.trim() });
            onClose();
          }}
        >
          Save
        </button>
        {!isNew && (
          <button
            className="btn ghost danger block"
            onClick={async () => {
              if (!confirm(`Delete “${e.name}”? History keeps its name.`)) return;
              await removeExercise(e.id);
              onClose();
            }}
          >
            Delete exercise
          </button>
        )}
      </div>
    </Sheet>
  );
}
