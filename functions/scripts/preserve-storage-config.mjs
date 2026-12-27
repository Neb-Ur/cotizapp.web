import {initializeMerchant, preserveServerConfig} from './lib/server-config.mjs';
// CI deployments must not silently reset the storage selector to Firestore.
import {cloudAuth,secretValue} from './lib/sql-cloud.mjs';
import {writeFile} from 'node:fs/promises';
const project=process.env.FIREBASE_PROJECT_ID||'cotizapp-d71c8';
const auth=await cloudAuth();
const result=await auth.request({url:`https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/southamerica-west1/functions/api`});
const existing=result.data.serviceConfig?.environmentVariables||{};
const config=preserveServerConfig(existing,project,process.env.REQUESTED_USE_SQL_DATABASE,
  process.env.TROVIO_LOCAL_DEPLOY === '1' ? process.env.TROVIO_PRIVATE_ACCESS : undefined);
if(process.env.TROVIO_LOCAL_DEPLOY === '1')
  initializeMerchant(config, process.env.REQUESTED_MP_COLLECTOR, process.env.REQUESTED_MP_APPLICATION);
if(process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_MP_WEBHOOK === 'true') {
  if(!config.TROVIO_MP_COLLECTOR || !config.TROVIO_MP_APPLICATION)
    throw Error('MISSING_MP_MERCHANT');
  const version = await auth.request({url: `https://secretmanager.googleapis.com/v1/projects/${project}/secrets/TROVIO_MP_WEBHOOK_SECRET/versions/latest`});
  if(version.data.state !== 'ENABLED') throw Error('MISSING_MP_WEBHOOK_SECRET');
  config.TROVIO_MP_WEBHOOK_ENABLED = 'true';
}
if(process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_MP_HOSTED === 'true') {
  const secrets = result.data.serviceConfig?.secretEnvironmentVariables || [];
  if (existing.TROVIO_MP_WEBHOOK_ENABLED !== 'true' ||
      !existing.TROVIO_MP_COLLECTOR || !existing.TROVIO_MP_APPLICATION ||
      !['TROVIO_MP_WEBHOOK_SECRET', 'TROVIO_MERCADOPAGO_TOKEN'].every(key => secrets.some(s => s.key === key)))
    throw Error('MP_WEBHOOK_NOT_DEPLOYED');
  config.TROVIO_MP_MODE = 'hosted';
}
if (process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_MP_PUBLIC_KEY) {
  const key = process.env.REQUESTED_MP_PUBLIC_KEY;
  const growth = process.env.REQUESTED_MP_GROWTH_PLAN;
  const pro = process.env.REQUESTED_MP_PRO_PLAN;
  if (!/^APP_USR-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key) ||
      ![growth, pro].every(id => /^[a-f0-9]{32}$/.test(id)) || growth === pro ||
      existing.TROVIO_MP_WEBHOOK_ENABLED !== 'true' || !existing.TROVIO_MP_APPLICATION ||
      !existing.TROVIO_MP_COLLECTOR) throw Error('INVALID_MP_CONFIG');
  Object.assign(config, {
    TROVIO_MP_MODE: 'both', TROVIO_MP_PUBLIC_KEY: key,
    TROVIO_MP_GROWTH_PLAN: growth, TROVIO_MP_PRO_PLAN: pro,
  });
}
if (process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_BASIC_TEST) {
  const enabled = process.env.REQUESTED_BASIC_TEST;
  if (!['true', 'false'].includes(enabled)) throw Error('INVALID_BASIC_TEST');
  if (enabled === 'true' && (!['hosted','both'].includes(config.TROVIO_MP_MODE) ||
      config.TROVIO_MP_WEBHOOK_ENABLED !== 'true')) throw Error('MP_HOSTED_REQUIRED');
  config.COTIZAPP_BASIC_TEST = enabled;
}
if (process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_MP_CARD === 'true') {
  if (process.env.REQUESTED_MP_HOSTED || !process.env.REQUESTED_MP_PUBLIC_KEY ||
      !['TROVIO_MP_WEBHOOK_SECRET','TROVIO_MERCADOPAGO_TOKEN'].every(key =>
        result.data.serviceConfig?.secretEnvironmentVariables?.some(s=>s.key===key)))
    throw Error('CARD_CONFIG_REQUIRED');
  const token=await secretValue(auth,'TROVIO_MERCADOPAGO_TOKEN');
  for(const [id,price] of [[config.TROVIO_MP_GROWTH_PLAN,9990],[config.TROVIO_MP_PRO_PLAN,19990]]) {
    const response=await fetch('https://api.mercadopago.com/preapproval_plan/'+id,{
      redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error('MP_PLAN_UNAVAILABLE');
    const plan=await response.json(), cycle=plan.auto_recurring;
    if(plan.id!==id || plan.status!=='active' || String(plan.collector_id)!==config.TROVIO_MP_COLLECTOR ||
        String(plan.application_id)!==config.TROVIO_MP_APPLICATION ||
        cycle?.frequency!==1 || cycle.frequency_type!=='months' || cycle.currency_id!=='CLP' ||
        cycle.transaction_amount!==price || cycle.free_trial || cycle.repetitions ||
        plan.back_url!=='https://trovio.cl/mi-negocio?billing=return') throw Error('MP_TEMPLATE_MISMATCH');
  }
  config.TROVIO_MP_MODE='card';
  config.COTIZAPP_BASIC_TEST='false';
}
if (process.env.TROVIO_LOCAL_DEPLOY === '1' && process.env.REQUESTED_REVIEW_EMAIL) {
  if (!/^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(process.env.REQUESTED_REVIEW_EMAIL)) throw Error('INVALID_REVIEW_EMAIL');
  const version = await auth.request({url: `https://secretmanager.googleapis.com/v1/projects/${project}/secrets/TROVIO_RESEND_API_KEY/versions/latest`});
  if (version.data.state !== 'ENABLED') throw Error('RESEND_KEY_REQUIRED');
  config.TROVIO_RESEND_ENABLED = 'true';
  config.TROVIO_REVIEW_EMAIL = process.env.REQUESTED_REVIEW_EMAIL;
}
if(process.env.GITHUB_SHA)config.TROVIO_RELEASE=process.env.GITHUB_SHA;
await writeFile(new URL('../.env',import.meta.url),Object.entries(config).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join('\n')+'\n',{mode:0o600});
console.log(`Preserving server storage configuration: USE_SQL_DATABASE=${config.USE_SQL_DATABASE}`);
