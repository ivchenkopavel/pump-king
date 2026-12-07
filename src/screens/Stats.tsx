import { useMemo, useState } from 'react';
import { programOf, useActiveProgram, useExerciseMap, useTemplates, useWorkouts } from '../db';
import { BarChart, GroupedHBars, LineChart, SERIES } from '../components/charts';
import { Delta, Empty, Segmented, go } from '../components/ui';
import { LEVELS, levelFor, weeklyMetrics, workoutMetrics, type ExMap } from '../lib/metrics';
import { addDays, fmtDate, num, parseDate, tons, weekKey } from '../lib/util';
import type { Template, Workout } from '../types';

type View = 'overview' | 'compare' | 'exercise';

export default function Stats({ view, ids }: { view?: string; ids?: string }) {
  const workouts = useWorkouts();
  const exMap = useExerciseMap();
  const templates = useTemplates();
  const v: View = view === 'compare' || view === 'exercise' ? view : 'overview';
  if (!workouts || !exMap || !templates) return null;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Stats</h1>
      </div>
      <Segmented<View>
        value={v}
        onChange={(x) => go(`stats/${x}`)}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'compare', label: 'Compare' },
          { value: 'exercise', label: 'Exercise' },
        ]}
      />
      {!workouts.length ? (
        <Empty icon="stats">Finish your first workout to see stats.</Empty>
      ) : v === 'overview' ? (
        <Overview workouts={workouts} exMap={exMap} templates={templates} />
      ) : v === 'compare' ? (
        <Compare workouts={workouts} exMap={exMap} initial={ids} />
      ) : (
        <ExerciseProgress workouts={workouts} exMap={exMap} initial={ids} />
      )}
    </div>
  );
}

/** Color = the workout's slot within its own program (fixed order), gray for unknown/free workouts. */
const templateColor = (templates: Template[], id?: string) => {
  const t = templates.find((x) => x.id === id);
  if (!t) return 'var(--ink-3)';
  const i = templates.filter((x) => programOf(x) === programOf(t)).indexOf(t);
  return i >= 0 && i < SERIES.length ? SERIES[i] : 'var(--ink-3)';
};

// ---------------- Overview ----------------
function Overview({ workouts, exMap, templates }: { workouts: Workout[]; exMap: ExMap; templates: Template[] }) {
  const [table, setTable] = useState(false);
  const active = useActiveProgram();
  const legend = templates.filter((t) => programOf(t) === (active?.id ?? programOf(templates[0] ?? {})));
  const weeks = useMemo(() => weeklyMetrics(workouts, exMap), [workouts, exMap]);
  const now = new Date();
  const cur = weeks.find((w) => w.week === weekKey(now));
  const prev = weeks.find((w) => w.week === weekKey(addDays(now, -7)));
  const lastFull = [...weeks].reverse().find((w) => w.week !== weekKey(now));
  const recent4 = weeks.filter((w) => w.week !== weekKey(now)).slice(-4);
  const avg4 = recent4.length ? recent4.reduce((a, w) => a + w.V, 0) / recent4.length : 0;
  // Weekly growth over the last 4 complete weeks, t/week (norm: +1–2 t).
  const growth = recent4.length > 1 ? (recent4[recent4.length - 1].V - recent4[0].V) / 1000 / (recent4.length - 1) : null;

  const shownWeeks = weeks.slice(-16);
  const recent = [...workouts].reverse().slice(-30);

  return (
    <div className="stack-lg">
      <div className="kpis">
        <div className="kpi">
          <span className="label">This week, V</span>
          <span className="value">
            {tons(cur?.V ?? 0, 1)}
            <small>t</small>
          </span>
          <span className="sub">{prev ? <><Delta value={((cur?.V ?? 0) - prev.V) / 1000} unit=" t" /> vs last</> : '—'}</span>
        </div>
        <div className="kpi">
          <span className="label">Avg week (4 wk)</span>
          <span className="value">
            {tons(avg4, 1)}
            <small>t</small>
          </span>
          <span className="sub">{lastFull ? levelFor(avg4 / 1000) : '—'}</span>
        </div>
        <div className="kpi">
          <span className="label">Weekly growth</span>
          <span className="value">
            {growth == null ? '—' : (growth > 0 ? '+' : '') + num(growth)}
            <small>t/wk</small>
          </span>
          <span className="sub">Norm +1–2 t/wk</span>
        </div>
        <div className="kpi">
          <span className="label">Intensity I</span>
          <span className="value">
            {num((cur ?? lastFull)?.I ?? 0)}
            <small>kg</small>
          </span>
          <span className="sub">{cur ? 'This week' : 'Last week'}</span>
        </div>
      </div>

      <section className="card">
        <div className="section-title">
          <h2>Tonnage by week</h2>
          <button className="btn sm ghost" onClick={() => setTable((t) => !t)}>
            {table ? 'Chart' : 'Table'}
          </button>
        </div>
        {table ? (
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>Week of</th>
                  <th>Wk</th>
                  <th>V, t</th>
                  <th>ΔV</th>
                  <th>n</th>
                  <th>I, kg</th>
                  <th>t, min</th>
                </tr>
              </thead>
              <tbody>
                {[...weeks].reverse().map((w, i, arr) => (
                  <tr key={w.week}>
                    <td>{fmtDate(parseDate(w.week))}</td>
                    <td>{w.workouts}</td>
                    <td>{tons(w.V)}</td>
                    <td>{arr[i + 1] ? <Delta value={(w.V - arr[i + 1].V) / 1000} /> : ''}</td>
                    <td>{w.n}</td>
                    <td>{num(w.I)}</td>
                    <td>{Math.round(w.t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <BarChart
              ariaLabel="Weekly tonnage in tonnes"
              fmt={(v) => String(v)}
              bands={LEVELS.map((l) => ({ from: l.V[0], to: l.V[1], label: l.name }))}
              data={shownWeeks.map((w, i) => ({
                key: w.week,
                label: fmtDate(parseDate(w.week), { day: 'numeric', month: 'numeric' }),
                value: w.V / 1000,
                color: SERIES[0],
                tip: (
                  <>
                    <div>
                      <b>Week of {fmtDate(parseDate(w.week))}</b>
                    </div>
                    <div className="t-row">
                      V <b>{tons(w.V)} t</b>
                    </div>
                    {i > 0 && (
                      <div className="t-row">
                        ΔV <b>{num((w.V - shownWeeks[i - 1].V) / 1000, 2)} t</b>
                      </div>
                    )}
                    <div className="t-row">
                      n · I <b>{w.n} · {num(w.I)} kg</b>
                    </div>
                    <div className="t-row">
                      Workouts <b>{w.workouts}</b>
                    </div>
                  </>
                ),
              }))}
            />
            <div className="xs faint" style={{ marginTop: 6 }}>
              Shaded bands: weekly volume levels from the book (intro 60–70 t, initial volume 90–120 t, intermediate 120–160 t).
            </div>
          </>
        )}
      </section>

      <section className="card">
        <div className="section-title">
          <h2>Tonnage by workout</h2>
          <span className="xs faint">last {recent.length}</span>
        </div>
        <BarChart
          ariaLabel="Tonnage per workout in tonnes"
          data={recent.map((w) => {
            const m = workoutMetrics(w, exMap);
            return {
              key: w.id,
              label: fmtDate(w.startedAt, { day: 'numeric', month: 'numeric' }),
              value: m.V / 1000,
              color: templateColor(templates, w.templateId),
              tip: (
                <>
                  <div>
                    <b>{fmtDate(w.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                  </div>
                  <div className="xs" style={{ opacity: 0.8 }}>
                    {w.name}
                  </div>
                  <div className="t-row">
                    V <b>{tons(m.V)} t</b>
                  </div>
                  <div className="t-row">
                    I · t <b>{num(m.I)} kg · {Math.round(m.t)} min</b>
                  </div>
                </>
              ),
            };
          })}
        />
        <div className="legend">
          {legend.slice(0, SERIES.length).map((t, i) => (
            <span key={t.id}>
              <i className="dot" style={{ background: SERIES[i] }} />
              {t.short} {t.name}
            </span>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="section-title">
          <h2>Intensity I by week</h2>
          <span className="xs faint">avg working weight, kg</span>
        </div>
        <LineChart
          ariaLabel="Weekly intensity in kilograms"
          labels={shownWeeks.map((w) => fmtDate(parseDate(w.week), { day: 'numeric', month: 'numeric' }))}
          series={[{ name: 'I, kg', color: SERIES[0], values: shownWeeks.map((w) => Math.round(w.I * 10) / 10) }]}
          tipFmt={(v) => `${num(v)} kg`}
          height={170}
        />
      </section>
    </div>
  );
}

// ---------------- Compare ----------------
type CmpMetric = 'V' | 'I' | 'n' | 'top';

function Compare({ workouts, exMap, initial }: { workouts: Workout[]; exMap: ExMap; initial?: string }) {
  const defaultIds = () => {
    const fromRoute = (initial ?? '').split(',').filter((id) => workouts.some((w) => w.id === id));
    if (fromRoute.length) return fromRoute;
    const latest = workouts[0];
    const same = workouts.find((w) => w.id !== latest.id && w.templateId === latest.templateId);
    return [latest.id, same?.id].filter(Boolean) as string[];
  };
  const [sel, setSel] = useState<string[]>(defaultIds);
  const [metric, setMetric] = useState<CmpMetric>('V');
  const [showAll, setShowAll] = useState(false);

  const toggle = (id: string) =>
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? [...s.slice(1), id] : [...s, id]));

  const chosen = sel.map((id) => workouts.find((w) => w.id === id)).filter((w): w is Workout => !!w);
  // Oldest first, so deltas read forward in time; colors follow selection slot.
  const ordered = [...chosen].sort((a, b) => a.startedAt - b.startedAt);
  const colorOf = (id: string) => SERIES[sel.indexOf(id)] ?? 'var(--ink-3)';
  const metrics = ordered.map((w) => workoutMetrics(w, exMap));

  const exIds: string[] = [];
  for (const w of ordered) for (const e of w.exercises) if (!exIds.includes(e.exerciseId)) exIds.push(e.exerciseId);

  const pick = (wi: number, exId: string): number | null => {
    const list = metrics[wi].byExercise.filter((e) => e.exerciseId === exId);
    if (!list.length) return null;
    if (metric === 'V') return list.reduce((a, e) => a + e.V, 0);
    if (metric === 'n') return list.reduce((a, e) => a + e.n, 0);
    if (metric === 'top') return Math.max(...list.map((e) => e.topWeight));
    const V = list.reduce((a, e) => a + e.V, 0);
    const n = list.reduce((a, e) => a + e.n, 0);
    return n ? V / n : list[0].topWeight;
  };

  const options = showAll ? workouts : workouts.slice(0, 12);
  const label = (w: Workout) => `${fmtDate(w.startedAt)} · ${w.name.split(' · ')[0]}`;

  const rows: { name: string; get: (i: number) => number; fmt: (v: number) => string; digits: number; invert?: boolean }[] = [
    { name: 'V, t', get: (i) => metrics[i].V / 1000, fmt: (v) => num(v, 2), digits: 2 },
    { name: 'n, lifts', get: (i) => metrics[i].n, fmt: (v) => String(v), digits: 0 },
    { name: 'I, kg', get: (i) => metrics[i].I, fmt: (v) => num(v), digits: 1 },
    { name: 't, min', get: (i) => metrics[i].t, fmt: (v) => String(Math.round(v)), digits: 0, invert: true },
    { name: 'Sets', get: (i) => metrics[i].sets, fmt: (v) => String(v), digits: 0 },
    { name: 'Density, kg/min', get: (i) => (metrics[i].t ? metrics[i].V / metrics[i].t : 0), fmt: (v) => String(Math.round(v)), digits: 0 },
  ];

  return (
    <div className="stack-lg">
      <section className="stack">
        <div className="small muted">Pick up to 4 workouts</div>
        <div className="chips">
          {options.map((w) => (
            <button key={w.id} className={'chip' + (sel.includes(w.id) ? ' on' : '')} onClick={() => toggle(w.id)} aria-pressed={sel.includes(w.id)}>
              {sel.includes(w.id) && <i className="dot" style={{ background: colorOf(w.id) }} />}
              {label(w)}
            </button>
          ))}
          {workouts.length > 12 && (
            <button className="chip" onClick={() => setShowAll((s) => !s)}>
              {showAll ? 'Less' : `All ${workouts.length}…`}
            </button>
          )}
        </div>
      </section>

      {ordered.length === 0 ? (
        <Empty icon="stats">Select workouts to compare.</Empty>
      ) : (
        <>
          <section className="card table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th />
                  {ordered.map((w) => (
                    <th key={w.id}>
                      <span className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <i className="dot" style={{ background: colorOf(w.id) }} />
                        {fmtDate(w.startedAt)}
                      </span>
                    </th>
                  ))}
                  {ordered.length > 1 && <th>Δ</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td className="muted">{r.name}</td>
                    {ordered.map((w, i) => (
                      <td key={w.id} style={{ fontWeight: 600 }}>
                        {r.fmt(r.get(i))}
                      </td>
                    ))}
                    {ordered.length > 1 && (
                      <td className="xs">
                        <Delta value={r.get(ordered.length - 1) - r.get(0)} digits={r.digits} invert={r.invert} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {ordered.length > 1 && <div className="xs faint" style={{ marginTop: 8 }}>Δ = newest − oldest selected.</div>}
          </section>

          <section className="card stack">
            <div className="section-title" style={{ margin: 0 }}>
              <h2>By exercise</h2>
            </div>
            <Segmented<CmpMetric>
              value={metric}
              onChange={setMetric}
              options={[
                { value: 'V', label: 'V, kg' },
                { value: 'I', label: 'I, kg' },
                { value: 'top', label: 'Top, kg' },
                { value: 'n', label: 'n' },
              ]}
            />
            <GroupedHBars
              fmt={(v) => (metric === 'n' ? String(v) : num(v, metric === 'V' ? 0 : 1))}
              series={ordered.map((w) => ({ name: label(w), color: colorOf(w.id) }))}
              groups={exIds.map((id) => ({ label: exMap.get(id)?.name ?? id, values: ordered.map((_, i) => pick(i, id)) }))}
            />
          </section>
        </>
      )}
    </div>
  );
}

// ---------------- Exercise progress ----------------
function ExerciseProgress({ workouts, exMap, initial }: { workouts: Workout[]; exMap: ExMap; initial?: string }) {
  const sessions = useMemo(() => {
    const by = new Map<string, { w: Workout; idx: number }[]>();
    for (const w of [...workouts].reverse())
      w.exercises.forEach((e, idx) => {
        if (!e.sets.some((s) => s.done)) return;
        by.set(e.exerciseId, [...(by.get(e.exerciseId) ?? []), { w, idx }]);
      });
    return by;
  }, [workouts]);
  const ids = [...sessions.keys()].sort((a, b) => (exMap.get(a)?.name ?? '').localeCompare(exMap.get(b)?.name ?? ''));
  const [exId, setExId] = useState(initial && sessions.has(initial) ? initial : ids[0]);
  const list = (exId && sessions.get(exId)) || [];
  const ex = exMap.get(exId ?? '');
  const points = list.map(({ w, idx }) => {
    const wm = workoutMetrics(w, exMap);
    const em = wm.byExercise[idx];
    return { w, em, sets: w.exercises[idx].sets.filter((s) => s.done) };
  });
  const best = points.reduce((a, p) => Math.max(a, p.em.topWeight), 0);
  const best1 = points.reduce((a, p) => Math.max(a, p.em.best1RM), 0);
  const last = points[points.length - 1];
  const first = points[0];
  const labels = points.map((p) => fmtDate(p.w.startedAt, { day: 'numeric', month: 'numeric' }));

  return (
    <div className="stack-lg">
      <label className="field">
        <span>Exercise</span>
        <select className="input" value={exId} onChange={(e) => setExId(e.target.value)}>
          {ids.map((id) => (
            <option key={id} value={id}>
              {exMap.get(id)?.name} ({sessions.get(id)!.length})
            </option>
          ))}
        </select>
      </label>

      {!points.length ? (
        <Empty icon="stats">No sessions yet.</Empty>
      ) : (
        <>
          <div className="kpis">
            <div className="kpi">
              <span className="label">Top set</span>
              <span className="value">
                {num(best)}
                <small>kg</small>
              </span>
              <span className="sub">{first !== last ? <><Delta value={last.em.topWeight - first.em.topWeight} unit=" kg" /> since first</> : '1 session'}</span>
            </div>
            <div className="kpi">
              <span className="label">Est. 1RM</span>
              <span className="value">
                {num(best1, 0)}
                <small>kg</small>
              </span>
              <span className="sub">Epley, best</span>
            </div>
            <div className="kpi">
              <span className="label">Last V</span>
              <span className="value">
                {ex?.tonnage === 'none' ? '—' : num(last.em.V / 1000, 2)}
                <small>t</small>
              </span>
              <span className="sub">{fmtDate(last.w.startedAt)}</span>
            </div>
            <div className="kpi">
              <span className="label">Sessions</span>
              <span className="value">{points.length}</span>
              <span className="sub">{last.em.sets} sets last time</span>
            </div>
          </div>

          <section className="card">
            <div className="section-title">
              <h2>Weight</h2>
              <span className="xs faint">{ex?.tonnage === 'bodyweight' ? 'incl. bodyweight' : 'kg'}</span>
            </div>
            <LineChart
              ariaLabel="Top set weight and estimated one-rep max over time"
              labels={labels}
              tipFmt={(v) => `${num(v)} kg`}
              series={[
                { name: 'Top set', color: SERIES[0], values: points.map((p) => p.em.topWeight) },
                { name: 'Est. 1RM', color: SERIES[1], values: points.map((p) => Math.round(p.em.best1RM * 10) / 10), dashed: true },
              ]}
            />
          </section>

          {ex?.tonnage !== 'none' && (
            <section className="card">
              <div className="section-title">
                <h2>Volume per session</h2>
                <span className="xs faint">kg</span>
              </div>
              <BarChart
                ariaLabel="Exercise tonnage per session"
                height={170}
                data={points.map((p) => ({
                  key: p.w.id,
                  label: fmtDate(p.w.startedAt, { day: 'numeric', month: 'numeric' }),
                  value: Math.round(p.em.V),
                  tip: (
                    <>
                      <div>
                        <b>{fmtDate(p.w.startedAt)}</b>
                      </div>
                      <div className="t-row">
                        V <b>{num(p.em.V, 0)} kg</b>
                      </div>
                      <div className="t-row">
                        I <b>{num(p.em.I)} kg</b>
                      </div>
                    </>
                  ),
                }))}
              />
            </section>
          )}

          <section className="list">
            {[...points].reverse().map((p) => (
              <a key={p.w.id} className="list-item" href={`#/history/${p.w.id}`}>
                <div className="grow">
                  <div className="small" style={{ fontWeight: 600 }}>
                    {fmtDate(p.w.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </div>
                  <div className="xs muted num ellipsis">{p.sets.map((s) => `${num(s.weight)}×${s.reps}`).join(' · ')}</div>
                </div>
                <div className="small num" style={{ textAlign: 'right' }}>
                  {ex?.tonnage === 'none' ? '' : `${num(p.em.V, 0)} kg`}
                </div>
              </a>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
