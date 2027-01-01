import { onSchedule } from 'firebase-functions/v2/scheduler';
import { databaseSecrets, sqlPool } from './database/pool.js';
import { AutoService } from './automotive/service.js';
import { syncCatalog } from './automotive/catalog-sync.js';

// Exported exclusively in the isolated QA build.
export const catalogSyncQA = onSchedule(
  {
    region: 'southamerica-east1',
    schedule: '7,22,37,52 * * * *',
    timeZone: 'America/Santiago',
    timeoutSeconds: 150,
    memory: '512MiB',
    maxInstances: 1,
    concurrency: 1,
    retryCount: 0,
    secrets: databaseSecrets(),
  },
  async () => {
    if (process.env.GCLOUD_PROJECT !== 'trovio-qa-d71c8')
      throw Error('QA_ONLY');
    const service = new AutoService(await sqlPool());
    if (
      (await service.one('SELECT current_database() AS db')).db !== 'trovio_qa'
    )
      throw Error('QA_DB_ONLY');
    console.log(await syncCatalog(service));
  },
);
