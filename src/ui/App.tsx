/**
 * The whole app: picks the screen to show (loading → first-start setup → tabs),
 * draws the tab bar, the pages opened on top, and connects Android's back button.
 */
import { App as CapApp } from '@capacitor/app';
import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { PosPrinter } from '../printing/nativePlugin';
import { useEffect, useState } from 'react';
import { seedShop } from '../brand/seed';
import { isAndroid, isNative } from '../platform/device';
import { useApp, type Screen, type Tab } from '../state/app';
import { runBackHandler } from './components/back';
import { L, ltr, Toast, Ur } from './components/bits';
import { Icon } from './components/Icon';
import type { IconName } from './icons-data';
import { BackupScreen } from './screens/Backup';
import { DoneScreen } from './screens/Done';
import { ItemEditor } from './screens/ItemEditor';
import { LicenceScreen, LockScreen } from './screens/Licence';
import { CategoriesEditor, CountersEditor, OptionGroupsEditor } from './screens/ListEditors';
import { MenuScreen } from './screens/Menu';
import { OrderScreen } from './screens/Order';
import { PinScreen } from './screens/Pin';
import { PrinterScreen } from './screens/Printer';
import { SalesScreen } from './screens/Insights';
import { ActivityScreen, ExpensesScreen } from './screens/Money';
import { CountScreen, StockHelpScreen, StockItemEditor, StockScreen } from './screens/Stock';
import { KhataScreen, PartyScreen } from './screens/Khata';
import { BillScreen, DayMenuScreen, UpdatesScreen } from './screens/More';
import { SettingsScreen } from './screens/Settings';
import { SetupScreen } from './screens/Setup';
import { TokensScreen } from './screens/Tokens';

export function App() {
  const phase = useApp((s) => s.phase);
  const error = useApp((s) => s.error);
  const theme = useApp((s) => s.shop?.themeId ?? seedShop().themeId);

  useEffect(() => {
    void useApp.getState().start();
    if (isNative) SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {});
  }, []);

  // Colours of the chosen theme (see styles: [data-theme="…"]).
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (!isAndroid) return;
    // Android: the strips around the app (status bar, camera hole) take the app's colours, not dark grey.
    // Phone turned sideways: no status bar (more room for the menu), and the strip beside the camera
    // hole has the same colour as the tab rail next to it (both the app background), so it doesn't look like a gap.
    // "Sideways phone" comes from the SCREEN, never from the page size: the keyboard shrinks the
    // page, and deciding by page size hid and showed the status bar in a loop while typing
    // (each change resized the page again) – the app flickered and jumped.
    const sidewaysPhone = () => Math.min(screen.width, screen.height) <= 520 && screen.width > screen.height;
    let last: boolean | null = null;
    const paint = () => {
      const css = getComputedStyle(document.documentElement);
      const color = css.getPropertyValue('--bg').trim();
      if (/^#[0-9a-f]{6}$/i.test(color)) void PosPrinter.setWindowColor({ color }).catch(() => {});
      const now = sidewaysPhone();
      if (now === last) return;
      last = now;
      setTimeout(() => void PosPrinter.refreshInsets().catch(() => {}), 300);
      void (now ? SystemBars.hide({ bar: SystemBarType.StatusBar }) : SystemBars.show({ bar: SystemBarType.StatusBar })).catch(() => {});
    };
    paint();
    void PosPrinter.refreshInsets().catch(() => {});
    const turned = () => setTimeout(paint, 250);
    window.addEventListener('orientationchange', turned);
    screen.orientation?.addEventListener?.('change', turned);
    return () => {
      window.removeEventListener('orientationchange', turned);
      screen.orientation?.removeEventListener?.('change', turned);
    };
  }, [theme]);

  // Android back button: close the top sheet/page, then go to the Order tab, then leave the app.
  useEffect(() => {
    if (!isAndroid) return;
    const sub = CapApp.addListener('backButton', () => {
      if (runBackHandler()) return;
      if (useApp.getState().back()) return;
      void CapApp.minimizeApp();
    });
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  if (phase === 'loading') {
    return <div className="splash" aria-busy="true" />;
  }
  if (phase === 'error') {
    return (
      <div className="setup">
        <div className="setup-card">
          <Icon name="warning" size={40} />
          <h1>Something went wrong</h1>
          <p className="muted">The app could not open its data. Close the app completely and open it again.</p>
          <pre className="errbox">{error}</pre>
        </div>
      </div>
    );
  }
  if (phase === 'setup') {
    return (
      <>
        <SetupScreen />
        <Toast />
      </>
    );
  }
  return <Main />;
}

function Main() {
  const tab = useApp((s) => s.tab);
  const stack = useApp((s) => s.stack);
  const last = useApp((s) => s.last);
  const locked = useApp((s) => !s.licence.usable);
  return (
    <div className="app">
      <VyrMessage />
      <main className="tabview">
        {tab === 'order' && <OrderScreen />}
        {tab === 'tokens' && <TokensScreen />}
        {tab === 'sales' && <SalesScreen />}
        {tab === 'stock' && <StockScreen />}
        {tab === 'menu' && <MenuScreen />}
      </main>
      <TabBar />
      {last && <DoneScreen />}
      {stack.map((s, i) => (
        <div className="layer" key={`${s.name}-${i}`} style={{ zIndex: 40 + i }}>
          {renderScreen(s)}
        </div>
      ))}
      {locked && !stack.some((s) => s.name === 'licence') && <LockScreen />}
      <Toast />
    </div>
  );
}

function renderScreen(s: Screen) {
  switch (s.name) {
    case 'settings':
      return <SettingsScreen />;
    case 'printer':
      return <PrinterScreen />;
    case 'backup':
      return <BackupScreen />;
    case 'pin':
      return <PinScreen />;
    case 'item':
      return <ItemEditor id={s.id} />;
    case 'counters':
      return <CountersEditor />;
    case 'categories':
      return <CategoriesEditor />;
    case 'optionGroups':
      return <OptionGroupsEditor />;
    case 'licence':
      return <LicenceScreen />;
    case 'stockItem':
      return <StockItemEditor id={s.id} />;
    case 'count':
      return <CountScreen />;
    case 'expenses':
      return <ExpensesScreen />;
    case 'activity':
      return <ActivityScreen />;
    case 'khata':
      return <KhataScreen kind={s.kind} />;
    case 'party':
      return <PartyScreen id={s.id} />;
    case 'stockHelp':
      return <StockHelpScreen />;
    case 'dayMenu':
      return <DayMenuScreen />;
    case 'bill':
      return <BillScreen />;
    case 'updates':
      return <UpdatesScreen />;
  }
}

const TABS: { id: Tab; icon: IconName; en: string; ur: string; owner?: boolean }[] = [
  { id: 'order', icon: 'squares-four', en: 'Order', ur: 'آرڈر' },
  { id: 'tokens', icon: 'receipt', en: 'Tokens', ur: 'ٹوکن' },
  { id: 'sales', icon: 'chart-bar', en: 'Sales', ur: 'سیل', owner: true },
  { id: 'stock', icon: 'package', en: 'Stock', ur: 'اسٹاک', owner: true },
  { id: 'menu', icon: 'fork-knife', en: 'Menu', ur: 'مینو', owner: true },
];

/** A message from Vyranium (sent inside a code), shown until its date or until closed today. */
function VyrMessage() {
  const m = useApp((s) => s.licence.message);
  const lang = useApp((s) => s.lang);
  const key = m ? `vyr-msg-${m.t}-${new Date().toDateString()}` : '';
  const [, force] = useState(0);
  if (!m) return null;
  try {
    if (sessionStorage.getItem(key)) return null;
  } catch {
    /* ignore */
  }
  const text = lang === 'ur' && m.tu ? ltr(m.tu) : m.t;
  return (
    <div className={`vyrmsg ${m.k === 'warn' ? 'warn' : ''}`} role="status">
      <Icon name={m.k === 'warn' ? 'warning' : 'info'} size={18} fill />
      <span>{text}{lang === 'both' && m.tu ? <Ur>{m.tu}</Ur> : null}</span>
      <button className="iconbtn" aria-label="Close" onClick={() => { try { sessionStorage.setItem(key, '1'); } catch { /* */ } force((n) => n + 1); }}><Icon name="x" size={16} /></button>
    </div>
  );
}

function TabBar() {
  const tab = useApp((s) => s.tab);
  const inv = useApp((s) => s.licence.features.inv);
  const go = useApp((s) => s.go);
  const hasPin = useApp((s) => !!s.shop?.pin);
  const unlocked = useApp((s) => s.unlockedUntil > Date.now());
  return (
    <nav className="tabbar">
      {TABS.filter((t) => t.id !== 'stock' || inv).map((t) => (
        <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
          <span className="pill">
            <Icon name={t.icon} size={23} fill={tab === t.id} />
          </span>
          {t.owner && hasPin && (
            <span className="lk">
              <Icon name={unlocked ? 'lock-simple-open' : 'lock-simple'} size={11} fill />
            </span>
          )}
          <L en={t.en} ur={t.ur} className="tl2" />
        </button>
      ))}
    </nav>
  );
}
