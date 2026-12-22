'use strict';
// Settings from environment variables (see .env.example). Every value has a default for the local demo.
function loadSettings(env = process.env) {
  return {
    mongoUri: env.CV_MONGO_URI || 'mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0',
    delayedUri: env.CV_DELAYED_URI || 'mongodb://localhost:27120/?directConnection=true',
    dbName: env.CV_DB_NAME || 'chainvault_finops',
    useMajority: (env.CV_USE_MAJORITY ?? 'true') !== 'false',
    witnessUrl: env.CV_WITNESS_URL || 'http://127.0.0.1:9100',
    witnessWriteToken: env.CV_WITNESS_WRITE_TOKEN || 'sealer-token-change-me',
    witnessReadToken: env.CV_WITNESS_READ_TOKEN || 'reader-token-change-me',
    sealGrace: Number(env.CV_SEAL_GRACE || 5),
    backupDir: env.CV_BACKUP_DIR || 'backups',
    project: env.CV_PROJECT || 'demo-co',
    secretKey: env.CV_SECRET_KEY || 'dev-only-change-me',
    port: Number(env.PORT || 5000),
  };
}
module.exports = { loadSettings };
