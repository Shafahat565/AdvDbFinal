import React, { useEffect, useState } from 'react';
import { api, qs } from './api';

export function OffersDashboard({ me, fmtMoney, fx, onFxChange, key_ }) {
  const [data, setData] = useState(null);
  const [releases, setReleases] = useState([]);
  const [syncInfo, setSyncInfo] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState(null);
  const [lastQuery, setLastQuery] = useState(null);
  const [filters, setFilters] = useState({ search: '', category: '', bookmarked: '', sort: 'price_asc' });
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ offerId: '', provider: 'AWS', category: 'Commitment', skuName: '', region: 'us-east-1', monthlyUSD: '45', discountPct: '35', notes: '' });
  const [editing, setEditing] = useState(null);

  const load = async (f = filters) => {
    const d = await api('/api/offers' + qs(f));
    setData(d);
    setLastQuery(d.querySpec);
    if (d.fx && d.fx.rates) onFxChange && onFxChange(d.fx);
  };

  useEffect(() => { load().catch((e) => setMsg({ ok: false, text: e.message })); }, [key_]);

  const syncLive = async () => {
    setSyncing(true); setMsg(null);
    try {
      const r = await api('/api/offers/sync', { method: 'POST' });
      setSyncInfo(`Synced ${r.synced} live offers from ${r.liveSource} · FX: ${r.fx.source}`);
      if (r.releases) setReleases(r.releases);
      if (r.fx && r.fx.rates) onFxChange && onFxChange(r.fx);
      setLastQuery(r.querySpec);
      setMsg({ ok: true, text: `Live sync complete: ${r.synced} cloud offers upserted into MongoDB (cloud_offers).` });
      await load(filters);
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setSyncing(false);
  };

  const create = async (e) => {
    e.preventDefault(); setMsg(null);
    try {
      const r = await api('/api/offers', { method: 'POST', body: form });
      setLastQuery(r.querySpec);
      setMsg({ ok: true, text: `Created offer ${r.offer.offerId} in MongoDB.` });
      setShowAdd(false);
      setForm({ offerId: '', provider: 'AWS', category: 'Commitment', skuName: '', region: 'us-east-1', monthlyUSD: '45', discountPct: '35', notes: '' });
      await load(filters);
    } catch (e2) { setMsg({ ok: false, text: e2.message }); }
  };

  const patchOffer = async (offerId, body, label) => {
    setMsg(null);
    try {
      const r = await api('/api/offers/' + encodeURIComponent(offerId), { method: 'PATCH', body });
      setLastQuery(r.querySpec);
      setMsg({ ok: true, text: label || `Updated ${offerId}` });
      setEditing(null);
      await load(filters);
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  const removeOffer = async (offerId) => {
    setMsg(null);
    try {
      const r = await api('/api/offers/' + encodeURIComponent(offerId), { method: 'DELETE' });
      setLastQuery(r.querySpec);
      setMsg({ ok: true, text: `Deleted offer ${offerId} (deletedCount: ${r.deletedCount}).` });
      await load(filters);
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  const stats = data ? data.stats : { total: 0, bookmarked: 0, applied: 0, avgDiscount: 0, estAppliedSavings: 0 };

  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
      <div>
        <h1>Cloud Offers & Live Pricing Intelligence</h1>
        <p className="muted sub" style={{ marginBottom: 0 }}>
          Real-time free public APIs (Azure Retail Prices, Open Exchange Rates FX, GitHub Releases) persisted in MongoDB <code>cloud_offers</code> with full dynamic CRUD.
        </p>
      </div>
      <div className="actions">
        {me.can.load && <button className="navy" onClick={syncLive} disabled={syncing}>{syncing ? 'Syncing Live APIs…' : '⟳ Sync Live Free APIs'}</button>}
        {me.can.load && <button className="teal" onClick={() => setShowAdd((s) => !s)}>{showAdd ? 'Cancel' : '+ Add Custom Offer'}</button>}
      </div>
    </div>

    {msg && <div className={`flash ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}
    {syncInfo && <div className="banner ok"><span>✔ {syncInfo}</span>{fx && fx.rates && <span className="muted">1 USD = {fx.rates.PKR} PKR · {fx.rates.EUR} EUR · {fx.rates.GBP} GBP</span>}</div>}

    <div className="grid kpis4" style={{ marginBottom: 14 }}>
      <div className="card kpi"><div className="l">Tracked Cloud Offers</div><div className="v">{stats.total}</div><div className="l">stored in <code>cloud_offers</code></div></div>
      <div className="card kpi"><div className="l">Average Discount</div><div className="v green">{stats.avgDiscount}%</div><div className="l">vs on-demand compute</div></div>
      <div className="card kpi"><div className="l">Applied Commitments</div><div className="v accent">{stats.applied}</div><div className="l">{stats.bookmarked} bookmarked</div></div>
      <div className="card kpi"><div className="l">Projected Offer Savings</div><div className="v green">{fmtMoney(stats.estAppliedSavings)}</div><div className="l">per month (applied deals)</div></div>
    </div>

    {showAdd && (
      <form className="card" style={{ marginBottom: 14 }} onSubmit={create}>
        <h2>Create Custom FinOps / Enterprise Offer (<code>insertOne</code>)</h2>
        <div className="actions">
          <input type="text" placeholder="Offer ID (optional)" value={form.offerId} onChange={(e) => setForm({ ...form, offerId: e.target.value })} />
          <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
            <option>Azure</option><option>AWS</option><option>GCP</option><option>Custom</option>
          </select>
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option>Compute</option><option>Spot</option><option>Commitment</option><option>Storage</option>
          </select>
          <input type="text" required placeholder="SKU / Offer Name (e.g. t4g.medium 1-Yr RI)" style={{ minWidth: 220 }} value={form.skuName} onChange={(e) => setForm({ ...form, skuName: e.target.value })} />
          <input type="text" placeholder="Region" style={{ width: 100 }} value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} />
          <input type="number" step="0.01" required placeholder="$/mo" style={{ width: 85 }} value={form.monthlyUSD} onChange={(e) => setForm({ ...form, monthlyUSD: e.target.value })} />
          <input type="number" placeholder="Discount %" style={{ width: 95 }} value={form.discountPct} onChange={(e) => setForm({ ...form, discountPct: e.target.value })} />
          <input type="text" placeholder="Notes" style={{ minWidth: 180 }} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <button className="green" type="submit">Save Offer</button>
        </div>
      </form>
    )}

    <div className="card" style={{ marginBottom: 14 }}>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <div className="actions">
          <input type="text" placeholder="Search SKU, provider, region…" value={filters.search} onChange={(e) => { const nf = { ...filters, search: e.target.value }; setFilters(nf); load(nf); }} />
          <select value={filters.category} onChange={(e) => { const nf = { ...filters, category: e.target.value }; setFilters(nf); load(nf); }}>
            <option value="">All Categories</option><option value="Compute">Compute</option><option value="Spot">Spot</option><option value="Commitment">Commitment</option><option value="Storage">Storage</option>
          </select>
          <select value={filters.sort} onChange={(e) => { const nf = { ...filters, sort: e.target.value }; setFilters(nf); load(nf); }}>
            <option value="price_asc">Price: Low to High</option><option value="price_desc">Price: High to Low</option><option value="discount_desc">Highest Discount %</option>
          </select>
          <button className={filters.bookmarked === 'true' ? 'navy sm' : 'ghost sm'} onClick={() => { const nf = { ...filters, bookmarked: filters.bookmarked === 'true' ? '' : 'true' }; setFilters(nf); load(nf); }}>★ Bookmarked Only</button>
        </div>
        <span className="muted">{data ? `${data.offers.length} offer(s) shown` : 'Loading…'}</span>
      </div>
      {lastQuery && <div className="query-box"><div className="q-head">{lastQuery.lab} · {lastQuery.operation}</div><div>{lastQuery.mongosh}</div></div>}
    </div>

    <div className="grid offers-grid">
      {data && data.offers.map((o) => (
        <div className="offer-card" key={o.offerId}>
          <div className="offer-top">
            <div>
              <div className="offer-meta" style={{ marginBottom: 4 }}>
                <span className="pill tag-pill">{o.provider}</span>
                <span className="pill Low">{o.category}</span>
                {o.status === 'Applied' && <span className="pill ok">✔ Applied</span>}
              </div>
              <b style={{ fontSize: 14 }}>{o.skuName}</b>
              <div className="muted">{o.region} · <code>{o.offerId}</code></div>
            </div>
            {me.can.load && (
              <button className="ghost sm" title="Toggle Bookmark" onClick={() => patchOffer(o.offerId, { bookmarked: !o.bookmarked }, `${o.bookmarked ? 'Removed' : 'Added'} bookmark on ${o.offerId}`)}>
                {o.bookmarked ? '★' : '☆'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span className="offer-price">{fmtMoney(o.monthlyUSD)}<span className="muted" style={{ fontWeight: 400 }}>/mo</span></span>
            <span className="pill ok">-{o.discountPct}% off</span>
            <span className="muted">(${o.hourlyUSD}/hr)</span>
          </div>
          <div className="muted">{o.notes}</div>
          <div className="muted" style={{ fontSize: 11 }}>Source: {o.source}</div>

          {editing && editing.offerId === o.offerId ? (
            <div className="actions" style={{ marginTop: 4 }}>
              <input type="number" step="0.01" style={{ width: 85 }} value={editing.monthlyUSD} onChange={(e) => setEditing({ ...editing, monthlyUSD: e.target.value })} />
              <input type="number" style={{ width: 70 }} value={editing.discountPct} onChange={(e) => setEditing({ ...editing, discountPct: e.target.value })} />
              <button className="green sm" onClick={() => patchOffer(o.offerId, { monthlyUSD: Number(editing.monthlyUSD), discountPct: Number(editing.discountPct) })}>Save</button>
              <button className="ghost sm" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          ) : me.can.load && (
            <div className="actions" style={{ marginTop: 6, borderTop: '1px solid var(--border-soft)', paddingTop: 8 }}>
              <button className={o.status === 'Applied' ? 'ghost sm' : 'navy sm'} onClick={() => patchOffer(o.offerId, { status: o.status === 'Applied' ? 'Available' : 'Applied' })}>
                {o.status === 'Applied' ? 'Remove Commitment' : 'Apply Offer'}
              </button>
              <button className="ghost sm" onClick={() => setEditing({ offerId: o.offerId, monthlyUSD: o.monthlyUSD, discountPct: o.discountPct })}>Edit</button>
              <button className="ghost sm red" onClick={() => removeOffer(o.offerId)}>Delete</button>
            </div>
          )}
        </div>
      ))}
    </div>

    {releases.length > 0 && (
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Live Infrastructure Releases (GitHub Free Public API)</h2>
        <table><thead><tr><th>Tool</th><th>Repository</th><th>Latest Release</th><th>Published</th></tr></thead><tbody>
          {releases.map((r) => <tr key={r.repo}><td><b>{r.tool}</b></td><td><code>{r.repo}</code></td><td><span className="pill ok">{r.version}</span></td><td className="muted">{r.publishedAt}</td></tr>)}
        </tbody></table>
      </div>
    )}
  </>);
}
