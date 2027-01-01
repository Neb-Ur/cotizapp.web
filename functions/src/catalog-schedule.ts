import { onSchedule } from 'firebase-functions/v2/scheduler';
import { databaseSecrets, sqlPool } from './database/pool.js';
import { AutoService } from './automotive/service.js';
import { syncCatalog } from './automotive/catalog-sync.js';

export function catalogSchedule(project: 'cotizapp-d71c8' | 'trovio-qa-d71c8') {
  const expected = project === 'cotizapp-d71c8' ? 'neondb' : 'trovio_qa';
  return onSchedule(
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
      if (process.env.GCLOUD_PROJECT !== project)
        throw Error('CATALOG_SYNC_PROJECT_MISMATCH');
      const service = new AutoService(await sqlPool());
      if (
        (await service.one('SELECT current_database() AS db')).db !== expected
      )
        throw Error('CATALOG_SYNC_DB_MISMATCH');
      console.log(await syncCatalog(service));
    },
  );
}
