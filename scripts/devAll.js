'use strict';
/* ONE-COMMAND PROFESSIONAL LAUNCHER:  npm run dev
   Starts the entire ChainVault FinOps stack in one terminal with nodemon auto-reload:
     1. Auto-detects mongod (PATH or C:\Program Files\MongoDB\Server\*\bin\mongod.exe)
     2. Starts the 4-node MongoDB Replica Set (27017-27019 voting + 27020 hidden delayed 120s)
     3. Initializes collections, validators, indexes & demo users (scripts/initDb.js)
     4. Starts Independent Witness (:9100), Change-Stream Monitor, Auto-Sealer & Web App via nodemon (:5000)
   If mongod is not installed (or --fake is passed), falls back cleanly to nodemon test/devServer.js (:5055). */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const forceFake = args.includes('--fake');
const stopDbOnExit = args.includes('--stop-db');

const COLORS = { WEB: '\x1b[36m', WITNESS: '\x1b[35m', MONITOR: '\x1b[33m', SEALER: '\x1b[32m', SYS: '\x1b[34m', RESET: '\x1b[0m' };
const log = (tag, msg) => console.log(`${COLORS[tag] || ''}[${tag}]${COLORS.RESET} ${msg}`);

function findMongod() {
  const probe = spawnSync('mongod', ['--version'], { stdio: 'ignore', shell: true });
  if (probe.status === 0) return 'mongod';
  const base = 'C:\\Program Files\\MongoDB\\Server';
  if (fs.existsSync(base)) {
    const dirs = fs.readdirSync(base).sort().reverse();
    for (const d of dirs) {
      const exe = path.join(base, d, 'bin', 'mongod.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

function runSync(cmd, cmdArgs, label) {
  log('SYS', label);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', shell: false });
  if (r.status !== 0) throw new Error(`${label} exited with code ${r.status}`);
}

function startChild(tag, cmd, cmdArgs) {
  const p = spawn(cmd, cmdArgs, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  const pipe = (stream) => stream.on('data', (buf) => {
    for (const line of buf.toString().split(/\r?\n/)) if (line.trim()) log(tag, line);
  });
  pipe(p.stdout);
  pipe(p.stderr);
  return p;
}

const nodemonBin = () => path.join(ROOT, 'node_modules', 'nodemon', 'bin', 'nodemon.js');

(async () => {
  // Ensure React frontend bundle exists
  if (!fs.existsSync(path.join(ROOT, 'server', 'public', 'app.js'))) {
    runSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], 'Building React frontend bundle...');
  }

  const mongod = forceFake ? null : findMongod();
  const children = [];

  const shutdown = () => {
    console.log('\n');
    log('SYS', 'Shutting down ChainVault FinOps services...');
    for (const c of children) { try { c.kill(); } catch { /* ignore */ } }
    if (mongod && stopDbOnExit) {
      spawnSync(process.execPath, ['scripts/replset.js', 'stop'], { cwd: ROOT, stdio: 'inherit' });
    } else if (mongod) {
      log('SYS', 'MongoDB replica set left running for faster restarts. To stop it: node scripts/replset.js stop');
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  if (!mongod) {
    log('SYS', forceFake ? 'Starting in --fake (in-memory) mode with nodemon...' : 'mongod not found on PATH or Program Files -> starting in-memory dev server with nodemon...');
    console.log('========================================================================');
    console.log('  ChainVault FinOps (In-Memory Dev Mode + nodemon auto-reload)');
    console.log('  Web App : http://127.0.0.1:5055   (admin / admin123)');
    console.log('========================================================================');
    const web = startChild('WEB', process.execPath, [nodemonBin(), '--watch', 'server', '--watch', 'test/devServer.js', '--ignore', 'server/public', 'test/devServer.js']);
    children.push(web);
    return;
  }

  log('SYS', `Found MongoDB binary: ${mongod}`);
  runSync(process.execPath, ['scripts/replset.js', 'start', '--delay', '120', '--mongod', mongod], 'Starting 4-node MongoDB Replica Set (rs0)...');
  runSync(process.execPath, ['scripts/initDb.js'], 'Initializing collections, $jsonSchema validators, indexes & demo users...');

  children.push(startChild('WITNESS', process.execPath, ['witness/witnessServer.js', '--port', '9100']));
  await new Promise((r) => setTimeout(r, 900));
  children.push(startChild('MONITOR', process.execPath, ['scripts/runMonitor.js']));
  children.push(startChild('SEALER', process.execPath, ['scripts/runSealer.js', '--loop']));
  children.push(startChild('WEB', process.execPath, [nodemonBin(), '--watch', 'server', '--ignore', 'server/public', 'server/app.js']));

  console.log('\n========================================================================');
  console.log('  ChainVault FinOps — FULL STACK RUNNING (with nodemon auto-reload)');
  console.log('  Web App       : http://127.0.0.1:5000   (admin / admin123)');
  console.log('  Witness       : http://127.0.0.1:9100   (external Merkle anchor)');
  console.log('  MongoDB rs0   : 27117-27119 (voting) + 27120 (hidden 120s delayed)');
  console.log('  Compass URI   : mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0');
  console.log('  Workers       : Change-Stream Monitor + Auto-Sealer active');
  console.log('  Press Ctrl+C to stop services.');
  console.log('========================================================================\n');
})().catch((e) => { console.error('[SYS] Startup failed:', e.message); process.exit(1); });
