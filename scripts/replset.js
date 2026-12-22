'use strict';
/* Start / stop / inspect a MongoDB replica set on this computer (Windows, macOS, Linux).
   Members: 27117, 27118, 27119 = three normal voting members (one becomes primary);
            27120 = hidden, NON-voting member that stays N seconds behind (the "time machine" used for recovery).
   The delayed member does NOT vote and never takes part in w:majority, so it cannot slow down writes or elections.

     node scripts/replset.js start --delay 120      node scripts/replset.js status      node scripts/replset.js stop
   Needs the `mongod` program (MongoDB Community Server) on PATH, or pass --mongod "C:/path/to/mongod.exe".          */
const { spawn } = require('child_process'), path = require('path'), fs = require('fs');
const { MongoClient } = require('mongodb'); const { opt, run, args } = require('./_common');
const PORTS = [27117, 27118, 27119, 27120], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const direct = (port) => new MongoClient(`mongodb://localhost:${port}`, { directConnection: true, serverSelectionTimeoutMS: 2500 });
async function withDirect(port, fn) { const c = direct(port); try { return await fn(c); } finally { await c.close().catch(() => {}); } }

async function start() {
  const base = path.resolve(opt('--data', 'mongo-data')), mongod = opt('--mongod', 'mongod'), delay = Number(opt('--delay', 120));
  await Promise.all(PORTS.map((port, i) => {
    const dbpath = path.join(base, `node${i + 1}`); fs.mkdirSync(dbpath, { recursive: true }); fs.mkdirSync(path.join(base, 'logs'), { recursive: true });
    return withDirect(port, (c) => c.db('admin').command({ ping: 1 })).then(() => console.log(`port ${port}: already running`), () => {
      const p = spawn(mongod, ['--replSet', 'rs0', '--port', String(port), '--dbpath', dbpath, '--bind_ip', 'localhost', '--logpath', path.join(base, 'logs', `node${i + 1}.log`),
        '--oplogSize', '128', '--wiredTigerCacheSizeGB', '0.25'], { detached: true, stdio: 'ignore' });
      p.on('error', (e) => console.error(`cannot start mongod (${e.message}). Add MongoDB's bin folder to PATH or use --mongod "path"`)); p.unref();
      console.log(`started mongod on port ${port}  (data: ${dbpath})`);
    });
  }));
  // Wait until all 4 mongod instances respond to ping (first boot on Windows can take 8-15 s)
  for (let t = 0; t < 30; t++) {
    const up = await Promise.all(PORTS.map((port) => withDirect(port, (c) => c.db('admin').command({ ping: 1 })).then(() => true, () => false)));
    if (up.every(Boolean)) break;
    await sleep(1000);
  }
  await withDirect(PORTS[0], async (c) => {
    try { await c.db('admin').command({ replSetGetStatus: 1 }); console.log('replica set already initiated'); }
    catch {
      try {
        await c.db('admin').command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `localhost:${PORTS[0]}`, priority: 2 }, { _id: 1, host: `localhost:${PORTS[1]}`, priority: 1 },
          { _id: 2, host: `localhost:${PORTS[2]}`, priority: 1 }, { _id: 3, host: `localhost:${PORTS[3]}`, priority: 0, votes: 0, hidden: true, secondaryDelaySecs: delay }] } });
        console.log(`replica set rs0 initiated; 4th member (port 27120) is hidden, non-voting and delayed by ${delay} s`);
      } catch (e) {
        if (e.code === 23 || /already initialized/i.test(e.message)) console.log('replica set already initiated');
        else throw e;
      }
    }
    for (let i = 0; i < 40; i++) {
      for (const p of PORTS.slice(0, 3)) {
        const isPrimary = await withDirect(p, (cl) => cl.db('admin').command({ hello: 1 })).then((h) => h.isWritablePrimary, () => false);
        if (isPrimary) return console.log('primary is ready on port', p);
      }
      await sleep(1000);
    }
    console.log('WARNING: no primary elected yet - run "status" in a few seconds');
  });
}
async function status() {
  for (const port of PORTS) {
    try { const h = await withDirect(port, (c) => c.db('admin').command({ hello: 1 })); console.log(`port ${port}: up, ${h.isWritablePrimary ? 'PRIMARY' : h.secondary ? 'SECONDARY' : 'other'}${h.hidden ? ', hidden, delayed (non-voting)' : ''}`); }
    catch (e) { console.log(`port ${port}: DOWN`); }
  }
}
async function stepdown() {
  const secs = Number(opt('--seconds', 60));
  for (const port of PORTS.slice(0, 3)) {
    try {
      const h = await withDirect(port, (c) => c.db('admin').command({ hello: 1 }));
      if (h.isWritablePrimary) {
        console.log(`Found PRIMARY on port ${port}; running replSetStepDown(${secs})...`);
        await withDirect(port, (c) => c.db('admin').command({ replSetStepDown: secs })).catch(() => {});
        await sleep(3000);
        return status();
      }
    } catch { /* ignore down node */ }
  }
  console.log('No writable PRIMARY found on ports 27117-27119.');
}
async function stop() { for (const port of PORTS) { await withDirect(port, (c) => c.db('admin').command({ shutdown: 1, force: true })).catch(() => {}); console.log(`stopped port ${port}`); } }
run(async () => { const a = args[0]; if (a === 'start') await start(); else if (a === 'status') await status(); else if (a === 'stepdown') await stepdown(); else if (a === 'stop') await stop(); else console.log('usage: node scripts/replset.js start|status|stepdown|stop [--delay 120] [--seconds 60] [--mongod path]'); });
