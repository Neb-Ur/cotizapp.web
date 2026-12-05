import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
const source = readFileSync(new URL('../src/assets/demo-repuestos.html', import.meta.url), 'utf8');
test('demo searches, cascades vehicle filters, resets and never calls real inventory', async () => {
  const dom = new JSDOM(source, { runScripts: 'dangerously', beforeParse(w) {
    w.fetch = () => { throw new Error('Demo must not call production'); };
  } });
  try {
    const { document, Event } = dom.window;
    const id = name => document.getElementById(name);
    const names = () => [...document.querySelectorAll('#resultados h2')].map(n => n.textContent);
    const change = (key, value, event = 'change') => {
      const input = id(key);
      input.value = value;
      input.dispatchEvent(new Event(event, { bubbles: true }));
    };
    assert.equal(names().length, 30);
    assert.equal(document.querySelector('meta[name=robots]').content,'noindex, nofollow');
    change('q', 'RADIÁDOR', 'input');
    assert.equal(names().filter(n=>n==='Radiador').length,3);
    change('marca','Mahindra');
    assert.deepEqual([...id('modelo').options].map(o=>o.value),['','KUV100']);
    assert.deepEqual(names(),['Radiador']);
    change('anio','2019');
    change('condicion','Buen estado');
    assert.deepEqual(names(),[]);
    id('filtros').reset();
    await new Promise(resolve => dom.window.setTimeout(resolve,0));
    assert.equal(names().length,30);
    change('marca','Toyota');
    change('modelo','Yaris');
    change('anio','2014');
    assert.equal(names().length,5);
    change('precio','60000','input');
    assert.deepEqual(names(),['Radiador','Farol delantero izquierdo']);
  } finally { dom.window.close(); }
});
