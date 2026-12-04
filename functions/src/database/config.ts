export const sqlConfig = () => ({
  instance:
    process.env['SQL_INSTANCE_CONNECTION_NAME'] ||
    'cotizapp-d71c8:us-east4:cotizapp-d71c8-instance',
  database: process.env['SQL_DATABASE_NAME'] || 'cotizapp-d71c8-database',
  user: process.env['SQL_DATABASE_USER'] || 'findi_runtime',
  serviceId: 'cotizapp-d71c8-service',
  location: 'us-east4',
});

export type SqlProvider = 'cloudsql' | 'neon';
export function sqlProvider(): SqlProvider {
  const value = process.env['SQL_PROVIDER'] || 'cloudsql';
  if (value !== 'cloudsql' && value !== 'neon')
    throw new Error('SQL_PROVIDER_INVALID');
  return value;
}
