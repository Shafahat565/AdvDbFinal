import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, setCsrf } from './api';
import { Login, Dashboard, Findings, Costs, Integrity, Alerts, History, LabsExplorer, go } from './pages';
import { OffersDashboard } from './offers';

const SYMBOLS = { USD: '$', PKR: 'Rs ', EUR: '€', GBP: '£', AED: 'AED ' };

const Icon = ({ name }) => {
  const paths = {
    dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
    offers: 'M20 6h-2.18c.11-.31.18-.65.18-1a2.996 2.996 0 0 0-5.5-1.65l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-2 .89-2 2v11c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2zm0-5H4V8h5.08L7 10.83 8.62 12 11 8.76l1-1.36 1 1.36L15.38 12 17 10.83 14.92 8H20v6z',
    findings: 'M12 2L1 21h22L12 2zm1 14h-2v-2h2v2zm0-4h-2V8h2v4z',
    costs: 'M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z',
    labs: 'M7 2v2h1v6.29L3.3 18.1C2.63 19.22 3.44 20.6 4.74 20.6h14.52c1.3 0 2.11-1.38 1.44-2.5L16 10.29V4h1V2H7zm3 2h4v6.84l3.55 5.91H6.45L10 10.84V4z',
    integrity: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
    alerts: 'M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  };
  return <svg viewBox="0 0 24 24" fill="currentColor"><path d={paths[name] || paths.dashboard} /></svg>;
};

const BrandLogo = () => (
  <svg width="36" height="36" viewBox="0 0 44 44" fill="none" aria-hidden="true">
    <rect x="1.5" y="1.5" width="41" height="41" rx="9" fill="url(#cvRectBg)" stroke="#38BDF8" strokeWidth="1.5" />
    <rect x="12" y="12" width="20" height="20" rx="2.5" stroke="#60A5FA" strokeWidth="1.4" strokeOpacity="0.8" />
    <circle cx="12" cy="12" r="4.3" fill="#0D1117" stroke="#FFFFFF" strokeWidth="1.8" strokeDasharray="2.4 1.5" />
    <circle cx="12" cy="12" r="1.6" fill="#38BDF8" />
    <circle cx="32" cy="12" r="4.3" fill="#0D1117" stroke="#7DD3FC" strokeWidth="1.8" strokeDasharray="2.4 1.5" />
    <circle cx="32" cy="12" r="1.6" fill="#FFFFFF" />
    <circle cx="12" cy="32" r="4.3" fill="#0D1117" stroke="#7DD3FC" strokeWidth="1.8" strokeDasharray="2.4 1.5" />
    <circle cx="12" cy="32" r="1.6" fill="#FFFFFF" />
    <circle cx="32" cy="32" r="4.3" fill="#0D1117" stroke="#FFFFFF" strokeWidth="1.8" strokeDasharray="2.4 1.5" />
    <circle cx="32" cy="32" r="1.6" fill="#38BDF8" />
    <rect x="19" y="19" width="6" height="6" rx="1.5" fill="#38BDF8" />
    <defs><linearGradient id="cvRectBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse"><stop stopColor="#1D63ED" /><stop offset="1" stopColor="#0D1117" /></linearGradient></defs>
  </svg>
);

const NAV_GROUPS = [
  ['Workspace', [['dashboard', 'Dashboard'], ['offers', 'Live Cloud Rates', 'LIVE'], ['costs', 'Costs & Spend']]],
  ['Data & Governance', [['findings', 'Findings'], ['labs', 'DB Query Studio']]],
  ['Security & Ledger', [['integrity', 'Ledger Integrity'], ['alerts', 'Change Alerts']]],
];
const TITLES = { dashboard: 'FinOps Overview', offers: 'Live Cloud Offers & Rates', costs: 'Costs & Allocation', findings: 'Rule Findings', labs: 'DB Query & Pattern Studio', integrity: 'Ledger Integrity & Proofs', alerts: 'Change-Stream Alerts', history: 'Hash-Chain History' };

function route() { const [path, q = ''] = window.location.hash.replace(/^#\/?/, '').split('?'); return { page: path || 'dashboard', query: Object.fromEntries(new URLSearchParams(q)) }; }

function App() {
  const [me, setMe] = useState(null), [ready, setReady] = useState(false), [r, setR] = useState(route()), [flash, setFlash] = useState(null), [tick, setTick] = useState(0);
  const [theme, setTheme] = useState(() => localStorage.getItem('cv_theme') || 'light');
  const [ccy, setCcy] = useState('USD');
  const [fx, setFx] = useState({ rates: { USD: 1, PKR: 278.5, EUR: 0.92, GBP: 0.79, AED: 3.67 }, live: false });
  const [liveSync, setLiveSync] = useState(true);
  const prevAlertsRef = useRef(null);
  const prevMeJsonRef = useRef('');

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); localStorage.setItem('cv_theme', theme); }, [theme]);

  const loadMe = useCallback(async () => {
    try {
      const m = await api('/api/me');
      setCsrf(m.csrf);
      if (prevAlertsRef.current !== null && m.criticalAlerts > prevAlertsRef.current) {
        setFlash({ ok: false, text: `LIVE TAMPER ALERT: Unauthorized change detected on the ledger (${m.criticalAlerts} unacknowledged critical alert${m.criticalAlerts > 1 ? 's' : ''})! Open Change Alerts or Ledger Integrity.` });
      }
      prevAlertsRef.current = m.criticalAlerts || 0;
      const snap = JSON.stringify(m);
      if (snap !== prevMeJsonRef.current) { prevMeJsonRef.current = snap; setMe(m); }
    } catch { prevMeJsonRef.current = ''; setMe(null); }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!me || !liveSync) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadMe();
        setTick((t) => t + 1);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [me, liveSync, loadMe]);

  useEffect(() => {
    loadMe();
    const h = () => setR(route());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, [loadMe]);

  useEffect(() => {
    if (me) api('/api/fx').then((d) => d && d.rates && setFx(d)).catch(() => {});
  }, [me]);

  const run = async (name) => {
    try { const out = await api('/api/action/' + name, { method: 'POST' }); setFlash({ ok: out.ok && !/PROBLEMS|failed|STILL/.test(out.message), text: out.message }); }
    catch (e) { setFlash({ ok: false, text: e.message }); }
    setTick((t) => t + 1); loadMe();
  };

  const fmtMoney = useCallback((usd) => {
    const rate = (fx.rates && fx.rates[ccy]) || 1;
    const val = Number(usd || 0) * rate;
    return (SYMBOLS[ccy] || '$') + Math.round(val).toLocaleString('en-US');
  }, [fx, ccy]);

  if (!ready) return null;
  if (!me) return <Login onLogin={async (res) => { setCsrf(res.csrf); await loadMe(); go('#/dashboard'); }} />;
  const logout = async (e) => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); setMe(null); };

  const props = { me: { ...me.user, project: me.project, can: me.can }, run, key_: tick, query: r.query, fmtMoney, fx, onFxChange: setFx };
  const Page = { dashboard: Dashboard, offers: OffersDashboard, findings: Findings, costs: Costs, labs: LabsExplorer, integrity: Integrity, alerts: Alerts, history: History }[r.page] || Dashboard;

  return (
    <div className="shell">
      <aside className="rail">
        <div className="rail-brand">
          <BrandLogo />
          <div><b>ChainVault</b><span className="brand-sub-tag">FinOps Engine</span></div>
        </div>
        {NAV_GROUPS.map(([group, items]) => (
          <React.Fragment key={group}>
            <div className="rail-sec">{group}</div>
            {items.map(([k, label, tag]) => (
              <a key={k} href={`#/${k}`} className={`nav-item ${r.page === k ? 'on' : ''}`} onClick={() => setFlash(null)}>
                <Icon name={k} />
                <span>{label}</span>
                {k === 'alerts' && me.criticalAlerts > 0 && <span className="badge">{me.criticalAlerts}</span>}
                {tag && <span className="badge-new">{tag}</span>}
              </a>
            ))}
          </React.Fragment>
        ))}
        <div className="side-promo">
          <div className="side-promo-title">Live Azure Retail Prices</div>
          <p className="side-promo-text">Check real-time Spot discounts &amp; PKR/USD exchange rates.</p>
          <a href="#/offers">Explore Rates →</a>
        </div>
        <div className="rail-foot">
          <div className="engine-pill"><i className="dot-live" /><span>MongoDB rs0 · CP Mode</span></div>
          <div className="user-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="avatar">{me.user.name.slice(0, 2)}</span>
              <div className="u-txt"><div style={{ color: '#fff', fontWeight: 600, fontSize: 12.5 }}>{me.user.name}</div><div style={{ color: 'var(--rail-mute)', fontSize: 11 }}>{me.user.role} · {me.project}</div></div>
            </div>
            <a href="#/" onClick={logout} style={{ color: 'var(--rail-mute)', fontSize: 12 }}>Sign out</a>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Welcome, {me.user.name[0].toUpperCase() + me.user.name.slice(1)} · {TITLES[r.page] || 'Dashboard'}</div>
              <div className="muted" style={{ fontSize: 11.5 }}>Cloud spending, live Azure offers, dynamic MongoDB CRUD &amp; tamper-evident ledger</div>
            </div>
          </div>
          <div className="topbar-right">
            <button
              className="icon-btn"
              title="Auto-refresh UI every 3s so mongosh & Compass changes reflect live"
              onClick={() => setLiveSync((v) => !v)}
              style={{ borderColor: liveSync ? '#16a34a' : undefined, color: liveSync ? '#15803d' : undefined }}
            >
              {liveSync ? '● Live Sync: ON' : '○ Live Sync: OFF'}
            </button>
            <a href="#/offers" className="live-pill"><i className="dot-live" />Live Azure API</a>
            <select className="fx-select" title="Live Currency Conversion (open.er-api.com)" value={ccy} onChange={(e) => setCcy(e.target.value)}>
              {Object.keys(SYMBOLS).map((k) => <option key={k} value={k}>{k}{k !== 'USD' && fx.rates && fx.rates[k] ? ` (${fx.rates[k]})` : ''}</option>)}
            </select>
            {me.can.scan && <button className="navy sm" onClick={() => run('scan')}>▶ Run Scan</button>}
            <button className="icon-btn" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
          </div>
        </header>
        <main>
          {flash && <div className={`flash ${flash.ok ? 'ok' : 'error'}`}>{flash.text}</div>}
          <Page {...props} />
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
