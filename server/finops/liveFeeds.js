'use strict';
/* Live Free Public APIs & Dynamic Cloud Offers CRUD for ChainVault FinOps.
   Uses 100% free, zero-API-key public endpoints:
   1. Microsoft Azure Retail Prices API (https://prices.azure.com/api/retail/prices) — live VM & Spot offers
   2. Open Exchange Rates API (https://open.er-api.com/v6/latest/USD) — live USD -> PKR/EUR/GBP/AED rates
   3. GitHub Public Releases API (https://api.github.com/repos/...) — live FinOps/Infra release feed
   Gracefully falls back to curated baseline rates when offline or running in unit tests. */
const clock = require('../clock');

const FALLBACK_RATES = { USD: 1, PKR: 278.5, EUR: 0.92, GBP: 0.79, AED: 3.67 };
const FALLBACK_OFFERS = [
  { offerId: 'AZ-B2S-EASTUS', provider: 'Azure', category: 'Compute', skuName: 'Standard_B2s (2 vCPU, 4 GB)', region: 'eastus', hourlyUSD: 0.0416, monthlyUSD: 30.37, discountPct: 38, priceType: 'Savings Plan', notes: 'Ideal right-size target for oversized dev/test VMs (FO-05).', source: 'fallback-catalog' },
  { offerId: 'AZ-D2SV5-SPOT', provider: 'Azure', category: 'Spot', skuName: 'Standard_D2s_v5 Spot (2 vCPU, 8 GB)', region: 'eastus', hourlyUSD: 0.0192, monthlyUSD: 14.02, discountPct: 72, priceType: 'Spot', notes: 'Up to 72% off for stateless workers & batch jobs.', source: 'fallback-catalog' },
  { offerId: 'AZ-B1MS-WESTEU', provider: 'Azure', category: 'Compute', skuName: 'Standard_B1ms (1 vCPU, 2 GB)', region: 'westeurope', hourlyUSD: 0.0207, monthlyUSD: 15.11, discountPct: 45, priceType: 'Consumption', notes: 'Low-cost burstable tier for staging & light APIs.', source: 'fallback-catalog' },
  { offerId: 'AZ-D4SV5-1YR', provider: 'Azure', category: 'Commitment', skuName: 'Standard_D4s_v5 (4 vCPU, 16 GB, 1-Yr RI)', region: 'eastus', hourlyUSD: 0.118, monthlyUSD: 86.14, discountPct: 41, priceType: 'Reservation', notes: '1-year Reserved Instance for steady production web/db nodes.', source: 'fallback-catalog' },
  { offerId: 'AZ-COOL-BLOB', provider: 'Azure', category: 'Storage', skuName: 'Cool Archive Storage (per TB)', region: 'eastus', hourlyUSD: 0.0137, monthlyUSD: 10.0, discountPct: 60, priceType: 'Archive', notes: 'Archive old snapshots (>90d, FO-07) at 60% lower cost.', source: 'fallback-catalog' },
];

let cachedRates = { rates: FALLBACK_RATES, fetchedAt: null, live: false };

async function fetchJson(url, timeoutMs = 4500) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'ChainVault-FinOps/2.0' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchLiveRates(customFetcher = fetchJson) {
  try {
    const d = await customFetcher('https://open.er-api.com/v6/latest/USD');
    if (d && d.rates) {
      const r = { USD: 1, PKR: Number((d.rates.PKR || 278.5).toFixed(2)), EUR: Number((d.rates.EUR || 0.92).toFixed(3)),
        GBP: Number((d.rates.GBP || 0.79).toFixed(3)), AED: Number((d.rates.AED || 3.67).toFixed(2)) };
      cachedRates = { rates: r, fetchedAt: clock.nowIso(), live: true, source: 'open.er-api.com' };
      return cachedRates;
    }
  } catch { /* offline fallback */ }
  return { ...cachedRates, source: cachedRates.live ? 'open.er-api.com' : 'cached-fallback' };
}

async function fetchLiveAzureOffers(customFetcher = fetchJson) {
  const url = "https://prices.azure.com/api/retail/prices?%24filter=serviceName%20eq%20'Virtual%20Machines'%20and%20armRegionName%20eq%20'eastus'";
  const d = await customFetcher(url);
  const items = (d && Array.isArray(d.Items) ? d.Items : [])
    .filter((x) => x.retailPrice > 0.005 && x.retailPrice < 1.2 && x.armSkuName && !/Windows/i.test(x.productName || ''));
  const seen = new Set(), out = [];
  for (const x of items) {
    const isSpot = /Spot/i.test(x.skuName || '') || /Spot/i.test(x.meterName || '');
    const key = `${x.armSkuName}-${isSpot ? 'SPOT' : x.type || 'STD'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hourly = Math.round(x.retailPrice * 10000) / 10000;
    const monthly = Math.round(hourly * 730 * 100) / 100;
    const discountPct = isSpot ? 70 : /Reservation/i.test(x.type || '') ? 40 : 22;
    out.push({
      offerId: `AZ-${key.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 26).toUpperCase()}`,
      provider: 'Azure',
      category: isSpot ? 'Spot' : /Reservation/i.test(x.type || '') ? 'Commitment' : 'Compute',
      skuName: `${x.armSkuName}${isSpot ? ' (Spot)' : ''}`,
      region: x.armRegionName || 'eastus',
      hourlyUSD: hourly,
      monthlyUSD: monthly,
      discountPct,
      priceType: isSpot ? 'Spot' : (x.type || 'Consumption'),
      notes: `${x.productName || 'Azure VM'} · Meter: ${x.meterName || x.armSkuName}`,
      source: 'prices.azure.com (live)',
    });
    if (out.length >= 8) break;
  }
  return out;
}

async function fetchDevOpsReleases(customFetcher = fetchJson) {
  const repos = [
    ['mongodb/mongo', 'MongoDB Server'],
    ['docker/compose', 'Docker Compose'],
  ];
  const out = [];
  for (const [repo, label] of repos) {
    try {
      const r = await customFetcher(`https://api.github.com/repos/${repo}/releases/latest`, 3500);
      if (r && r.tag_name) out.push({ tool: label, repo, version: r.tag_name, publishedAt: (r.published_at || '').slice(0, 10), url: r.html_url || '' });
    } catch { /* ignore rate limit or offline */ }
  }
  return out;
}

async function syncLiveOffers(store, project, { customFetcher } = {}) {
  const fetcher = customFetcher || fetchJson;
  const fx = await fetchLiveRates(fetcher);
  let liveOffers = [], liveSource = 'prices.azure.com (live)';
  try {
    liveOffers = await fetchLiveAzureOffers(fetcher);
    if (!liveOffers.length) throw new Error('empty');
  } catch {
    liveOffers = FALLBACK_OFFERS;
    liveSource = 'offline-catalog (fallback)';
  }
  const releases = await fetchDevOpsReleases(fetcher);
  const nowIso = clock.nowIso();
  for (const o of liveOffers) {
    const existing = await store.cloud_offers.findOne({ offerId: o.offerId });
    await store.cloud_offers.replaceOne(
      { offerId: o.offerId },
      { ...o, project, bookmarked: existing ? !!existing.bookmarked : false, status: existing ? (existing.status || 'Available') : 'Available', fetchedAt: nowIso },
      { upsert: true }
    );
  }
  const list = await listOffers(store, project, {});
  return {
    synced: liveOffers.length,
    liveSource,
    fx,
    releases,
    offers: list.offers,
    stats: list.stats,
    querySpec: {
      lab: 'Live Free API + MongoDB Upsert',
      operation: 'replaceOne({ offerId }, doc, { upsert: true })',
      mongosh: `db.cloud_offers.replaceOne({ offerId: "${liveOffers[0].offerId}" }, { ...liveAzurePrice, project: "${project}" }, { upsert: true })`,
    },
  };
}

async function listOffers(store, project, q = {}) {
  const filter = { project };
  if (q.provider) filter.provider = q.provider;
  if (q.category) filter.category = q.category;
  if (q.status) filter.status = q.status;
  if (q.bookmarked === 'true') filter.bookmarked = true;
  if (q.maxMonthly !== undefined && q.maxMonthly !== '') filter.monthlyUSD = { $lte: Number(q.maxMonthly) };
  const sortMap = { price_asc: { monthlyUSD: 1 }, price_desc: { monthlyUSD: -1 }, discount_desc: { discountPct: -1 } };
  const sort = sortMap[q.sort] || sortMap.price_asc;

  let offers = await store.cloud_offers.find(filter, { projection: { _id: 0 } }).sort(sort).limit(50).toArray();
  if (q.search && String(q.search).trim()) {
    const s = String(q.search).trim().toLowerCase();
    offers = offers.filter((o) => `${o.offerId} ${o.skuName} ${o.provider} ${o.region} ${o.notes || ''}`.toLowerCase().includes(s));
  }
  const all = await store.cloud_offers.find({ project }, { projection: { _id: 0 } }).toArray();
  const applied = all.filter((o) => o.status === 'Applied');
  const stats = {
    total: all.length,
    bookmarked: all.filter((o) => o.bookmarked).length,
    applied: applied.length,
    avgDiscount: all.length ? Math.round(all.reduce((s, o) => s + (o.discountPct || 0), 0) / all.length) : 0,
    estAppliedSavings: Math.round(applied.reduce((s, o) => s + ((o.monthlyUSD || 0) * ((o.discountPct || 0) / 100)), 0) * 100) / 100,
  };
  return {
    offers, stats, fx: cachedRates,
    querySpec: {
      lab: 'Filtered Query + Projection + Sort',
      operation: 'find + projection + sort + limit',
      mongosh: `db.cloud_offers.find(${JSON.stringify(filter)}, { _id: 0 }).sort(${JSON.stringify(sort)}).limit(50)`,
    },
  };
}

async function createOffer(store, project, body) {
  const offerId = String(body.offerId || `CUST-${Date.now().toString(36).toUpperCase()}`).trim();
  const skuName = String(body.skuName || '').trim();
  const monthlyUSD = Number(body.monthlyUSD);
  if (!skuName || !Number.isFinite(monthlyUSD) || monthlyUSD < 0) {
    throw Object.assign(new Error('skuName and non-negative monthlyUSD are required'), { status: 400 });
  }
  const doc = {
    offerId, project,
    provider: String(body.provider || 'Custom').trim(),
    category: String(body.category || 'Commitment').trim(),
    skuName,
    region: String(body.region || 'us-east-1').trim(),
    hourlyUSD: Math.round((monthlyUSD / 730) * 10000) / 10000,
    monthlyUSD: Math.round(monthlyUSD * 100) / 100,
    discountPct: Math.max(0, Math.min(95, Number(body.discountPct || 25))),
    priceType: String(body.priceType || 'Enterprise Deal'),
    notes: String(body.notes || 'Custom negotiated FinOps offer'),
    bookmarked: !!body.bookmarked,
    status: 'Available',
    source: 'user-created',
    fetchedAt: clock.nowIso(),
  };
  try {
    const res = await store.cloud_offers.insertOne(doc);
    return { insertedId: res.insertedId, offer: doc,
      querySpec: { lab: 'Document Create (Unique Index)', operation: 'insertOne', mongosh: `db.cloud_offers.insertOne(${JSON.stringify({ offerId, provider: doc.provider, skuName, monthlyUSD: doc.monthlyUSD, discountPct: doc.discountPct })})` } };
  } catch (e) {
    if (e.code === 11000) throw Object.assign(new Error(`Duplicate offerId '${offerId}' blocked by unique index uq_offer_id (E11000)`), { status: 409 });
    throw e;
  }
}

async function updateOffer(store, project, offerId, body) {
  const $set = {};
  if (body.bookmarked !== undefined) $set.bookmarked = !!body.bookmarked;
  if (body.status && ['Available', 'Applied', 'Archived'].includes(body.status)) $set.status = body.status;
  if (body.monthlyUSD !== undefined && body.monthlyUSD !== '') {
    $set.monthlyUSD = Math.max(0, Number(body.monthlyUSD));
    $set.hourlyUSD = Math.round(($set.monthlyUSD / 730) * 10000) / 10000;
  }
  if (body.discountPct !== undefined && body.discountPct !== '') $set.discountPct = Math.max(0, Math.min(95, Number(body.discountPct)));
  if (body.notes !== undefined) $set.notes = String(body.notes);
  if (!Object.keys($set).length) throw Object.assign(new Error('No valid fields to update'), { status: 400 });
  const filter = { project, offerId };
  const res = await store.cloud_offers.updateOne(filter, { $set });
  if (res.matchedCount === 0) throw Object.assign(new Error(`Offer '${offerId}' not found`), { status: 404 });
  const offer = await store.cloud_offers.findOne(filter, { projection: { _id: 0 } });
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, offer,
    querySpec: { lab: 'Document Partial Update ($set)', operation: 'updateOne ($set)', mongosh: `db.cloud_offers.updateOne(${JSON.stringify(filter)}, { $set: ${JSON.stringify($set)} })` } };
}

async function deleteOffer(store, project, offerId) {
  const filter = { project, offerId };
  const res = await store.cloud_offers.deleteOne(filter);
  return { deletedCount: res.deletedCount,
    querySpec: { lab: 'Document Delete (deleteOne)', operation: 'deleteOne', mongosh: `db.cloud_offers.deleteOne(${JSON.stringify(filter)})` } };
}

module.exports = { FALLBACK_RATES, FALLBACK_OFFERS, fetchLiveRates, syncLiveOffers, listOffers, createOffer, updateOffer, deleteOffer };
