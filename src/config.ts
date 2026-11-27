try {
  process.loadEnvFile('.env');
} catch {
}

const ENV_KEYS = [
  'DEFEAT_APP_HTTP_PORT',
  'DEFEAT_PG_SHARD_HOST',
  'DEFEAT_PG_LOGIN_USER',
  'DEFEAT_PG_LOGIN_PASS',
  'DEFEAT_DATABASE_NAME',
  'DEFEAT_PG_R1_PRIMARY',
  'DEFEAT_PG_R1_REPLICA',
  'DEFEAT_PG_R2_PRIMARY',
  'DEFEAT_PG_R2_REPLICA',
  'DEFEAT_PG_R3_PRIMARY',
  'DEFEAT_PG_R3_REPLICA',
  'DEFEAT_MONGO_CFG_PORT',
  'DEFEAT_MONGO_R1_PORT',
  'DEFEAT_MONGO_R2_PORT',
  'DEFEAT_MONGO_R3_PORT',
  'DEFEAT_MONGOS_ADDRESS',
  'DEFEAT_OBJ_STORE_DIR',
  'DEFEAT_OUTBOX_POLL_MS',
  'DEFEAT_BINARIES_ROOT',
  'DEFEAT_CLUSTER_DATA',
] as const;
type EnvKey = (typeof ENV_KEYS)[number];

const NAME_RULE = /^DEFEAT_[A-Z0-9]+(_[A-Z0-9]+)*$/;
const MIN_LEN = 19;
const MAX_LEN = 21;
for (const k of ENV_KEYS)
  if (!NAME_RULE.test(k) || k.length < MIN_LEN || k.length > MAX_LEN)
    throw new Error(`env key ${k} (${k.length} chars) breaks naming standard DEFEAT_* ${MIN_LEN}..${MAX_LEN}`);

const missing = ENV_KEYS.filter((k) => process.env[k] === undefined);
if (missing.length) throw new Error(`missing env: ${missing.join(', ')} (copy .env.example to .env)`);

const str = (k: EnvKey) => process.env[k] as string;
const num = (k: EnvKey) => {
  const v = Number(process.env[k]);
  if (!Number.isInteger(v) || v <= 0) throw new Error(`env ${k} must be a positive integer`);
  return v;
};

export const REGIONS = [
  { id: 1, code: 'BAC', name: 'Miền Bắc', shard: 'bac', pgPort: num('DEFEAT_PG_R1_PRIMARY'), pgReplicaPort: num('DEFEAT_PG_R1_REPLICA'), mongoPort: num('DEFEAT_MONGO_R1_PORT') },
  { id: 2, code: 'TRUNG', name: 'Miền Trung', shard: 'trung', pgPort: num('DEFEAT_PG_R2_PRIMARY'), pgReplicaPort: num('DEFEAT_PG_R2_REPLICA'), mongoPort: num('DEFEAT_MONGO_R2_PORT') },
  { id: 3, code: 'NAM', name: 'Miền Nam', shard: 'nam', pgPort: num('DEFEAT_PG_R3_PRIMARY'), pgReplicaPort: num('DEFEAT_PG_R3_REPLICA'), mongoPort: num('DEFEAT_MONGO_R3_PORT') },
] as const;

export type RegionId = (typeof REGIONS)[number]['id'];

export const config = {
  port: num('DEFEAT_APP_HTTP_PORT'),
  pgHost: str('DEFEAT_PG_SHARD_HOST'),
  pgUser: str('DEFEAT_PG_LOGIN_USER'),
  pgPassword: str('DEFEAT_PG_LOGIN_PASS'),
  dbName: str('DEFEAT_DATABASE_NAME'),
  mongoCfgPort: num('DEFEAT_MONGO_CFG_PORT'),
  mongosUrl: str('DEFEAT_MONGOS_ADDRESS'),
  storageDir: str('DEFEAT_OBJ_STORE_DIR'),
  outboxIntervalMs: num('DEFEAT_OUTBOX_POLL_MS'),
  binariesRoot: str('DEFEAT_BINARIES_ROOT'),
  clusterData: str('DEFEAT_CLUSTER_DATA'),
};
