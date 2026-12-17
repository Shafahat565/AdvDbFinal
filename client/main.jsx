import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, setCsrf } from './api';
import { Login, Dashboard, Findings, Costs, Integrity, Alerts, History, LabsExplorer, go } from './pages';

const NAV = [['dashboard', 'Dashboard'], ['findings', 'Findings'], ['costs', 'Costs'], ['labs', 'Resources & Labs'], ['integrity', 'Integrity'], ['alerts', 'Alerts']];
function route() { const [path, q = ''] = window.location.hash.replace(/^#\/?/, '').split('?'); return { page: path || 'dashboard', query: Object.fromEntries(new URLSearchParams(q)) }; }

function App() {
  const [me, setMe] = useState(null), [ready, setReady] = useState(false), [r, setR] = useState(route()), [flash, setFlash] = useState(null), [tick, setTick] = useState(0);
  const loadMe = useCallback(async () => { try { const m = await api('/api/me'); setCsrf(m.csrf); setMe(m); } catch { setMe(null); } setReady(true); }, []);
  useEffect(() => { loadMe(); const h = () => setR(route()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, [loadMe]);
  const run = async (name) => {
    try { const out = await api('/api/action/' + name, { method: 'POST' }); setFlash({ ok: out.ok && !/PROBLEMS|failed|STILL/.test(out.message), text: out.message }); }
    catch (e) { setFlash({ ok: false, text: e.message }); }
    setTick((t) => t + 1); loadMe();
  };
  if (!ready) return null;
  if (!me) return <Login onLogin={async (res) => { setCsrf(res.csrf); await loadMe(); go('#/dashboard'); }} />;
  const logout = async () => { await api('/api/logout', { method: 'POST' }); setMe(null); };
  const props = { me: { ...me.user, project: me.project, can: me.can }, run, key_: tick, query: r.query };
  const Page = { dashboard: Dashboard, findings: Findings, costs: Costs, labs: LabsExplorer, integrity: Integrity, alerts: Alerts, history: History }[r.page] || Dashboard;
  return (<><div className="nav"><span className="brand">ChainVault FinOps</span>
    {NAV.map(([k, label]) => <a key={k} href={`#/${k}`} className={r.page === k ? 'on' : ''} onClick={() => setFlash(null)}>{label}{k === 'alerts' && me.criticalAlerts > 0 && <span className="badge">{me.criticalAlerts}</span>}</a>)}
    <span className="sp" /><span className="who">{me.user.name} · {me.user.role}</span><a href="#/" onClick={logout}>Log out</a></div>
    <main>{flash && <div className={`flash ${flash.ok ? 'ok' : 'error'}`}>{flash.text}</div>}<Page {...props} /></main></>);
}
createRoot(document.getElementById('root')).render(<App />);
