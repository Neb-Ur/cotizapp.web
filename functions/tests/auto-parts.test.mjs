import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { parseAutoDonor } from '../lib/domain/auto-parts.js';
import { findAutoParts, replaceAutoPartPhoto, saveAutoDonor, storeInventory } from '../lib/services/auto-parts.service.js';
import { applySchemaMigrations, HISTORICAL_MIGRATIONS } from '../scripts/lib/schema-migrations.mjs';

test('dismantler inventory saves parts in a batch and exposes only public available stock', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const query = db.query.bind(db);
  const pool = {query, connect: async () => ({query, release() {}})};
  const migrationClient = {query: async (sql, params) => params ? query(sql, params) : (await db.exec(sql)).at(-1)};
  await applySchemaMigrations(migrationClient, {
    migrations: [...HISTORICAL_MIGRATIONS, '025-compact-schema.sql', '026-auto-parts-catalog.sql']
  });
  await query("INSERT INTO findi.users(id,role,name,email) VALUES ('u','ferreteria','Owner','u@example.test')");
  await query(`INSERT INTO findi.stores(id,owner_id,business_name,business_type,agreement_status,agreement_version,agreement_document_hash,public_phone)
    VALUES ('s','u','Desarmaduría','desarmaduria','vigente','v1','doc','+56912345678')`);
  const id = randomUUID();
  const part = {id:randomUUID(), name:'Módulo ABS', system:'Frenos', price:20000, stock:1, condition:'usado', published:true, partNumber:'P-789'};
  const input = {revision:0, make:'Citroën', model:'C3', year:2018, engine:'1.6', internalCode:'PRIVADO', parts:[part]};
  assert.equal(parseAutoDonor(id, {...input, parts:[{...part, stock:-1}]}), null);
  assert.equal(parseAutoDonor(id, {...input, parts:[part, part]}), null);
  await saveAutoDonor(pool, 's', parseAutoDonor(id, input));
  assert.equal((await storeInventory(pool, 's'))[0].parts[0].stock, 1);
  await assert.rejects(saveAutoDonor(pool, 's', parseAutoDonor(id, input)), {code:'AUTO_REVISION_CONFLICT'});

  const filters = {terms:['modulo','citroen','p-789'], system:'Frenos', year:2018, offset:0, agreementVersion:'v1', agreementHash:'doc'};
  const photo = {url:'https://example.test/detail', thumbnailUrl:'https://example.test/thumb', storagePath:'private', thumbnailPath:'private'};
  await replaceAutoPartPhoto(pool, 's', part.id, photo);
  await assert.rejects(replaceAutoPartPhoto(pool, 'other', part.id, null), {code:'AUTO_PART_NOT_FOUND'});
  const {items} = await findAutoParts(pool, filters);
  assert.equal(items.length, 1);
  assert.equal(items[0].phone, '+56912345678');
  assert.equal(items[0].imageUrl, photo.thumbnailUrl);
  assert.equal('internalCode' in items[0], false);
  assert.equal('storagePath' in items[0], false);
  const excessive = Array.from({length:100}, () => ({...part,id:randomUUID()}));
  await assert.rejects(saveAutoDonor(pool, 's', parseAutoDonor(randomUUID(), {...input, parts:excessive})), {code:'AUTO_PARTS_LIMIT'});
  await saveAutoDonor(pool, 's', parseAutoDonor(id, {...input, revision:1, parts:[{...part, stock:0}]}));
  assert.equal((await findAutoParts(pool, filters)).items.length, 0);
  const removed = await saveAutoDonor(pool, 's', parseAutoDonor(id, {...input, revision:2, parts:[]}));
  assert.deepEqual(removed, [photo]);
});
