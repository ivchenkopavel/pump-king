import { Icon, Toaster, useRoute } from './components/ui';
import Today from './screens/Today';
import WorkoutScreen from './screens/Workout';
import History, { WorkoutDetail } from './screens/History';
import Stats from './screens/Stats';
import Program from './screens/Program';
import SettingsScreen from './screens/Settings';

const TABS = [
  { path: '', label: 'Today', icon: 'today' },
  { path: 'history', label: 'History', icon: 'history' },
  { path: 'stats', label: 'Stats', icon: 'stats' },
  { path: 'program', label: 'Program', icon: 'program' },
  { path: 'settings', label: 'Settings', icon: 'settings' },
];

export default function App() {
  const route = useRoute();
  const [head, a, b] = route;
  const tab = head === 'workout' ? '' : (head ?? '');

  let screen;
  if (head === 'workout' && a) screen = <WorkoutScreen id={a} />;
  else if (head === 'history' && a) screen = <WorkoutDetail id={a} />;
  else if (head === 'history') screen = <History />;
  else if (head === 'stats') screen = <Stats view={a} ids={b} />;
  else if (head === 'program') screen = <Program route={route.slice(1)} />;
  else if (head === 'settings') screen = <SettingsScreen />;
  else screen = <Today />;

  return (
    <>
      <main className={'app' + (head === 'stats' ? ' wide' : '')}>{screen}</main>
      <nav className="nav" aria-label="Main">
        <div className="nav-inner">
          {TABS.map((t) => (
            <a key={t.path} href={'#/' + t.path} className={tab === t.path ? 'active' : ''} aria-current={tab === t.path ? 'page' : undefined}>
              <Icon name={t.icon} />
              {t.label}
            </a>
          ))}
        </div>
      </nav>
      <Toaster />
    </>
  );
}
