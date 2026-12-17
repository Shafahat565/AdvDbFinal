import React, { useEffect, useState } from 'react';
import { api, qs } from './api';
import { Gauge, Bars, Stacked, Line, SERVICE_COLORS } from './charts';

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const tm = (t) => (t || '').replace('T', ' ').slice(0, 19);
const short = (h, n = 8) => (h && h.length > n ? h.slice(0, n) + '…' : h || '');
export const go = (hash) => { window.location.hash = hash; };
const Sev = ({ v }) => <span className={`pill ${v}`}>{v}</span>;

// Run an API call whenever `key` changes; show a loading state until data arrives.
function useData(path, key) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => { let live = true; setData(null); api(path).then((d) => live && setData(d)).catch((e) => live && setError(e.message)); return () => { live = false; }; }, [path, key]);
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
  return (<div className="card login"><h1>ChainVault FinOps</h1><p className="muted">Sign in to continue</p>{err && <div className="flash error">{err}</div>}
    <form onSubmit={submit}><label>Username</label><input value={u} onChange={(e) => setU(e.target.value)} autoFocus /><label>Password</label>
      <input type="password" value={p} onChange={(e) => setP(e.target.value)} /><button className="navy" type="submit">Sign in</button></form>
    <p className="muted" style={{ marginTop: 14 }}>Demo accounts: analyst / analyst123, reviewer / reviewer123, admin / admin123</p></div>);
}

export function Dashboard({ me, run, key_ }) {
  const [d, error] = useData('/api/dashboard', key_); if (!d) return <Loading error={error} />;
  const { last, budget, coverage, top, verify, trend, titles } = d;
  return (<><h1>Dashboard</h1><p className="muted sub">Project <b>{me.project}</b>{last && <> · latest scan #{last.scanNo} at {tm(last.ts)} UTC</>}</p>
    {verify ? <div className={`banner ${verify.ok ? 'ok' : 'bad'}`}>{verify.ok ? `✔ Integrity OK: ${verify.layer2.ok} sealed batch(es) and ${verify.layer1.events} events match the witness`
      : `✖ TAMPERING OR DAMAGE DETECTED: ${verify.layer2.problems.length} batch problem(s), ${verify.layer1.issues.length} chain issue(s). Open the Integrity page.`} <span className="muted" style={{ fontWeight: 400 }}>· checked {tm(verify.finishedAt)}</span></div>
      : <div className="banner neutral">Integrity not verified yet in this session. Open the Integrity page and press “Verify now”.</div>}
    {!last ? <div className="card"><h2>No scan yet</h2><p>Load the demo data, then run a scan.</p><Controls me={me} run={run} items={['load', 'scan', 'fix1', 'fix2', 'seal']} /></div> : <>
      <div className="grid kpis">
        <div className="card" style={{ textAlign: 'center' }}><Gauge score={last.score} /><div className="l muted">FinOps health score</div></div>
        <div className="card kpi"><div className="l">Spend this month</div><div className={`v ${budget.variancePct > 0 ? 'red' : 'green'}`}>{money(budget.spent)}</div><div className="l">forecast {money(budget.forecast)} vs budget {money(budget.budget)} ({budget.variancePct > 0 ? '+' : ''}{Math.round(budget.variancePct)} %)</div></div>
        <div className="card kpi"><div className="l">Potential saving</div><div className="v green">{money(last.estimatedMonthlySaving)}</div><div className="l">per month (estimate)</div></div>
        <div className="card kpi"><div className="l">Tag coverage</div><div className={`v ${coverage >= 90 ? 'green' : 'orange'}`}>{coverage} %</div><div className="l">goal: 90 % or more</div></div>
        <div className="card kpi"><div className="l">Open findings</div><div className="v navy">{last.open}</div><div className="l">{last.bySeverity.High} high · {last.bySeverity.Medium} medium · {last.bySeverity.Low} low</div></div></div>
      <div className="grid two" style={{ marginTop: 14 }}>
        <div className="card"><h2>Score of the last scans</h2><Bars data={trend} /></div>
        <div className="card"><h2>Fix these first</h2><table><thead><tr><th>Rule</th><th>Resource</th><th>Severity</th><th>Saving / mo</th></tr></thead><tbody>
          {top.map((f) => <tr key={f.recordId}><td><a href={`#/history?record=${encodeURIComponent(f.recordId)}`}>{f.rule}</a></td><td>{f.resource}<div className="muted">{titles[f.rule]}</div></td><td><Sev v={f.severity} /></td><td>{f.monthlySaving ? money(f.monthlySaving) : '-'}</td></tr>)}</tbody></table>
          <p style={{ margin: '10px 0 0' }}><a href="#/findings">All findings →</a></p></div></div>
      <div className="card" style={{ marginTop: 14 }}><h2>Demo controls</h2><Controls me={me} run={run} items={['load', 'scan', 'fix1', 'fix2', 'seal']} />
        <p className="muted" style={{ margin: '8px 0 0' }}>Typical order: load → scan → apply fixes → scan again → seal → open Integrity and verify.</p></div></>}</>);
}

export function Findings({ query, key_ }) {
  const stage = query.stage || '', status = query.status || 'OPEN';
  const [d, error] = useData('/api/findings' + qs({ stage, status }), key_); if (!d) return <Loading error={error} />;
  const chip = (label, s, st) => <a key={label} href={`#/findings${qs({ stage: s, status: st })}`} className={(s === stage && st === status) || (label.startsWith('All') && !stage && st === status) ? 'on' : ''}>{label}</a>;
  return (<><h1>Findings</h1><p className="muted sub">Current state of every rule failure (the <code>findings_current</code> cache, rebuilt from the ledger).</p>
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

const QueryBox = ({ spec }) => spec ? (
  <div style={{ marginTop: 10, padding: '8px 10px', background: '#16202a', color: '#a8e6cf', borderRadius: 6, fontFamily: 'Consolas,monospace', fontSize: 12, overflowX: 'auto' }}>
    <div style={{ color: '#ffd166', fontSize: 11, marginBottom: 4 }}>{spec.lab} · {spec.operation}</div>
    <div>{spec.mongosh}</div>
  </div>
) : null;

export function LabsExplorer({ me, key_ }) {
  const [tab, setTab] = useState('queries');
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState({ type: '', env: '', region: '', complianceTags: '', tagMode: 'all', tagSize: '', checkRule: '', checkPassed: 'true', elemMatchMode: 'elemMatch', hasField: '', cpuType: '', sort: 'type_cpu', limit: '25' });
  const [resData, setResData] = useState(null);
  const [cleanupKind, setCleanupKind] = useState('old_snapshots');
  const [cleanupPrev, setCleanupPrev] = useState(null);
  const [polData, setPolData] = useState(null);
  const [polForm, setPolForm] = useState({ resourceId: 'web-prod-1', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High' });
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
    <h1>Resources & MongoDB Lab Explorer</h1>
    <p className="muted sub">Interactive workbench for CSC316 MongoDB coursework (Labs 1, 3, 4, 5, 10, 11). Every action displays the exact MongoDB query executed.</p>
    <div className="chips" style={{ marginBottom: 14 }}>
      {[['queries', 'Labs 1 & 3 · CRUD & Queries'], ['modeling', 'Lab 4 · Modeling & M:N'], ['patterns', 'Lab 5 · Schema Patterns'], ['concurrency', 'Lab 10 · Atomic $inc & OCC'], ['cluster', 'Lab 11 · Replica Set & CAP']].map(([k, label]) => (
        <a key={k} href="#/labs" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setTab(k); setMsg(null); }}>{label}</a>
      ))}
    </div>
    {msg && <div className={`flash ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}

    {tab === 'queries' && <>
      <div className="card">
        <h2>Lab 3 Query Builder (Nested Dot Notation, $in/$all/$size, $elemMatch, $exists, $type, Projection, Sort, Limit)</h2>
        <div className="actions" style={{ marginBottom: 10 }}>
          <input type="text" placeholder="tags.env (prod/dev/test)" value={q.env} onChange={(e) => setQ({ ...q, env: e.target.value })} />
          <input type="text" placeholder="ownerProfile.region" value={q.region} onChange={(e) => setQ({ ...q, region: e.target.value })} />
          <input type="text" placeholder="complianceTags (e.g. encrypted,backup)" value={q.complianceTags} onChange={(e) => setQ({ ...q, complianceTags: e.target.value })} />
          <select value={q.tagMode} onChange={(e) => setQ({ ...q, tagMode: e.target.value })}><option value="all">$all (AND)</option><option value="in">$in (OR)</option></select>
          <input type="number" placeholder="$size" style={{ width: 70 }} value={q.tagSize} onChange={(e) => setQ({ ...q, tagSize: e.target.value })} />
          <input type="text" placeholder="checkHistory rule (FO-04)" value={q.checkRule} onChange={(e) => setQ({ ...q, checkRule: e.target.value })} />
          <select value={q.elemMatchMode} onChange={(e) => setQ({ ...q, elemMatchMode: e.target.value })}><option value="elemMatch">$elemMatch (exact element)</option><option value="dot">dot notation (pitfall demo)</option></select>
          <select value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value })}><option value="type_cpu">Sort: type ASC, cpu DESC</option><option value="cpu_desc">Sort: cpu DESC</option><option value="id_asc">Sort: id ASC</option></select>
          <input type="number" style={{ width: 65 }} value={q.limit} onChange={(e) => setQ({ ...q, limit: e.target.value })} />
          <button className="navy" onClick={() => act(() => loadQueries(q))}>Run Query</button>
        </div>
        <QueryBox spec={lastQuery} />
        {resData && <table style={{ marginTop: 10 }}><thead><tr><th>Resource</th><th>Type</th><th>Env</th><th>Owner Profile (1:1)</th><th>CPU %</th><th>Compliance Tags</th></tr></thead><tbody>
          {resData.rows.map((r) => <tr key={r.resourceId}><td><b>{r.resourceId}</b></td><td>{r.type}</td><td>{(r.tags || {}).env || '-'}</td>
            <td className="muted">{r.ownerProfile ? `${r.ownerProfile.team} (${r.ownerProfile.region})` : '-'}</td>
            <td>{r.avgCpu7d ?? '-'}</td><td>{(r.complianceTags || []).join(', ')}</td></tr>)}
        </tbody></table>}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Lab 1 Safe Bulk Cleanup (Preview with find() before deleteMany())</h2>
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
      <div className="card">
        <h2>Lab 4 M:N Junction Collection (<code>policy_assignments</code>) & Unique Compound Index (E11000)</h2>
        <p className="muted">Unique index on <code>(resourceId, policyCode, quarter)</code> blocks duplicate assignments with MongoDB error E11000 (HTTP 409).</p>
        {me.can.load && <div className="actions" style={{ marginBottom: 10 }}>
          <input type="text" value={polForm.resourceId} onChange={(e) => setPolForm({ ...polForm, resourceId: e.target.value })} placeholder="resourceId" />
          <select value={polForm.policyCode} onChange={(e) => setPolForm({ ...polForm, policyCode: e.target.value })}>
            {polData.policies.map((p) => <option key={p.policyCode} value={p.policyCode}>{p.policyCode} — {p.title}</option>)}
          </select>
          <input type="text" style={{ width: 95 }} value={polForm.quarter} onChange={(e) => setPolForm({ ...polForm, quarter: e.target.value })} />
          <button className="navy" onClick={() => act(async () => { const r = await api('/api/policies/assign', { method: 'POST', body: polForm }); setMsg({ ok: true, text: `Assigned ${polForm.policyCode} to ${polForm.resourceId} (${polForm.quarter})` }); await loadPolicies(); return r; })}>Assign Policy (try twice for E11000!)</button>
        </div>}
        <QueryBox spec={lastQuery} />
        <table style={{ marginTop: 10 }}><thead><tr><th>Resource</th><th>Policy</th><th>Quarter</th><th>Priority</th><th>Assigned By</th></tr></thead><tbody>
          {polData.assignments.map((a, i) => <tr key={i}><td>{a.resourceId}</td><td><code>{a.policyCode}</code></td><td>{a.quarter}</td><td><Sev v={a.priority} /></td><td className="muted">{a.assignedBy}</td></tr>)}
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
          <h2>Lab 10 · Atomic <code>$inc</code> + Conditional <code>$gte</code> Guard</h2>
          <p className="muted">Available Reserve: <b>{money(budgetDoc.availableReserve || 0)}</b> · Allocated: <b>{money(budgetDoc.allocatedTotal || 0)}</b></p>
          <div className="actions">
            <input type="number" value={allocAmt} onChange={(e) => setAllocAmt(e.target.value)} style={{ width: 100 }} />
            {me.can.load && <button className="navy" onClick={() => act(async () => { const r = await api('/api/budgets/allocate', { method: 'POST', body: { amount: Number(allocAmt) } }); setBudgetDoc(r.budget); setMsg({ ok: true, text: `Allocated $${allocAmt} atomically. Remaining reserve: $${r.budget.availableReserve}` }); return r; })}>Allocate Reserve</button>}
          </div>
          <p className="muted" style={{ marginTop: 8 }}>Try an amount greater than the available reserve to see <code>matchedCount: 0</code> prevent negative balance atomically.</p>
        </div>
        <div className="card">
          <h2>Lab 10 · Optimistic Concurrency Control (OCC)</h2>
          <p className="muted">Current Budget: <b>{money(budgetDoc.monthlyBudget)}</b> · Current Version: <b>v{budgetDoc.version || 1}</b></p>
          <div className="actions">
            <input type="number" placeholder="expectedVersion" style={{ width: 85 }} value={occForm.expectedVersion} onChange={(e) => setOccForm({ ...occForm, expectedVersion: e.target.value })} />
            <input type="number" placeholder="monthlyBudget" style={{ width: 110 }} value={occForm.monthlyBudget} onChange={(e) => setOccForm({ ...occForm, monthlyBudget: e.target.value })} />
            {me.can.load && <button className="navy" onClick={() => act(async () => { const r = await api('/api/budgets', { method: 'PATCH', body: { expectedVersion: Number(occForm.expectedVersion), monthlyBudget: Number(occForm.monthlyBudget), alertThreshold: Number(occForm.alertThreshold) } }); setBudgetDoc(r.budget); setMsg({ ok: true, text: `Updated budget to $${r.budget.monthlyBudget} (version -> v${r.budget.version}). Submit again with old version to trigger 409 OCC Conflict!` }); return r; })}>Update with OCC</button>}
          </div>
        </div>
      </div>
      <QueryBox spec={lastQuery} />
    </>}

    {tab === 'cluster' && cluster && <>
      <div className="card">
        <h2>Lab 11 · Replica Set Topology, Read Preferences & CAP Theorem</h2>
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
