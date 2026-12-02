import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, appendFileSync, openSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REGIONS, config } from '../src/config.ts';

const ROOT = resolve(import.meta.dirname, '..');
const TOOLS = resolve(ROOT, config.binariesRoot);
const DATA = resolve(ROOT, config.clusterData);
const PG_BIN = join(TOOLS, 'pgsql/bin');
const MONGO_BIN = join(TOOLS, 'mongodb/bin');
const exe = (dir: string, name: string) => join(dir, process.platform === 'win32' ? `${name}.exe` : name);
const MONGOSH = exe(join(TOOLS, 'mongosh/bin'), 'mongosh');
const DB = config.dbName;

const PG_SHARDS = REGIONS.map((r) => ({ region: r.id, name: r.shard, port: r.pgPort, replicaPort: r.pgReplicaPort }));
const CFG_PORT = config.mongoCfgPort;
const MONGO_SHARDS = REGIONS.map((r) => ({ region: r.id, name: r.shard, rs: `sh_${r.shard}`, port: r.mongoPort }));
const MONGOS_PORT = Number(new URL(config.mongosUrl).port);


function run(cmd: string, args: string[], allowFail = false) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 120_000 });
  if (r.error && !allowFail) throw r.error;
  if (r.status !== 0 && !allowFail) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr || r.stdout}`);
  return r;
}

const psql = (port: number, args: string[]) =>
  run(exe(PG_BIN, 'psql'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args]);

const mongosh = (port: number, js: string, allowFail = false) =>
  run(MONGOSH, [`mongodb://127.0.0.1:${port}/?directConnection=true`, '--quiet', '--eval', js], allowFail);

async function waitFor(check: () => boolean, what: string, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timeout waiting for ${what}`);
}

const pgDir = (name: string) => join(DATA, 'pg', name);
const pgUp = (port: number) => run(exe(PG_BIN, 'pg_isready'), ['-h', '127.0.0.1', '-p', String(port)], true).status === 0;

function pgStart(dir: string, port: number) {
  if (pgUp(port)) return;
  const r = spawnSync(exe(PG_BIN, 'pg_ctl'), ['start', '-D', dir, '-l', join(dir, 'server.log'), '-o', `-p ${port} -c shared_buffers=32MB -c jit=off${process.platform === 'win32' ? '' : " -c unix_socket_directories=''"}`, '-w', '-t', '60'], { stdio: 'ignore', timeout: 90_000 });
  if (r.status !== 0) throw new Error(`pg_ctl start failed for ${dir}, see ${join(dir, 'server.log')}`);
}

const READY = '.peakdata-ready';

function discardPartial(dir: string) {
  if (!existsSync(dir) || existsSync(join(dir, READY))) return;
  run(exe(PG_BIN, 'pg_ctl'), ['stop', '-D', dir, '-m', 'immediate'], true);
  rmSync(dir, { recursive: true, force: true });
  console.log(`discarded partial ${dir}`);
}

async function pgInit() {
  for (const s of PG_SHARDS) {
    const primary = pgDir(s.name);
    const replica = pgDir(`${s.name}-replica`);
    discardPartial(primary);
    if (!existsSync(primary)) {
      rmSync(replica, { recursive: true, force: true });
      run(exe(PG_BIN, 'initdb'), ['-D', primary, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C']);
      appendFileSync(join(primary, 'postgresql.conf'), `\nlisten_addresses = '127.0.0.1'\nwal_level = replica\nmax_wal_senders = 5\nhot_standby = on\n`);
      pgStart(primary, s.port);
      psql(s.port, ['-c', `CREATE DATABASE ${DB}`]);
      psql(s.port, ['-d', DB, '-f', join(ROOT, 'infra/pg/schema.sql')]);
      psql(s.port, ['-d', DB, '-c', `INSERT INTO shard_info VALUES (${s.region}, '${s.name}')`]);
      writeFileSync(join(primary, READY), '');
      console.log(`pg ${s.name}: primary initialised on ${s.port}`);
    }
    pgStart(primary, s.port);
    discardPartial(replica);
    if (!existsSync(replica)) {
      const slot = `${s.name}_replica`;
      psql(s.port, ['-c', "ALTER SYSTEM SET max_slot_wal_keep_size = '1GB'"]);
      psql(s.port, ['-c', 'SELECT pg_reload_conf()']);
      psql(s.port, ['-c', `SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots WHERE slot_name = '${slot}'`]);
      run(exe(PG_BIN, 'pg_basebackup'), ['-h', '127.0.0.1', '-p', String(s.port), '-U', 'postgres', '-D', replica, '-R', '-X', 'stream', '-c', 'fast', '-C', '-S', slot]);
      writeFileSync(join(replica, READY), '');
      console.log(`pg ${s.name}: replica cloned`);
    }
    pgStart(replica, s.replicaPort);
  }
}

function pgStop() {
  for (const s of PG_SHARDS)
    for (const d of [pgDir(`${s.name}-replica`), pgDir(s.name)])
      if (existsSync(d)) run(exe(PG_BIN, 'pg_ctl'), ['stop', '-D', d, '-m', 'fast'], true);
}

const mongoUp = (port: number) => mongosh(port, 'db.runCommand({ping:1}).ok', true).stdout.trim() === '1';

function startDetached(bin: string, args: string[], logDir: string) {
  mkdirSync(logDir, { recursive: true });
  const out = openSync(join(logDir, 'stdout.log'), 'a');
  spawn(bin, args, { detached: true, stdio: ['ignore', out, out], windowsHide: true }).unref();
}

function mongodStart(name: string, port: number, extra: string[]) {
  if (mongoUp(port)) return;
  const dir = join(DATA, 'mongo', name);
  mkdirSync(dir, { recursive: true });
  startDetached(exe(MONGO_BIN, 'mongod'), ['--port', String(port), '--bind_ip', '127.0.0.1', '--dbpath', dir, '--logpath', join(dir, 'mongod.log'), '--logappend', '--wiredTigerCacheSizeGB', '0.25', ...extra], dir);
}

async function initiateRs(port: number, rs: string, configsvr = false) {
  await waitFor(() => mongoUp(port), `mongod :${port}`);
  mongosh(port, `try { rs.status() } catch (e) { rs.initiate({_id:'${rs}', configsvr:${configsvr}, members:[{_id:0, host:'127.0.0.1:${port}'}]}) }`);
  await waitFor(() => mongosh(port, 'db.hello().isWritablePrimary', true).stdout.trim() === 'true', `${rs} primary`);
}

async function mongoInit() {
  mongodStart('cfg', CFG_PORT, ['--configsvr', '--replSet', 'cfg']);
  for (const s of MONGO_SHARDS) mongodStart(s.rs, s.port, ['--shardsvr', '--replSet', s.rs]);
  await initiateRs(CFG_PORT, 'cfg', true);
  for (const s of MONGO_SHARDS) await initiateRs(s.port, s.rs);

  if (!mongoUp(MONGOS_PORT))
    startDetached(exe(MONGO_BIN, 'mongos'), ['--port', String(MONGOS_PORT), '--bind_ip', '127.0.0.1', '--configdb', `cfg/127.0.0.1:${CFG_PORT}`, '--logpath', join(DATA, 'mongo/mongos.log'), '--logappend'], join(DATA, 'mongo/mongos'));
  await waitFor(() => mongoUp(MONGOS_PORT), 'mongos');

  const shards = JSON.stringify(MONGO_SHARDS.map((s) => ({ rs: s.rs, port: s.port, region: s.region, zone: s.name.toUpperCase() })));
  const r = run(MONGOSH, [`mongodb://127.0.0.1:${MONGOS_PORT}/`, '--quiet', '--eval', `const SHARDS=${shards}; const DB='${DB}';`, '--file', join(ROOT, 'infra/mongo/setup.js')]);
  process.stdout.write(r.stdout);
}

async function mongoStop() {
  for (const port of [MONGOS_PORT, ...MONGO_SHARDS.map((s) => s.port), CFG_PORT]) {
    if (!mongoUp(port)) continue;
    mongosh(port, "db.getSiblingDB('admin').shutdownServer({force:true})", true);
    await waitFor(() => !mongoUp(port), `shutdown :${port}`);
  }
}

function status() {
  const rows = [
    ...PG_SHARDS.flatMap((s) => [
      { node: `pg ${s.name} primary`, port: s.port, up: pgUp(s.port) },
      { node: `pg ${s.name} replica`, port: s.replicaPort, up: pgUp(s.replicaPort) },
    ]),
    { node: 'mongo configsvr', port: CFG_PORT, up: mongoUp(CFG_PORT) },
    ...MONGO_SHARDS.map((s) => ({ node: `mongo ${s.rs}`, port: s.port, up: mongoUp(s.port) })),
    { node: 'mongos (router)', port: MONGOS_PORT, up: mongoUp(MONGOS_PORT) },
  ];
  console.table(rows);
}

const cmd = process.argv[2];
if (process.getuid?.() === 0) throw new Error('PostgreSQL không chạy dưới root: hãy chạy bằng user thường');
if (cmd === 'up') {
  mkdirSync(DATA, { recursive: true });
  await pgInit();
  await mongoInit();
  status();
} else if (cmd === 'down') {
  await mongoStop();
  pgStop();
  console.log('cluster stopped');
} else if (cmd === 'status') {
  status();
} else if (cmd === 'reset') {
  await mongoStop();
  pgStop();
  rmSync(DATA, { recursive: true, force: true });
  console.log('cluster data deleted');
} else {
  console.log('usage: node infra/cluster.ts up|down|status|reset');
  process.exit(1);
}
