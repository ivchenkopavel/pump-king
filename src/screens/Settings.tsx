import { useEffect, useRef, useState } from 'react';
import { getSync, saveSettings, setSync, useSettings } from '../db';
import { Icon, Segmented, Stepper, Switch, toast } from '../components/ui';
import { exportJson, exportXlsx, importJson } from '../lib/export';
import { getStatus, onStatus, syncNow, type SyncStatus } from '../lib/sync';
import type { SyncConfig } from '../types';

type Theme = 'system' | 'light' | 'dark';
const readTheme = (): Theme => {
  try {
    const t = localStorage.getItem('pk-theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
};

export default function SettingsScreen() {
  const settings = useSettings();
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [sync, setSyncState] = useState<SyncConfig | null>(null);
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<SyncStatus>(getStatus());
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getSync().then((s) => {
      setSyncState(s);
      setToken(s.token);
    });
    const off = onStatus((s) => {
      setStatus(s);
      getSync().then(setSyncState);
    });
    return () => void off();
  }, []);

  const applyTheme = (t: Theme) => {
    setTheme(t);
    try {
      if (t === 'system') localStorage.removeItem('pk-theme');
      else localStorage.setItem('pk-theme', t);
    } catch {
      /* ignore */
    }
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  };

  if (!settings || !sync) return null;

  const connect = async () => {
    await setSync({ token: token.trim() });
    setSyncState(await getSync());
    await syncNow();
  };
  const disconnect = async () => {
    if (!confirm('Disconnect sync on this device? Local data stays; the gist is not deleted.')) return;
    await setSync({ token: '', gistId: '', lastSyncAt: undefined });
    setToken('');
    setSyncState(await getSync());
  };

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="list">
        <div className="list-item">
          <div className="grow">
            <div style={{ fontWeight: 550 }}>Bodyweight</div>
            <div className="xs faint">Used for pull-up tonnage</div>
          </div>
          <div style={{ width: 150 }}>
            <Stepper label="Bodyweight" value={settings.bodyweight} step={0.5} unit="kg" onChange={(v) => saveSettings({ bodyweight: v })} />
          </div>
        </div>
        <div className="list-item">
          <div className="grow">
            <div style={{ fontWeight: 550 }}>Auto rest timer</div>
            <div className="xs faint">Starts when you tick a set</div>
          </div>
          <Switch label="Auto rest timer" checked={settings.autoRestTimer} onChange={(v) => saveSettings({ autoRestTimer: v })} />
        </div>
        <div className="list-item" style={{ flexWrap: 'wrap' }}>
          <div className="grow" style={{ fontWeight: 550 }}>
            Theme
          </div>
          <div style={{ width: 220 }}>
            <Segmented<Theme>
              value={theme}
              onChange={applyTheme}
              options={[
                { value: 'system', label: 'Auto' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
        </div>
      </section>

      <section>
        <div className="section-title">
          <h2>Sync between devices</h2>
          {sync.token && <span className={'xs ' + (status.state === 'error' ? 'down' : 'faint')}>{statusText(status, sync)}</span>}
        </div>
        <div className="card stack">
          {sync.token ? (
            <>
              <div className="small muted">
                Synced through a private GitHub Gist{sync.gistId ? <> (<span className="num">{sync.gistId.slice(0, 8)}…</span>)</> : ''}. Changes
                sync automatically when online. On another device, open Pump King and paste the same token.
              </div>
              <div className="list-item" style={{ padding: 0 }}>
                <div className="grow small" style={{ fontWeight: 550 }}>
                  Auto sync
                </div>
                <Switch
                  label="Auto sync"
                  checked={sync.auto}
                  onChange={async (v) => {
                    await setSync({ auto: v });
                    setSyncState(await getSync());
                  }}
                />
              </div>
              <div className="grid-2">
                <button className="btn primary" disabled={status.state === 'syncing'} onClick={() => syncNow()}>
                  <Icon name="cloud" size={18} /> {status.state === 'syncing' ? 'Syncing…' : 'Sync now'}
                </button>
                <button className="btn" onClick={disconnect}>
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="small muted">
                Pump King has no server: your data lives on this device. To sync phones and laptops, it keeps a copy in a{' '}
                <b>secret GitHub Gist</b> on your own account. The token stays on this device.
              </div>
              <ol className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                <li>
                  <a href="https://github.com/settings/tokens/new?scopes=gist&description=Pump%20King%20sync" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                    Create a GitHub token
                  </a>{' '}
                  with only the <b>gist</b> scope.
                </li>
                <li>Paste it below on every device you use.</li>
              </ol>
              <input
                className="input"
                type="password"
                autoComplete="off"
                placeholder="ghp_… or github_pat_…"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <button className="btn primary block" disabled={!token.trim()} onClick={connect}>
                Connect & sync
              </button>
            </>
          )}
          {status.state === 'error' && <div className="small down">{status.message}</div>}
        </div>
      </section>

      <section>
        <div className="section-title">
          <h2>Data</h2>
        </div>
        <div className="list">
          <button
            className="list-item"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await exportXlsx();
              } catch (e) {
                toast('Export failed: ' + (e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name="download" size={18} />
            <div className="grow">
              <div style={{ fontWeight: 550 }}>Export to Excel</div>
              <div className="xs faint">Workouts, sets, weeks — .xlsx</div>
            </div>
          </button>
          <button className="list-item" onClick={() => exportJson()}>
            <Icon name="download" size={18} />
            <div className="grow">
              <div style={{ fontWeight: 550 }}>Backup</div>
              <div className="xs faint">Everything as .json</div>
            </div>
          </button>
          <button className="list-item" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={18} />
            <div className="grow">
              <div style={{ fontWeight: 550 }}>Restore backup</div>
              <div className="xs faint">Merges with current data (newest wins)</div>
            </div>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const n = await importJson(f);
              toast(`Restored ${n} record${n === 1 ? '' : 's'}`);
            } catch (err) {
              toast((err as Error).message);
            }
          }}
        />
      </section>

      <section className="card flat stack small" style={{ gap: 8 }}>
        <h3>How the math works</h3>
        <div className="muted">
          <b>V</b> — volume: Σ weight × reps, tonnes. <b>n</b> — lifts: Σ reps. <b>I</b> — intensity: V / n, the average working weight.{' '}
          <b>t</b> — minutes from the first to the last completed set.
        </div>
        <div className="muted">
          Abs exercises are excluded from V and n. Pull-ups count bodyweight + added weight. One-arm lifts count both sides. Sets per exercise follow
          the current cycle phase (Entry drops 2 sets → 2–3 sets in the first two weeks).
        </div>
      </section>

      <div className="xs faint" style={{ textAlign: 'center' }}>
        Pump King {__APP_VERSION__} · works offline · data stored on this device
      </div>
    </div>
  );
}

function statusText(s: SyncStatus, cfg: SyncConfig) {
  if (s.state === 'syncing') return 'Syncing…';
  if (s.state === 'error') return 'Error';
  if (s.state === 'offline') return 'Offline';
  const at = s.at ?? cfg.lastSyncAt;
  return at ? `Synced ${new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : 'Not synced yet';
}
