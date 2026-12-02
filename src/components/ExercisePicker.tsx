import { useState } from 'react';
import { saveExercise, useExercises } from '../db';
import type { Exercise } from '../types';
import { uid } from '../lib/util';
import { Icon, Sheet } from './ui';

/** Bottom sheet: pick an exercise (suggested first), search the library, or create a new one. */
export function ExercisePicker({
  title,
  suggested = [],
  exclude,
  onPick,
  onClose,
}: {
  title: string;
  suggested?: string[];
  exclude?: string;
  onPick: (e: Exercise) => void;
  onClose: () => void;
}) {
  const all = useExercises() ?? [];
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const sugg = suggested.map((id) => all.find((e) => e.id === id)).filter((e): e is Exercise => !!e && e.id !== exclude);
  const rest = all.filter((e) => e.id !== exclude && !suggested.includes(e.id) && (!term || e.name.toLowerCase().includes(term)));

  const create = async () => {
    const e: Exercise = { id: uid(), name: q.trim(), tonnage: 'weight', perSide: false, step: 2.5, updatedAt: Date.now() };
    await saveExercise(e);
    onPick(e);
  };

  const Item = ({ e }: { e: Exercise }) => (
    <button className="list-item" onClick={() => onPick(e)}>
      <div className="grow">
        <div style={{ fontWeight: 550 }}>{e.name}</div>
        <div className="xs faint">
          {e.tonnage === 'none' ? 'Not in tonnage' : e.tonnage === 'bodyweight' ? 'Bodyweight + added' : 'Weighted'}
          {e.perSide ? ' · per side' : ''}
        </div>
      </div>
      <Icon name="chevron" size={16} />
    </button>
  );

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        <input className="input" placeholder="Search or create exercise" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={false} />
        {sugg.length > 0 && !term && (
          <>
            <div className="eyebrow">Suggested</div>
            <div className="list">
              {sugg.map((e) => (
                <Item key={e.id} e={e} />
              ))}
            </div>
          </>
        )}
        {term && !all.some((e) => e.name.toLowerCase() === term) && (
          <button className="btn block" onClick={create}>
            <Icon name="plus" size={18} /> Create “{q.trim()}”
          </button>
        )}
        <div className="eyebrow">Library</div>
        <div className="list">
          {rest.map((e) => (
            <Item key={e.id} e={e} />
          ))}
        </div>
      </div>
    </Sheet>
  );
}
