import React, { useEffect, useRef, useState } from 'react';
import { api, qs } from './api';
import { Gauge, Bars, Stacked, Line, SERVICE_COLORS } from './charts';

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const tm = (t) => (t || '').replace('T', ' ').slice(0, 19);
const short = (h, n = 8) => (h && h.length > n ? h.slice(0, n) + '…' : h || '');
export const go = (hash) => { window.location.hash = hash; };
const Sev = ({ v }) => <span className={`pill ${v}`}>{v}</span>;

function exportCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
}

// Run an API call whenever `path` or `key` changes; silently diff on background refreshes so there is ZERO flicker!
function useData(path, key) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  const lastPath = useRef(path), lastJson = useRef('');
  useEffect(() => {
    let live = true;
    if (lastPath.current !== path) { lastPath.current = path; lastJson.current = ''; setData(null); }
    api(path).then((d) => {
      if (!live) return;
      setError('');
      const snap = JSON.stringify(d);
      if (snap !== lastJson.current) { lastJson.current = snap; setData(d); }
    }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [path, key]);
  return [data, error];
}
const Loading = ({ error }) => <div className="muted">{error || 'Loading…'}</div>;

export function Controls({ me, items, run }) {
  const all = { load: ['1 · Load demo data', 'ghost'], scan: ['2 · Run scan', ''], fix1: ['3 · Apply quick fixes', 'ghost'], fix2: ['Apply all fixes', 'ghost'], seal: ['Seal now', 'navy'],
    verify: ['Verify now', 'navy'], backup: ['Backup now', 'ghost'], recover: ['Restore verified copies', 'green'], ack: ['Acknowledge alerts', 'ghost'] };
  return (<div className="actions">{items.filter((k) => me.can[k]).map((k) => <button key={k} className={all[k][1]} onClick={() => run(k)}>{all[k][0]}</button>)}</div>);
}

export function Login({ onLogin }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState('');
  const submit = async (e) => { e.preventDefault(); try { onLogin(await api('/api/login', { method: 'POST', body: { username: u, password: p } })); } catch (x) { setErr(x.message); } };
  const fill = (user, pw) => { setU(user); setP(pw); setErr(''); };
  return (
    <div className="auth-page">
      <div className="auth-hero">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="rail-logo" style={{ background: 'linear-gradient(135deg,#1D63ED,#0D1117)', border: '1px solid #38BDF8' }}>CV</div>
            <div><b style={{ fontSize: 18 }}>ChainVault</b><span className="brand-sub-tag">FinOps Engine</span></div>
          </div>
          <h1>Cloud FinOps Governance on a Tamper-Evident MongoDB Database</h1>
          <p>Detect cloud waste, track live Azure retail prices &amp; FX rates, run dynamic MongoDB CRUD, and cryptographically verify every audit record against an external witness.</p>
          <div className="auth-feats">
            <div className="auth-feat"><strong>Two-Layer Cryptographic Integrity</strong><span>SHA-256 per-record hash chains + minute Merkle batches anchored in an independent witness.</span></div>
            <div className="auth-feat"><strong>Live Cloud Pricing &amp; Dynamic CRUD</strong><span>Real-time Azure Retail Prices, live PKR/EUR/GBP FX conversion, and full Resource, Policy &amp; Offer CRUD.</span></div>
            <div className="auth-feat"><strong>ACID Transactions, OCC &amp; 4-Node Replica Set</strong><span>Snapshot transactions, atomic $inc + $gte guards, lock-free version OCC, and 120s delayed surgical recovery.</span></div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#94a3b8' }}>MERN Stack · MongoDB Replica Set rs0 · Zero-Dependency Witness</div>
      </div>
      <div className="auth-panel">
        <div className="auth-box">
          <h2 style={{ fontSize: 22, marginBottom: 4 }}>Sign in</h2>
          <p className="muted" style={{ marginTop: 0 }}>Enter your workspace credentials to continue</p>
          {err && <div className="flash error">{err}</div>}
          <form onSubmit={submit}>
            <label>Username</label><input value={u} onChange={(e) => setU(e.target.value)} autoFocus />
            <label>Password</label><input type="password" value={p} onChange={(e) => setP(e.target.value)} />
            <button className="navy" style={{ width: '100%', justifyContent: 'center', padding: 10, marginTop: 14, fontSize: 14 }} type="submit">Sign in</button>
          </form>
          <div style={{ marginTop: 16 }}>
            <div className="muted" style={{ fontSize: 11.5, fontWeight: 600 }}>Quick-fill demo accounts:</div>
            <div className="demo-chips">
              <button type="button" className="demo-chip" onClick={() => fill('admin', 'admin123')}>admin (Full + Recovery)</button>
              <button type="button" className="demo-chip" onClick={() => fill('analyst', 'analyst123')}>analyst (CRUD + Scan)</button>
              <button type="button" className="demo-chip" onClick={() => fill('reviewer', 'reviewer123')}>reviewer (Read-Only)</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Dashboard({ me, run, key_, fmtMoney = money }) {
  const [d, error] = useData('/api/dashboard', key_); if (!d) return <Loading error={error} />;
  const { last, budget, coverage, top, verify, trend, titles } = d;
  return (<><h1>Dashboard</h1><p className="muted sub">Project <b>{me.project}</b>{last && <> · latest scan #{last.scanNo} at {tm(last.ts)} UTC</>}</p>
    {verify ? <div className={`banner ${verify.ok ? 'ok' : 'bad'}`}>{verify.ok ? `✔ Integrity OK: ${verify.layer2.ok} sealed batch(es) and ${verify.layer1.events} events match the witness`
      : `✖ TAMPERING OR DAMAGE DETECTED: ${verify.layer2.problems.length} batch problem(s), ${verify.layer1.issues.length} chain issue(s). Open the Integrity page.`} <span className="muted" style={{ fontWeight: 400 }}>· checked {tm(verify.finishedAt)}</span></div>
      : <div className="banner neutral">Integrity not verified yet in this session. Open the Integrity page and press “Verify now”.</div>}
    {!last ? <div className="card"><h2>No scan yet</h2><p>Load the demo data, then run a scan.</p><Controls me={me} run={run} items={['load', 'scan', 'fix1', 'fix2', 'seal']} /></div> : <>
      <div className="grid kpis">
        <div className="card" style={{ textAlign: 'center' }}><Gauge score={last.score} /><div className="l muted" style={{ fontWeight: 600 }}>FinOps Health Score</div></div>
        <div className="card kpi kpi-card">
          <div className="kpi-top"><span className={`kpi-icon ${budget.variancePct > 0 ? 'red' : 'green'}`}>$</span><span className={`pill ${budget.variancePct > 0 ? 'OPEN' : 'ok'}`}>{budget.variancePct > 0 ? '+' : ''}{Math.round(budget.variancePct)}% vs budget</span></div>
          <div className="kpi-body"><div><div className="l">Spend this month</div><div className={`v ${budget.variancePct > 0 ? 'red' : 'green'}`}>{fmtMoney(budget.spent)}</div><div className="l">forecast {fmtMoney(budget.forecast)} / {fmtMoney(budget.budget)}</div></div>
            <svg className="spark" viewBox="0 0 74 34" fill="none"><path d="M2 28 C16 24, 24 14, 38 18 C50 21, 58 8, 72 4" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" /></svg></div>
        </div>
        <div className="card kpi kpi-card">
          <div className="kpi-top"><span className="kpi-icon amber">★</span><span className="pill ok">Monthly Est.</span></div>
          <div className="kpi-body"><div><div className="l">Potential saving</div><div className="v green">{fmtMoney(last.estimatedMonthlySaving)}</div><div className="l"><a href="#/offers">Compare live offers →</a></div></div>
            <svg className="spark" viewBox="0 0 74 34" fill="none"><path d="M2 26 C18 28, 28 18, 42 15 C54 12, 62 6, 72 5" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" /></svg></div>
        </div>
        <div className="card kpi kpi-card">
          <div className="kpi-top"><span className="kpi-icon blue">%</span><span className={`pill ${coverage >= 90 ? 'ok' : 'warn'}`}>Goal 90%+</span></div>
          <div className="kpi-body"><div><div className="l">Tag coverage</div><div className={`v ${coverage >= 90 ? 'green' : 'orange'}`}>{coverage} %</div><div className="l">{last.open} open ({last.bySeverity.High} high)</div></div>
            <svg className="spark" viewBox="0 0 74 34" fill="none"><path d="M2 24 C16 26, 28 20, 40 16 C52 12, 62 10, 72 6" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" /></svg></div>
        </div>
        <div className="card kpi kpi-card">
          <div className="kpi-top"><span className="kpi-icon red">!</span><span className="pill info">Open Issues</span></div>
          <div className="kpi-body"><div><div className="l">Open findings</div><div className="v navy">{last.open}</div><div className="l">{last.bySeverity.High}H · {last.bySeverity.Medium}M · {last.bySeverity.Low}L</div></div></div>
        </div>
      </div>
      <div className="grid two" style={{ marginTop: 14 }}>
        <div className="card"><h2>Score of the last scans</h2><Bars data={trend} /></div>
        <div className="card"><h2>Fix these first</h2><table><thead><tr><th>Rule</th><th>Resource</th><th>Severity</th><th>Saving / mo</th></tr></thead><tbody>
          {top.map((f) => <tr key={f.recordId}><td><a href={`#/history?record=${encodeURIComponent(f.recordId)}`}>{f.rule}</a></td><td>{f.resource}<div className="muted">{titles[f.rule]}</div></td><td><Sev v={f.severity} /></td><td>{f.monthlySaving ? fmtMoney(f.monthlySaving) : '-'}</td></tr>)}</tbody></table>
          <p style={{ margin: '10px 0 0' }}><a href="#/findings">All findings →</a></p></div></div>
      <div className="card" style={{ marginTop: 14 }}><h2>Demo controls</h2><Controls me={me} run={run} items={['load', 'scan', 'fix1', 'fix2', 'seal']} />
        <p className="muted" style={{ margin: '8px 0 0' }}>Typical order: load → scan → apply fixes → scan again → seal → open Integrity and verify.</p></div></>}</>);
}

export function Findings({ query, key_ }) {
  const stage = query.stage || '', status = query.status || 'OPEN';
  const [d, error] = useData('/api/findings' + qs({ stage, status }), key_); if (!d) return <Loading error={error} />;
  const chip = (label, s, st) => <a key={label} href={`#/findings${qs({ stage: s, status: st })}`} className={(s === stage && st === status) || (label.startsWith('All') && !stage && st === status) ? 'on' : ''}>{label}</a>;
  return (<><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
    <div><h1>Findings</h1><p className="muted sub">Current state of every rule failure (the <code>findings_current</code> cache, rebuilt from the ledger).</p></div>
    {d.rows.length > 0 && <button className="ghost sm" onClick={() => exportCsv('chainvault-findings.csv', ['Rule', 'Stage', 'Severity', 'Resource', 'Detail', 'MonthlySavingUSD', 'Status'], d.rows.map((f) => [f.rule, f.stage, f.severity, f.resource, f.detail, f.monthlySaving || 0, f.status]))}>⬇ Export CSV</button>}
  </div>
    <div className="chips" style={{ marginBottom: 12 }}>{chip(`All ${d.totalOpen}`, '', status)}{['Inform', 'Optimize', 'Operate'].map((s) => chip(`${s} ${d.counts[s]}`, s, status))}
      <a href={`#/findings${qs({ stage, status: 'OPEN' })}`} className={status === 'OPEN' ? 'on' : ''}>Open</a><a href={`#/findings${qs({ stage, status: 'ALL' })}`} className={status === 'ALL' ? 'on' : ''}>Open + fixed</a></div>
    <div className="card"><table><thead><tr><th>Rule</th><th>Check</th><th>Stage</th><th>Severity</th><th>Resource</th><th>Detail</th><th>Saving / mo</th><th>Status</th></tr></thead><tbody>
      {d.rows.length ? d.rows.map((f) => <tr key={f.recordId}><td><a href={`#/history?record=${encodeURIComponent(f.recordId)}`}>{f.rule}</a></td><td>{d.rules[f.rule].title}</td><td>{f.stage}</td><td><Sev v={f.severity} /></td><td>{f.resource}</td><td className="muted">{f.detail}</td><td>{f.monthlySaving ? money(f.monthlySaving) : '-'}</td><td><span className={`pill ${f.status}`}>{f.status}</span></td></tr>)
        : <tr><td colSpan="8" className="muted">Nothing here. Run a scan first.</td></tr>}</tbody></table></div>
    <details style={{ marginTop: 14 }}><summary>What do the rules mean?</summary><div className="card" style={{ marginTop: 8 }}><table><thead><tr><th>Rule</th><th>Why it matters</th><th>Typical fix</th></tr></thead><tbody>
      {Object.values(d.rules).map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.why}</td><td>{r.fix}</td></tr>)}</tbody></table></div></details></>);
}

export function Costs({ key_ }) {
  const [d, error] = useData('/api/costs', key_); if (!d) return <Loading error={error} />;
  const b = d.budget;
  return (<><h1>Costs</h1><p className="muted sub">Everything on this page is an aggregation pipeline over <code>cost_items</code>.</p>
    {b.variancePct > 0 && <div className="banner bad">Spend so far this month is {money(b.spent)}; the forecast for the whole month is {money(b.forecast)} against a budget of {money(b.budget)} ({b.variancePct > 0 ? '+' : ''}{Math.round(b.variancePct)} %){!b.alertThreshold && ' and no budget alert is set (FO-02)'}.</div>}
    <div className="grid cols2"><div className="card"><h2>Monthly cost by service</h2><Stacked monthly={d.monthly} budget={d.monthlyBudget} />
      <div className="legend">{Object.entries(SERVICE_COLORS).map(([k, c]) => <span key={k}><i style={{ background: c }} />{k}</span>)}</div></div>
      <div className="card"><h2>Who pays? Spend by <code>project</code> tag (last 30 days)</h2><table><thead><tr><th>Project tag</th><th>Resources</th><th>Cost</th></tr></thead><tbody>
        {d.alloc.map((a) => <tr key={a.project} className={a.project === 'UNTAGGED' ? 'bad' : ''}><td>{a.project}</td><td>{a.resources}</td><td>{money(a.cost)}</td></tr>)}</tbody></table>
        <p className="muted" style={{ margin: '8px 0 0' }}>Uses <code>$lookup</code> to join cost rows with the resource inventory. UNTAGGED = nobody can be asked to fix it.</p></div></div>
    <div className="card" style={{ marginTop: 14 }}><h2>Daily cost, last 30 days</h2><Line points={d.daily} spikes={d.spikes} /></div>
    <div className="card" style={{ marginTop: 14 }}><h2>Waste found: potential saving {money(d.saving)} per month</h2><table><thead><tr><th>Resource</th><th>Problem</th><th>Rule</th><th>Saving / mo</th></tr></thead><tbody>
      {d.waste.length ? d.waste.map((w) => <tr key={w.recordId}><td>{w.resource}</td><td className="muted">{w.detail}</td><td><a href={`#/history?record=${encodeURIComponent(w.recordId)}`}>{w.rule}</a></td><td>{money(w.monthlySaving)}</td></tr>)
        : <tr><td colSpan="4" className="muted">No open waste findings.</td></tr>}</tbody></table></div></>);
}

export function Integrity({ me, run, key_ }) {
  const [d, error] = useData('/api/integrity', key_), [rec, setRec] = useState(''), [seq, setSeq] = useState(1), [proof, setProof] = useState(null);
  if (!d) return <Loading error={error} />;
  const v = d.verify, pr = proof || d.proof;
  const prove = async (e) => { e.preventDefault(); setProof(await api('/api/prove' + qs({ record: rec, seq }))); };
  return (<><h1>Integrity</h1><p className="muted sub">Layer 1: hash chain per finding · Layer 2: one Merkle root per minute, anchored in a separate witness. Events in ledger: {d.nEvents} · Witness: {d.witnessUp ? <b className="green">online</b> : <b className="red">UNREACHABLE</b>}</p>
    {v ? <div className={`banner ${v.ok ? 'ok' : 'bad'}`}>{v.ok ? `✔ All checks passed (${tm(v.finishedAt)} UTC)` : `✖ TAMPER DETECTED: ${v.layer2.problems.length} batch problem(s) and ${v.layer1.issues.length} chain issue(s)${!v.layer2.witnessReachable ? ' · witness unreachable' : ''}`}</div>
      : <div className="banner neutral">Not verified yet. Press “Verify now”.</div>}
    <div style={{ marginBottom: 14 }}><Controls me={me} run={run} items={['verify', 'seal', 'backup', 'recover', 'ack']} /></div>
    <div className="card"><h2>Sealed batches (newest first)</h2><table><thead><tr><th>Minute (bucket)</th><th>Events</th><th>Merkle root</th><th>Witness receipt</th><th>Result</th></tr></thead><tbody>
      {d.batches.length ? d.batches.map((b) => <tr key={b.bucket} className={b.problems.length ? 'bad' : ''}><td>{b.bucket.replace('T', ' ')}</td><td>{b.count}</td><td className="mono">{short(b.root, 12)}</td><td>{b.receipt ? '✔' : '✖ missing'}</td>
        <td>{!v ? <span className="muted">not checked</span> : b.problems.length ? <span className="pill crit">{b.problems.join(', ')}</span> : <span className="pill ok">OK</span>}</td></tr>)
        : <tr><td colSpan="5" className="muted">No batch yet. Run a scan, then “Seal now”.</td></tr>}</tbody></table></div>
    {v && (v.layer2.problems.length > 0 || v.layer1.issues.length > 0) && <div className="card" style={{ marginTop: 14 }}><h2>Diagnosis</h2><table><thead><tr><th>Layer</th><th>Kind</th><th>Record</th><th>Seq</th><th>Detail</th></tr></thead><tbody>
      {v.layer2.problems.map((p, i) => <tr key={'a' + i} className="bad"><td>2</td><td><b>{p.kind}</b></td><td>{p.recordId || p.bucket}</td><td>{p.seq || ''}</td><td className="muted">{p.detail}{p.expected && <> · expected <code>{short(p.expected, 10)}</code></>}{p.found && <> · found <code>{short(p.found, 10)}</code></>}</td></tr>)}
      {v.layer1.issues.map((p, i) => <tr key={'b' + i} className="bad"><td>1</td><td><b>{p.problem}</b></td><td>{p.recordId}</td><td>{p.seq}</td><td className="muted">{p.detail}</td></tr>)}</tbody></table></div>}
    {v && <div className="card" style={{ marginTop: 14 }}><h2>Summary</h2><table><tbody><tr><th>Layer 1: chains</th><td>{v.layer1.chains}</td><th>events checked</th><td>{v.layer1.events}</td><th>issues</th><td>{v.layer1.issues.length}</td></tr>
      <tr><th>Layer 2: batches</th><td>{v.layer2.checked}</td><th>fully OK</th><td>{v.layer2.ok}</td><th>unsealed minutes</th><td>{v.layer2.unsealedBuckets.length}</td></tr></tbody></table></div>}
    <div className="card" style={{ marginTop: 14 }} id="proof"><h2>Prove one event (Merkle inclusion proof)</h2><form onSubmit={prove}>
      <input type="text" size="38" placeholder="demo-co/FO-04/vm-dev-02" value={rec} onChange={(e) => setRec(e.target.value)} required /> <input type="number" value={seq} min="1" style={{ width: 70 }} onChange={(e) => setSeq(e.target.value)} /> <button className="navy">Prove</button></form>
      {pr && <p style={{ margin: '10px 0 0' }}>{pr.ok ? <><span className="pill ok">PROVEN</span> {pr.record} #{pr.seq} is a leaf of batch {pr.bucket} · {pr.proofSteps} proof step(s) · root taken from the <b>{pr.rootFrom}</b> <code>{short(pr.root, 14)}</code></>
        : <><span className="pill crit">NOT PROVEN</span> {pr.error || 'proof does not match the root'}</>}</p>}</div></>);
}

export function Alerts({ key_ }) {
  const [d, error] = useData('/api/alerts', key_); if (!d) return <Loading error={error} />;
  const cls = { critical: 'crit', warning: 'warn', info: 'info' };
  return (<><h1>Alerts</h1><p className="muted sub">Raised by the change-stream monitor when anything touches the ledger other than an insert.</p>
    <div className="card"><table><thead><tr><th>Time (UTC)</th><th>Severity</th><th>Kind</th><th>Detail</th><th>Ack</th></tr></thead><tbody>
      {d.rows.length ? d.rows.map((a) => <tr key={a._id} className={a.severity === 'critical' && !a.ack ? 'bad' : ''}><td>{tm(a.ts)}</td><td><span className={`pill ${cls[a.severity]}`}>{a.severity}</span></td><td>{a.kind}</td><td className="muted">{JSON.stringify(a.detail)}{a.expected && ' (expected: recovery running)'}</td><td>{a.ack ? '✔' : ''}</td></tr>)
        : <tr><td colSpan="5" className="muted">No alerts. (Start <code>node scripts/runMonitor.js</code> to watch the ledger.)</td></tr>}</tbody></table></div></>);
}

export function History({ query, key_ }) {
  const rid = query.record || '', [val, setVal] = useState(rid), [d, error] = useData('/api/history' + qs({ record: rid }), key_);
  useEffect(() => setVal(rid), [rid]); if (!d) return <Loading error={error} />;
  return (<><h1>Finding history</h1><p className="muted sub">The hash chain of one finding: every event points back to the previous one.</p>
    <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => { e.preventDefault(); go('#/history' + qs({ record: val })); }}>
      <input type="text" size="46" value={val} onChange={(e) => setVal(e.target.value)} list="recs" placeholder="demo-co/FO-04/vm-dev-02" /><datalist id="recs">{d.known.map((k) => <option key={k} value={k} />)}</datalist> <button className="navy">Show</button></form>
    {d.events.length ? <div className="card"><h2>{rid}</h2><table><thead><tr><th>Seq</th><th>Type</th><th>When (UTC)</th><th>Actor</th><th>prevHash</th><th>entryHash</th><th>Chain</th></tr></thead><tbody>
      {d.events.map((e) => <tr key={e.seq} className={d.bad.includes(e.seq) ? 'bad' : ''}><td>{e.seq}</td><td>{e.type}</td><td>{tm(e.ts)}</td><td>{e.actor}</td><td className="mono">{short(e.prevHash, 10)}</td><td className="mono">{short(e.entryHash, 10)}</td>
        <td>{d.bad.includes(e.seq) ? <span className="pill crit">BROKEN</span> : <span className="pill ok">OK</span>}</td></tr>)}</tbody></table>
      <p className="muted" style={{ margin: '10px 0 0' }}>Latest payload: <code>{JSON.stringify(d.events[d.events.length - 1].payload)}</code></p></div> : rid ? <div className="card muted">No events for this record.</div> : null}</>);
}

const QueryBox = ({ spec }) => {
  const [copied, setCopied] = useState(false);
  if (!spec) return null;
  const copy = () => { navigator.clipboard && navigator.clipboard.writeText(spec.mongosh); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className="query-box">
      <div className="q-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{spec.lab} · {spec.operation}</span>
        <button type="button" className="ghost sm" style={{ background: '#1f2937', color: '#e5e7eb', borderColor: '#374151', padding: '2px 8px', fontSize: 11 }} onClick={copy}>
          {copied ? '✔ Copied' : 'Copy mongosh'}
        </button>
      </div>
      <div>{spec.mongosh}</div>
    </div>
  );
};

const EMPTY_Q = { type: '', env: '', region: '', complianceTags: '', tagMode: 'all', tagSize: '', checkRule: '', checkPassed: 'true', elemMatchMode: 'elemMatch', hasField: '', cpuType: '', sort: 'type_cpu', limit: '25' };
const QUERY_PRESETS = [
  ['⚡ Prod + $all (encrypted,backup)', { ...EMPTY_Q, env: 'prod', complianceTags: 'encrypted,backup', tagMode: 'all', sort: 'cpu_desc', limit: '5' }],
  ['⚡ $in (encrypted OR unverified)', { ...EMPTY_Q, complianceTags: 'encrypted,unverified', tagMode: 'in' }],
  ['⚡ $size = 3 tags', { ...EMPTY_Q, tagSize: '3' }],
  ['⚡ $elemMatch (FO-04 passed)', { ...EMPTY_Q, checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'elemMatch' }],
  ['⚠ Dot-Notation Pitfall (FO-04)', { ...EMPTY_Q, checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'dot' }],
  ['⚡ $exists (ageDays snapshots)', { ...EMPTY_Q, hasField: 'ageDays' }],
  ['⚡ $type (number avgCpu7d)', { ...EMPTY_Q, cpuType: 'number' }],
];

export function LabsExplorer({ me, key_ }) {
  const [tab, setTab] = useState('queries');
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState(EMPTY_Q);
  const [resData, setResData] = useState(null);
  const [showAddRes, setShowAddRes] = useState(false);
  const [newRes, setNewRes] = useState({ resourceId: '', type: 'vm', env: 'dev', team: 'web-team', region: 'us-east-1', size: 'medium', avgCpu7d: '25', peakCpu7d: '55', complianceTags: 'encrypted,monitored' });
  const [editRes, setEditRes] = useState(null);
  const [cleanupKind, setCleanupKind] = useState('old_snapshots');
  const [cleanupPrev, setCleanupPrev] = useState(null);
  const [polData, setPolData] = useState(null);
  const [polForm, setPolForm] = useState({ resourceId: 'web-prod-1', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High' });
  const [newPol, setNewPol] = useState({ policyCode: '', title: '', stage: 'Optimize', targetSavingPct: '30' });
  const [editPol, setEditPol] = useState(null);
  const [patData, setPatData] = useState(null);
  const [budgetDoc, setBudgetDoc] = useState(null);
  const [allocAmt, setAllocAmt] = useState('100');
  const [occForm, setOccForm] = useState({ expectedVersion: '1', monthlyBudget: '1500', alertThreshold: '0.8' });
  const [cluster, setCluster] = useState(null);
  const [readPref, setReadPref] = useState('primary');
  const [lastQuery, setLastQuery] = useState(null);

  const loadQueries = async (params = q) => { const d = await api('/api/resources' + qs(params)); setResData(d); setLastQuery(d.querySpec); };
  const loadPolicies = async () => { const d = await api('/api/policies'); setPolData(d); setLastQuery(d.querySpec); };
  const loadPatterns = async () => { const d = await api('/api/patterns'); setPatData(d); };
  const loadBudget = async () => { const d = await api('/api/budgets'); setBudgetDoc(d.budget); if (d.budget) setOccForm((f) => ({ ...f, expectedVersion: String(d.budget.version || 1), monthlyBudget: String(d.budget.monthlyBudget || 1400) })); };
  const loadCluster = async (pref = readPref) => { const d = await api('/api/cluster' + qs({ readPref: pref })); setCluster(d); setLastQuery(d.querySpec); };

  useEffect(() => {
    if (tab === 'queries') loadQueries().catch(() => {});
    if (tab === 'modeling') loadPolicies().catch(() => {});
    if (tab === 'patterns') loadPatterns().catch(() => {});
    if (tab === 'concurrency') loadBudget().catch(() => {});
    if (tab === 'cluster') loadCluster().catch(() => {});
  }, [tab, key_]);

  const act = async (fn) => {
    setMsg(null);
    try { const r = await fn(); if (r && r.querySpec) setLastQuery(r.querySpec); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  return (<>
    <h1>DB Query &amp; Architecture Studio</h1>
    <p className="muted sub">Interactive MongoDB workbench for CRUD, advanced querying, data modeling, schema design patterns, concurrency control, and replica-set consistency. Every action displays the exact <code>mongosh</code> query executed.</p>
    <div className="chips" style={{ marginBottom: 14 }}>
      {[['queries', 'CRUD & Advanced Queries'], ['modeling', 'Data Modeling & M:N'], ['patterns', 'Schema Design Patterns'], ['concurrency', 'Atomicity & OCC'], ['cluster', 'Replica Set & CAP']].map(([k, label]) => (
        <a key={k} href="#/labs" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setTab(k); setMsg(null); }}>{label}</a>
      ))}
    </div>
    {msg && <div className={`flash ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}

    {tab === 'queries' && <>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Dynamic Resource Inventory CRUD &amp; Query Builder</h2>
          {me.can.load && <button className="teal sm" onClick={() => setShowAddRes((s) => !s)}>{showAddRes ? 'Close Form' : '+ Add Resource (insertOne)'}</button>}
        </div>
        {showAddRes && (
          <form style={{ marginBottom: 12, padding: 12, background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--border)' }} onSubmit={(e) => {
            e.preventDefault();
            act(async () => {
              const r = await api('/api/resources', { method: 'POST', body: { ...newRes, complianceTags: newRes.complianceTags.split(',').map((x) => x.trim()).filter(Boolean) } });
              setMsg({ ok: true, text: `Inserted resource '${newRes.resourceId}' into MongoDB! Run Scan to evaluate FinOps rules.` });
              setShowAddRes(false);
              setNewRes({ resourceId: '', type: 'vm', env: 'dev', team: 'web-team', region: 'us-east-1', size: 'medium', avgCpu7d: '25', peakCpu7d: '55', complianceTags: 'encrypted,monitored' });
              await loadQueries(q);
              return r;
            });
          }}>
            <div className="actions">
              <input type="text" required placeholder="resourceId (e.g. vm-app-9)" value={newRes.resourceId} onChange={(e) => setNewRes({ ...newRes, resourceId: e.target.value })} />
              <select value={newRes.type} onChange={(e) => setNewRes({ ...newRes, type: e.target.value })}><option value="vm">vm</option><option value="disk">disk</option><option value="snapshot">snapshot</option><option value="bucket">bucket</option><option value="lb">lb</option></select>
              <input type="text" placeholder="env (prod/dev/test)" style={{ width: 100 }} value={newRes.env} onChange={(e) => setNewRes({ ...newRes, env: e.target.value })} />
              <input type="text" placeholder="region" style={{ width: 105 }} value={newRes.region} onChange={(e) => setNewRes({ ...newRes, region: e.target.value })} />
              <input type="number" placeholder="avgCpu %" style={{ width: 85 }} value={newRes.avgCpu7d} onChange={(e) => setNewRes({ ...newRes, avgCpu7d: e.target.value })} />
              <input type="text" placeholder="complianceTags (csv)" value={newRes.complianceTags} onChange={(e) => setNewRes({ ...newRes, complianceTags: e.target.value })} />
              <button className="green sm" type="submit">Insert Resource</button>
            </div>
          </form>
        )}
        <div style={{ marginBottom: 10, padding: '8px 10px', background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--border-soft)' }}>
          <div className="muted" style={{ fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase' }}>1-Click MongoDB Query Operator Presets</div>
          <div className="actions">
            {QUERY_PRESETS.map(([label, preset]) => (
              <button key={label} type="button" className="ghost sm" onClick={() => { setQ(preset); act(() => loadQueries(preset)); }}>{label}</button>
            ))}
            <button type="button" className="ghost sm" onClick={() => { setQ(EMPTY_Q); act(() => loadQueries(EMPTY_Q)); }}>↺ Reset</button>
            {resData && resData.rows.length > 0 && <button type="button" className="ghost sm" onClick={() => exportCsv('chainvault-resources.csv', ['ResourceId', 'Type', 'Env', 'Team', 'Region', 'AvgCpu7d', 'ComplianceTags'], resData.rows.map((r) => [r.resourceId, r.type, (r.tags || {}).env || '', (r.ownerProfile || {}).team || '', (r.ownerProfile || {}).region || '', r.avgCpu7d ?? '', (r.complianceTags || []).join('|')]))}>⬇ Export CSV</button>}
          </div>
        </div>
        <div className="actions" style={{ marginBottom: 10 }}>
          <select value={q.type} onChange={(e) => setQ({ ...q, type: e.target.value })}><option value="">Any Type</option><option value="vm">vm</option><option value="disk">disk</option><option value="snapshot">snapshot</option><option value="bucket">bucket</option><option value="lb">lb</option></select>
          <select value={q.env} onChange={(e) => setQ({ ...q, env: e.target.value })}><option value="">Any tags.env</option><option value="prod">prod</option><option value="stage">stage</option><option value="dev">dev</option><option value="test">test</option></select>
          <select value={q.region} onChange={(e) => setQ({ ...q, region: e.target.value })}><option value="">Any Region</option><option value="us-east-1">us-east-1</option><option value="eu-west-1">eu-west-1</option><option value="ap-south-1">ap-south-1</option><option value="eu-central-1">eu-central-1</option></select>
          <input type="text" placeholder="complianceTags (csv)" style={{ width: 155 }} value={q.complianceTags} onChange={(e) => setQ({ ...q, complianceTags: e.target.value })} />
          <select value={q.tagMode} onChange={(e) => setQ({ ...q, tagMode: e.target.value })}><option value="all">$all (AND)</option><option value="in">$in (OR)</option></select>
          <input type="number" placeholder="$size" style={{ width: 68 }} value={q.tagSize} onChange={(e) => setQ({ ...q, tagSize: e.target.value })} />
          <select value={q.checkRule} onChange={(e) => setQ({ ...q, checkRule: e.target.value })}><option value="">Any checkHistory</option><option value="FO-01">FO-01</option><option value="FO-04">FO-04</option><option value="FO-06">FO-06</option><option value="FO-07">FO-07</option></select>
          <select value={q.elemMatchMode} onChange={(e) => setQ({ ...q, elemMatchMode: e.target.value })}><option value="elemMatch">$elemMatch</option><option value="dot">dot (pitfall)</option></select>
          <select value={q.hasField} onChange={(e) => setQ({ ...q, hasField: e.target.value })}><option value="">Any $exists</option><option value="ageDays">$exists: ageDays</option><option value="attachedTo">$exists: attachedTo</option><option value="avgCpu7d">$exists: avgCpu7d</option></select>
          <select value={q.cpuType} onChange={(e) => setQ({ ...q, cpuType: e.target.value })}><option value="">Any $type</option><option value="number">$type: number</option></select>
          <select value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value })}><option value="type_cpu">Sort: type, cpu ↓</option><option value="cpu_desc">Sort: cpu ↓</option><option value="id_asc">Sort: id ↑</option></select>
          <input type="number" style={{ width: 60 }} value={q.limit} onChange={(e) => setQ({ ...q, limit: e.target.value })} />
          <button className="navy" onClick={() => act(() => loadQueries(q))}>Run Query</button>
        </div>
        <QueryBox spec={lastQuery} />
        {resData && <div className="muted" style={{ marginTop: 8 }}>Matched <b>{resData.totalMatched}</b> document(s) (showing {resData.rows.length}){q.checkRule === 'FO-04' && q.elemMatchMode === 'dot' && <span className="red"> · Notice vm-dev-02 falsely matched because FO-01 passed while FO-04 failed!</span>}</div>}
        {resData && <table style={{ marginTop: 10 }}><thead><tr><th>Resource</th><th>Type</th><th>Env</th><th>Owner Profile (1:1)</th><th>CPU %</th><th>Compliance Tags</th>{me.can.load && <th>Actions</th>}</tr></thead><tbody>
          {resData.rows.map((r) => (
            <tr key={r.resourceId}>
              <td><b>{r.resourceId}</b></td><td><span className="pill Low">{r.type}</span></td>
              <td>{editRes && editRes.resourceId === r.resourceId ? <input type="text" style={{ width: 70 }} value={editRes.env} onChange={(e) => setEditRes({ ...editRes, env: e.target.value })} /> : ((r.tags || {}).env || '-')}</td>
              <td className="muted">{editRes && editRes.resourceId === r.resourceId ? <input type="text" style={{ width: 105 }} value={editRes.region} onChange={(e) => setEditRes({ ...editRes, region: e.target.value })} /> : (r.ownerProfile ? `${r.ownerProfile.team} (${r.ownerProfile.region})` : '-')}</td>
              <td>{editRes && editRes.resourceId === r.resourceId ? <input type="number" style={{ width: 65 }} value={editRes.avgCpu7d} onChange={(e) => setEditRes({ ...editRes, avgCpu7d: e.target.value })} /> : (r.avgCpu7d ?? '-')}</td>
              <td>{(r.complianceTags || []).map((t) => <span key={t} className="pill tag-pill" style={{ marginRight: 4 }}>{t}</span>)}</td>
              {me.can.load && <td>{editRes && editRes.resourceId === r.resourceId ? (
                <div className="actions">
                  <button className="green sm" onClick={() => act(async () => { const res = await api('/api/resources/' + encodeURIComponent(r.resourceId), { method: 'PATCH', body: { env: editRes.env, region: editRes.region, ...(editRes.avgCpu7d !== '' ? { avgCpu7d: Number(editRes.avgCpu7d) } : {}) } }); setEditRes(null); setMsg({ ok: true, text: `Updated ${r.resourceId} via dot-notation $set!` }); await loadQueries(q); return res; })}>Save</button>
                  <button className="ghost sm" onClick={() => setEditRes(null)}>Cancel</button>
                </div>
              ) : (
                <div className="actions">
                  <button className="ghost sm" onClick={() => setEditRes({ resourceId: r.resourceId, env: (r.tags || {}).env || '', region: (r.ownerProfile || {}).region || '', avgCpu7d: r.avgCpu7d ?? '' })}>Edit</button>
                  <button className="ghost sm red" onClick={() => act(async () => { const res = await api('/api/resources/' + encodeURIComponent(r.resourceId), { method: 'DELETE' }); setMsg({ ok: true, text: `Deleted ${r.resourceId} (deletedCount: ${res.deletedCount}).` }); await loadQueries(q); return res; })}>Delete</button>
                </div>
              )}</td>}
            </tr>
          ))}
        </tbody></table>}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Safe Bulk Cleanup (Preview with <code>find()</code> before <code>deleteMany()</code>)</h2>
        <div className="actions">
          <select value={cleanupKind} onChange={(e) => setCleanupKind(e.target.value)}>
            <option value="old_snapshots">Old snapshots (ageDays &gt; 90)</option>
            <option value="idle_vms">Idle VMs (avgCpu7d &lt; 5)</option>
            <option value="unattached_disks">Unattached disks (attachedTo: null)</option>
          </select>
          <button className="ghost" onClick={() => act(async () => { const d = await api('/api/resources/cleanup/preview', { method: 'POST', body: { kind: cleanupKind } }); setCleanupPrev(d); return d; })}>1 · Preview (find)</button>
          {me.can.load && <button className="red" onClick={() => act(async () => { const d = await api('/api/resources/cleanup/execute', { method: 'POST', body: { kind: cleanupKind } }); setMsg({ ok: true, text: `Deleted ${d.deletedCount} resource(s). Remaining: ${d.remaining}` }); setCleanupPrev(null); await loadQueries(q); return d; })}>2 · Execute (deleteMany)</button>}
        </div>
        {cleanupPrev && <p className="muted" style={{ marginTop: 8 }}>Preview matched <b>{cleanupPrev.count}</b> doc(s): {cleanupPrev.matches.map((m) => m.resourceId).join(', ') || 'none'}</p>}
      </div>
    </>}

    {tab === 'modeling' && polData && <>
      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Master FinOps Policies CRUD (<code>finops_policies</code>)</h2>
        {me.can.load && <form className="actions" style={{ marginBottom: 10 }} onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const r = await api('/api/policies', { method: 'POST', body: newPol });
            setMsg({ ok: true, text: `Created policy ${r.policy.policyCode} in MongoDB.` });
            setNewPol({ policyCode: '', title: '', stage: 'Optimize', targetSavingPct: '30' });
            await loadPolicies(); return r;
          });
        }}>
          <input type="text" required placeholder="Code (e.g. POL-GPU)" style={{ width: 130 }} value={newPol.policyCode} onChange={(e) => setNewPol({ ...newPol, policyCode: e.target.value })} />
          <input type="text" required placeholder="Policy Title" style={{ minWidth: 220 }} value={newPol.title} onChange={(e) => setNewPol({ ...newPol, title: e.target.value })} />
          <select value={newPol.stage} onChange={(e) => setNewPol({ ...newPol, stage: e.target.value })}><option>Inform</option><option>Optimize</option><option>Operate</option></select>
          <input type="number" placeholder="Target %" style={{ width: 85 }} value={newPol.targetSavingPct} onChange={(e) => setNewPol({ ...newPol, targetSavingPct: e.target.value })} />
          <button className="teal sm" type="submit">+ Create Policy</button>
        </form>}
        <table><thead><tr><th>Code</th><th>Title</th><th>Stage</th><th>Target Saving</th>{me.can.load && <th>Actions</th>}</tr></thead><tbody>
          {polData.policies.map((p) => (
            <tr key={p.policyCode}>
              <td><code>{p.policyCode}</code></td>
              <td>{editPol && editPol.policyCode === p.policyCode ? <input type="text" value={editPol.title} onChange={(e) => setEditPol({ ...editPol, title: e.target.value })} /> : p.title}</td>
              <td><span className="pill tag-pill">{p.stage}</span></td>
              <td>{editPol && editPol.policyCode === p.policyCode ? <input type="number" style={{ width: 70 }} value={editPol.targetSavingPct} onChange={(e) => setEditPol({ ...editPol, targetSavingPct: e.target.value })} /> : `${p.targetSavingPct ?? 0}%`}</td>
              {me.can.load && <td>{editPol && editPol.policyCode === p.policyCode ? (
                <div className="actions">
                  <button className="green sm" onClick={() => act(async () => { const r = await api('/api/policies/' + encodeURIComponent(p.policyCode), { method: 'PATCH', body: { title: editPol.title, targetSavingPct: Number(editPol.targetSavingPct) } }); setEditPol(null); setMsg({ ok: true, text: `Updated policy ${p.policyCode}.` }); await loadPolicies(); return r; })}>Save</button>
                  <button className="ghost sm" onClick={() => setEditPol(null)}>Cancel</button>
                </div>
              ) : (
                <div className="actions">
                  <button className="ghost sm" onClick={() => setEditPol({ ...p })}>Edit</button>
                  <button className="ghost sm red" onClick={() => act(async () => { const r = await api('/api/policies/' + encodeURIComponent(p.policyCode), { method: 'DELETE' }); setMsg({ ok: true, text: `Deleted policy ${p.policyCode} & unlinked ${r.unlinkedAssignments} assignment(s).` }); await loadPolicies(); return r; })}>Delete</button>
                </div>
              )}</td>}
            </tr>
          ))}
        </tbody></table>
      </div>
      <div className="card">
        <h2>M:N Junction Collection (<code>policy_assignments</code>) &amp; Unique Compound Index (E11000)</h2>
        <p className="muted">Unique index on <code>(resourceId, policyCode, quarter)</code> blocks duplicate assignments with MongoDB error E11000 (HTTP 409).</p>
        {me.can.load && <div className="actions" style={{ marginBottom: 10 }}>
          <input type="text" value={polForm.resourceId} onChange={(e) => setPolForm({ ...polForm, resourceId: e.target.value })} placeholder="resourceId" />
          <select value={polForm.policyCode} onChange={(e) => setPolForm({ ...polForm, policyCode: e.target.value })}>
            {polData.policies.map((p) => <option key={p.policyCode} value={p.policyCode}>{p.policyCode} — {p.title}</option>)}
          </select>
          <input type="text" style={{ width: 95 }} value={polForm.quarter} onChange={(e) => setPolForm({ ...polForm, quarter: e.target.value })} />
          <select value={polForm.priority} onChange={(e) => setPolForm({ ...polForm, priority: e.target.value })}><option>High</option><option>Medium</option><option>Low</option></select>
          <button className="navy" onClick={() => act(async () => { const r = await api('/api/policies/assign', { method: 'POST', body: polForm }); setMsg({ ok: true, text: `Assigned ${polForm.policyCode} to ${polForm.resourceId} (${polForm.quarter})` }); await loadPolicies(); return r; })}>Assign Policy (try twice for E11000!)</button>
        </div>}
        <QueryBox spec={lastQuery} />
        <table style={{ marginTop: 10 }}><thead><tr><th>Resource</th><th>Policy</th><th>Quarter</th><th>Priority</th><th>Assigned By</th>{me.can.load && <th>Action</th>}</tr></thead><tbody>
          {polData.assignments.map((a, i) => <tr key={i}><td><b>{a.resourceId}</b></td><td><code>{a.policyCode}</code></td><td>{a.quarter}</td><td><Sev v={a.priority} /></td><td className="muted">{a.assignedBy}</td>
            {me.can.load && <td><button className="ghost sm red" onClick={() => act(async () => { const r = await api('/api/policies/unassign', { method: 'POST', body: { resourceId: a.resourceId, policyCode: a.policyCode, quarter: a.quarter } }); setMsg({ ok: true, text: `Unassigned ${a.policyCode} from ${a.resourceId} (${a.quarter}).` }); await loadPolicies(); return r; })}>Unassign</button></td>}
          </tr>)}
        </tbody></table>
      </div>
    </>}

    {tab === 'patterns' && patData && <>
      <div className="grid cols2">
        <div className="card"><h2>Computed Pattern (<code>project_stats</code>)</h2>
          <p className="muted">Atomically refreshed on every scan using a single aggregation-pipeline update.</p>
          <pre style={{ fontSize: 12, background: '#f4f6f9', padding: 10, borderRadius: 6 }}>{JSON.stringify(patData.computed, null, 2)}</pre></div>
        <div className="card"><h2>Subset Pattern (<code>dashboard_views</code>)</h2>
          <p className="muted">Stores only top 5 open findings for 1-read dashboard loads while full history stays in <code>findings_current</code>.</p>
          <pre style={{ fontSize: 12, background: '#f4f6f9', padding: 10, borderRadius: 6 }}>{JSON.stringify(patData.subset, null, 2)}</pre></div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Bucket Pattern (<code>metric_buckets</code>, capacity = {patData.maxBucketSize} readings/bucket)</h2>
        {me.can.load && <button className="navy" style={{ marginBottom: 10 }} onClick={() => act(async () => { const r = await api('/api/metrics', { method: 'POST', body: { resourceId: 'web-prod-1', cpuPct: Math.round(45 + Math.random() * 25), costRate: 0.17 } }); setMsg({ ok: true, text: r.rolledOver ? `Bucket full! Rolled over to bucket #${r.bucket.bucketNo}` : `Appended reading to bucket #${r.bucket.bucketNo} (count=${r.bucket.count}/${patData.maxBucketSize})` }); await loadPatterns(); return r; })}>Append Telemetry Reading ($push + $inc)</button>}
        <QueryBox spec={lastQuery} />
        <table><thead><tr><th>Resource</th><th>Day</th><th>Bucket #</th><th>Count</th><th>Readings</th></tr></thead><tbody>
          {patData.buckets.map((b, i) => <tr key={i}><td>{b.resourceId}</td><td>{b.day}</td><td><b>#{b.bucketNo}</b></td><td>{b.count} / {patData.maxBucketSize}</td><td className="muted">{b.readings.map((x) => `${x.time}:${x.cpuPct}%`).join(' · ')}</td></tr>)}
        </tbody></table>
      </div>
    </>}

    {tab === 'concurrency' && budgetDoc && <>
      <div className="grid cols2">
        <div className="card">
          <h2>Atomic <code>$inc</code> + Conditional <code>$gte</code> Guard</h2>
          <p className="muted">Available Reserve: <b>{money(budgetDoc.availableReserve || 0)}</b> · Allocated: <b>{money(budgetDoc.allocatedTotal || 0)}</b></p>
          <div className="actions">
            <input type="number" value={allocAmt} onChange={(e) => setAllocAmt(e.target.value)} style={{ width: 95 }} />
            {me.can.load && <button className="navy sm" onClick={() => act(async () => { const r = await api('/api/budgets/allocate', { method: 'POST', body: { amount: Number(allocAmt) } }); setBudgetDoc(r.budget); setMsg({ ok: true, text: `Allocated $${allocAmt} atomically. Remaining reserve: $${r.budget.availableReserve}` }); return r; })}>Allocate Reserve</button>}
            {me.can.load && <button className="teal sm" onClick={() => act(async () => { const r = await api('/api/budgets/topup', { method: 'POST', body: { amount: 200 } }); setBudgetDoc(r.budget); setMsg({ ok: true, text: `Topped up +$200 atomically ($inc). Available reserve: $${r.budget.availableReserve}` }); return r; })}>+ Top Up $200</button>}
            {me.can.load && <button className="ghost sm red" onClick={() => act(async () => { return await api('/api/budgets/allocate', { method: 'POST', body: { amount: 99999 } }); })}>⚡ Test Over-Alloc (409)</button>}
          </div>
          <p className="muted" style={{ marginTop: 8 }}>Try an amount greater than the available reserve to see <code>matchedCount: 0</code> prevent negative balance atomically.</p>
        </div>
        <div className="card">
          <h2>Optimistic Concurrency Control (OCC — <code>version</code> field)</h2>
          <p className="muted">Current Budget: <b>{money(budgetDoc.monthlyBudget)}</b> · Current Version: <b>v{budgetDoc.version || 1}</b></p>
          <div className="actions">
            <input type="number" placeholder="expectedVersion" style={{ width: 80 }} value={occForm.expectedVersion} onChange={(e) => setOccForm({ ...occForm, expectedVersion: e.target.value })} />
            <input type="number" placeholder="monthlyBudget" style={{ width: 105 }} value={occForm.monthlyBudget} onChange={(e) => setOccForm({ ...occForm, monthlyBudget: e.target.value })} />
            {me.can.load && <button className="navy sm" onClick={() => act(async () => { const r = await api('/api/budgets', { method: 'PATCH', body: { expectedVersion: Number(occForm.expectedVersion), monthlyBudget: Number(occForm.monthlyBudget), alertThreshold: Number(occForm.alertThreshold) } }); setBudgetDoc(r.budget); setMsg({ ok: true, text: `Updated budget to $${r.budget.monthlyBudget} (version -> v${r.budget.version}). Click again without changing version for 409!` }); return r; })}>Update with OCC</button>}
            {me.can.load && <button className="ghost sm red" onClick={() => act(async () => { return await api('/api/budgets', { method: 'PATCH', body: { expectedVersion: Math.max(1, (budgetDoc.version || 2) - 1), monthlyBudget: 1999 } }); })}>⚡ Test Stale Version (409)</button>}
          </div>
        </div>
      </div>
      <QueryBox spec={lastQuery} />
    </>}

    {tab === 'cluster' && cluster && <>
      <div className="card">
        <h2>Replica Set Topology, Read Preferences &amp; CAP Theorem</h2>
        <div className="actions" style={{ marginBottom: 10 }}>
          <select value={readPref} onChange={(e) => { setReadPref(e.target.value); loadCluster(e.target.value); }}>
            <option value="primary">readPref("primary") — Strong Consistency</option>
            <option value="secondaryPreferred">readPref("secondaryPreferred") — Eventual Consistency / Read Scaling</option>
          </select>
        </div>
        <QueryBox spec={lastQuery} />
        <table style={{ marginTop: 10 }}><thead><tr><th>Member</th><th>Role</th><th>Health</th><th>Notes</th></tr></thead><tbody>
          {cluster.replSet.members.map((m) => <tr key={m.name}><td><code>{m.name}</code></td><td><b>{m.state}</b></td><td>{m.health ? 'UP' : 'DOWN'}</td><td className="muted">{m.hidden ? 'Hidden, non-voting, 120s delayed (recovery)' : 'Voting member (majority = 2 of 3)'}</td></tr>)}
        </tbody></table>
        <div style={{ marginTop: 12 }} className="muted">
          <div><b>Ledger & Budgets (CP):</b> {cluster.capProfile.ledgerAndBudgets}</div>
          <div><b>Analytics Reads (AP-leaning):</b> {cluster.capProfile.analyticsReads}</div>
        </div>
      </div>
    </>}
  </>);
}
