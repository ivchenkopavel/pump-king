import { useEffect, useState } from 'react';
import { saveWorkout, useActiveWorkout, useExerciseMap, useSettings, useTemplates, useWorkouts } from '../db';
import { Crown, Delta, Icon, go } from '../components/ui';
import { describeSets, phaseAt, plannedSets } from '../lib/cycle';
import { weeklyMetrics, workoutMetrics } from '../lib/metrics';
import { createWorkout } from '../lib/workout';
import { addDays, daysBetween, fmtDate, fmtDuration, isoDate, tons, weekKey, WEEKDAYS } from '../lib/util';
import { getStatus, onStatus, type SyncStatus } from '../lib/sync';
import type { Template } from '../types';

export function SyncBadge() {
  const [s, setS] = useState<SyncStatus>(getStatus());
  useEffect(() => {
    const off = onStatus(setS);
    return () => void off();
  }, []);
  if (s.state === 'idle') return null;
  const label = { syncing: 'Syncing…', ok: 'Synced', error: 'Sync error', offline: 'Offline', idle: '' }[s.state];
  return (
    <a href="#/settings" className="pill" title={s.message}>
      <Icon name="cloud" size={14} />
      {label}
    </a>
  );
}

export default function Today() {
  const settings = useSettings();
  const templates = useTemplates();
  const history = useWorkouts();
  const exMap = useExerciseMap();
  const active = useActiveWorkout();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [active]);

  if (!settings || !templates || !history || !exMap || active === undefined) return null;

  const now = new Date();
  const ps = phaseAt(settings, now);
  const dow = now.getDay();
  const doneToday = new Set(history.filter((w) => isoDate(w.startedAt) === isoDate(now)).map((w) => w.templateId));

  // Next scheduled template: today (if not done yet), else the closest upcoming weekday.
  let next: { t: Template; inDays: number } | null = null;
  for (let d = 0; d < 7 && !next; d++) {
    const wd = (dow + d) % 7;
    const t = templates.find((t) => t.weekdays.includes(wd) && !(d === 0 && doneToday.has(t.id)));
    if (t) next = { t, inDays: d };
  }
  if (!next && templates[0]) next = { t: templates[0], inDays: 0 };

  const start = async (t: Template | null) => {
    const w = createWorkout(t, settings, history, exMap);
    await saveWorkout(w);
    go(`workout/${w.id}`);
  };

  const weeks = weeklyMetrics(history, exMap);
  const thisWeek = weeks.find((w) => w.week === weekKey(now));
  const lastWeek = weeks.find((w) => w.week === weekKey(addDays(now, -7)));

  // Week strip Mon–Sun
  const monday = addDays(now, -((dow + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const doneDays = new Set(history.map((w) => isoDate(w.startedAt)));
  const planned = new Set(templates.flatMap((t) => t.weekdays));

  const phaseWeeks = ps.phase.weeks;
  const lastOf = (t: Template) => history.find((w) => w.templateId === t.id);

  return (
    <div className="stack-lg">
      <header className="row between" style={{ marginTop: 4 }}>
        <div className="brand">
          <Crown /> Pump King
        </div>
        <SyncBadge />
      </header>

      <section className="stack" style={{ gap: 8 }}>
        <div className="eyebrow">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h1>
          {ps.phase.name}
          <span className="faint">
            {' '}
            · week {ps.weekInPhase}
            {phaseWeeks ? ` of ${phaseWeeks}` : ''}
          </span>
        </h1>
        <div className="muted small">{ps.phase.hint}</div>
        <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
          <span className="pill accent">{describeSets(ps.phase)}</span>
          {ps.phase.weightPct !== 100 && <span className="pill">Weights {ps.phase.weightPct}%</span>}
          <span className="pill">Cycle week {ps.cycleWeek}</span>
        </div>
        <div className="phase-track" aria-hidden="true" style={{ marginTop: 6 }}>
          {settings.phases.map((p, i) => (
            <i key={p.id} className={i === ps.phaseIdx ? 'on' : i < ps.phaseIdx ? 'past' : ''} title={p.name} />
          ))}
        </div>
      </section>

      <section className="week-strip" aria-label="This week">
        {days.map((d) => {
          const key = isoDate(d);
          const cls = doneDays.has(key) ? 'done' : planned.has(d.getDay()) && daysBetween(now, d) >= 0 ? 'plan' : '';
          return (
            <div key={key} className={cls + (key === isoDate(now) ? ' today' : '')}>
              {WEEKDAYS[d.getDay()]}
              <b>{d.getDate()}</b>
            </div>
          );
        })}
      </section>

      {active ? (
        <button className="card list-item" style={{ padding: 18 }} onClick={() => go(`workout/${active.id}`)}>
          <div className="grow">
            <div className="eyebrow" style={{ color: 'var(--ink)' }}>
              ● In progress · {fmtDuration(Date.now() - active.startedAt)}
            </div>
            <h2 style={{ marginTop: 4 }}>{active.name}</h2>
            <div className="small muted num" style={{ marginTop: 2 }}>
              {tons(workoutMetrics(active, exMap).V)} t lifted ·{' '}
              {active.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)}/
              {active.exercises.reduce((a, e) => a + e.sets.length, 0)} sets
            </div>
          </div>
          <span className="btn primary">Resume</span>
        </button>
      ) : (
        next && (
          <section className="card stack" style={{ padding: 18 }}>
            <div className="eyebrow">{next.inDays === 0 ? 'Today' : next.inDays === 1 ? 'Tomorrow' : `In ${next.inDays} days`}</div>
            <div>
              <h2>
                <span className="faint">{next.t.short}</span> {next.t.name}
              </h2>
              <div className="small muted" style={{ marginTop: 2 }}>
                {next.t.exercises.length} exercises ·{' '}
                {next.t.exercises.reduce((a, e) => a + plannedSets(e.sets, ps.phase, ps.weekInPhase), 0)} sets
                {lastOf(next.t) && <> · last {tons(workoutMetrics(lastOf(next.t)!, exMap).V, 1)} t</>}
              </div>
            </div>
            <ol className="small muted" style={{ margin: 0, paddingLeft: 20, columns: 1 }}>
              {next.t.exercises.map((e) => (
                <li key={e.id} className="ellipsis">
                  {exMap.get(e.exerciseId)?.name}{' '}
                  <span className="faint num">
                    {plannedSets(e.sets, ps.phase, ps.weekInPhase)}×{e.isMax ? 'max' : e.repsMin === e.repsMax ? e.repsMax : `${e.repsMin}–${e.repsMax}`}
                  </span>
                </li>
              ))}
            </ol>
            <button className="btn primary lg block" onClick={() => start(next!.t)}>
              <Icon name="play" size={18} /> Start workout
            </button>
          </section>
        )
      )}

      {!active && (
        <section>
          <div className="section-title">
            <h2>Other workouts</h2>
          </div>
          <div className="list">
            {templates
              .filter((t) => t.id !== next?.t.id)
              .map((t) => (
                <button key={t.id} className="list-item" onClick={() => start(t)}>
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      <span className="faint">{t.short}</span> {t.name}
                    </div>
                    <div className="xs faint">{t.weekdays.map((d) => WEEKDAYS[d]).join(', ') || 'Unscheduled'}</div>
                  </div>
                  <Icon name="play" size={16} />
                </button>
              ))}
            <button className="list-item" onClick={() => start(null)}>
              <div className="grow" style={{ fontWeight: 600 }}>
                Free workout
              </div>
              <Icon name="plus" size={18} />
            </button>
          </div>
        </section>
      )}

      <section className="kpis" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="kpi">
          <span className="label">This week, V</span>
          <span className="value">
            {tons(thisWeek?.V ?? 0, 1)}
            <small>t</small>
          </span>
          <span className="sub">
            {lastWeek ? (
              <>
                <Delta value={((thisWeek?.V ?? 0) - lastWeek.V) / 1000} unit=" t" /> vs last week
              </>
            ) : (
              'No data last week'
            )}
          </span>
        </div>
        <div className="kpi">
          <span className="label">Workouts this week</span>
          <span className="value">
            {thisWeek?.workouts ?? 0}
            <small>/ {templates.reduce((a, t) => a + t.weekdays.length, 0)}</small>
          </span>
          <span className="sub">
            {history[0] ? `Last: ${fmtDate(history[0].startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'No workouts yet'}
          </span>
        </div>
      </section>
    </div>
  );
}
