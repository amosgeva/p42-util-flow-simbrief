// Runs the packed widget from the Flow template against a mocked Flow API and jsdom.
// Run `node tools/build.js` first (npm test does this) so the template matches src/.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const acorn = require('acorn');

const root = path.resolve(__dirname, '..');
const pkg = path.basename(fs.readdirSync(path.join(root, 'Flow', 'templates')).filter((f) => f.endsWith('.json'))[0], '.json');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const params = JSON.parse(fs.readFileSync(path.join(root, 'Flow', 'templates', pkg + '.json'), 'utf8')).scripts[0].params;
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const EGLL = fixture('ofp-egll-ellx.json');
const KJFK = fixture('ofp-kjfk-kbos-lbs.json');

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};
const respond = (body) => () => Promise.resolve({ text: () => Promise.resolve(body) });

// Loads the widget the way Flow does: code runs with `this` = script context and the hook functions in scope.
function makeWidget(opts) {
  const o = Object.assign({ stored: null, metars: {}, simvars: {}, fetch: respond('{}'), dom: new JSDOM('<body></body>') }, opts);
  const doc = o.dom.window.document;
  const hooks = {};
  const timers = [];
  const fetches = [];
  const logs = [];
  let exported = null;

  const wrapper = doc.createElement('div');
  wrapper.innerHTML = params.code_html;
  doc.body.appendChild(wrapper);

  const ctx = {
    $api: {
      datastore: {
        import: (s) => Object.assign({}, s, o.stored ? JSON.parse(JSON.stringify(o.stored)) : {}),
        export: (d) => { exported = JSON.parse(JSON.stringify(d)); },
      },
      weather: {
        find_metar_by_icao: o.findMetar || ((icao, cb) => { setImmediate(() => cb(o.metars[icao] || null)); }),
      },
      variables: {
        get: (name) => (name in o.simvars ? o.simvars[name] : 0),
      },
    },
  };
  const api = {};
  ['run', 'info', 'state', 'style', 'settings_define', 'exit', 'html_created'].forEach((n) => {
    api[n] = (fn) => { hooks[n] = fn; };
  });
  api.search = (prefixes, fn) => { hooks.search = fn; hooks.prefixes = prefixes; };
  const env = {
    document: doc,
    fetch: (url) => { fetches.push(url); return o.fetch(url); },
    setTimeout: (fn, ms) => timers.push({ fn, ms, live: true }),
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].live = false; },
    console: { log: (m) => logs.push(m) },
  };
  const names = Object.keys(env).concat(Object.keys(api));
  new Function(names.join(','), params.code_js).apply(ctx, names.map((n) => (n in env ? env[n] : api[n])));
  hooks.html_created(wrapper);

  const el = wrapper.querySelector('#p42_simbrief');
  return {
    hooks, el, fetches, logs,
    settings: () => hooks.settings_define,
    stored: () => exported,
    field: (name) => el.querySelector('[data-f="' + name + '"]').textContent.replace(/ /g, ' ').trim(),
    html: (name) => el.querySelector('[data-f="' + name + '"]').innerHTML,
    visible: () => el.style.display === 'flex',
    message: () => (el.querySelector('.error_div_class').style.display === 'flex' ? el.querySelector('[data-f="errormsg"]').innerHTML : null),
    fireTimers: (ms) => timers.filter((t) => t.live && t.ms === ms).forEach((t) => { t.live = false; t.fn(); }),
    search: (q) => { let res; hooks.search(q, (r) => { res = r; }); return res[0]; },
  };
}

test('code stays within what Coherent GT (Chrome 49) supports', () => {
  assert.doesNotThrow(() => acorn.parse('(function(){' + params.code_js + '\n})', { ecmaVersion: 2015 }));
  const code = params.code_js.replace(/^\s*\/\/.*$/gm, '');
  for (const api of ['padStart', 'padEnd', 'Object.values', 'Object.entries', 'async ', 'await ', '.includes(', 'AbortController', '?.', '??']) {
    assert.equal(code.indexOf(api), -1, 'uses ' + api.trim());
  }
  assert.ok(params.code_js.indexOf('v' + manifest.package_version) > 0, 'version injected');
});

test('package.json and manifest.json versions match', () => {
  assert.equal(require('../package.json').version, manifest.package_version);
});

test('first run without an id asks for one and does not fetch', () => {
  const w = makeWidget();
  assert.equal(w.visible(), false);
  assert.equal(w.hooks.run(), 200);
  assert.ok(w.visible());
  assert.match(w.message(), /id not set/);
  assert.equal(w.fetches.length, 0);
  assert.match(w.hooks.info(), /No id/);
  assert.equal(w.el.getAttribute('data-defaultx'), '30');
});

test('setting the id trims it and reloads once typing stops', () => {
  const w = makeWidget();
  w.hooks.run();
  w.settings().simbrief_id.changed('  123456 ');
  assert.equal(w.stored().simbrief_id, '123456');
  assert.equal(w.fetches.length, 0);
  w.fireTimers(1500);
  assert.deepEqual(w.fetches, ['https://www.simbrief.com/api/xml.fetcher.php?userid=123456&json=1']);
});

test('renders a kg OFP with live QNH', async () => {
  const w = makeWidget({
    stored: { simbrief_id: 'Test Pilot' },
    fetch: respond(EGLL),
    metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1009 RMK Q1234', altimeterQ: 1009 } },
  });
  w.hooks.run();
  assert.equal(w.fetches[0], 'https://www.simbrief.com/api/xml.fetcher.php?username=Test%20Pilot&json=1');
  assert.match(w.message(), /Loading/);
  assert.equal(w.hooks.style(), 'armed');
  await flush();

  assert.equal(w.message(), null);
  assert.match(w.field('ofptime'), /^15 Aug 11:35Z \(.+\)$/);
  const expected = {
    airac: '2608', flightno: 'TST414', aircraft: 'A320', time: '01:20', distance: '302 nm',
    dep_airport: 'EGLL / LHR', dep_rwy: '09R', dep_elev: '83 ft', dep_qnh: '1009 hPa',
    arr_airport: 'ELLX / LUX', arr_rwy: '24', arr_elev: '1234 ft', arr_qnh: '998 hPa ofp', alt_airport: 'EDFH',
    crz_alt: 'FL350', tropo_alt: '38947 ft', trans_alt: '6000 -> 5000 ft',
    avg_wind: '246 / 028', wind_comp: 'H12', wind_isa: 'M3', costindex: '20',
    pax: '150', cargo: '3842 kg', payload: '15749 kg', est_zfw: '59778 kg', est_tow: '65044 kg', est_ldw: '62674 kg',
    plan_ramp: '5416 kg', reserve_fuel: '1112 kg', reserve_alt_fuel: '2121 kg', status: '',
  };
  for (const k of Object.keys(expected)) assert.equal(w.field(k), expected[k], k);
  assert.equal(w.hooks.style(), 'active');
  assert.equal(w.hooks.state(), 'mdi:clipboard-clock-outline:ELLX');
  assert.equal(w.hooks.info(), 'SimBrief<br>TST414 A320<br>EGLL-ELLX');
  assert.ok(JSON.stringify(w.stored()).length < 3000, 'cached OFP stays small');
  assert.deepEqual(w.logs, ['SimBrief: no METAR QNH for ELLX, callback got 1 argument(s): [null]']);

  w.settings().show_mt.changed(true);
  assert.equal(w.field('est_tow'), '65.0 mt');
  assert.equal(w.field('plan_ramp'), '5.4 mt');
});

test('renders a lbs OFP with empty values and an alternate list', async () => {
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(KJFK) });
  w.hooks.run();
  await flush();
  const expected = {
    flightno: '--', aircraft: 'C680', time: '01:02', crz_alt: '17000 ft', tropo_alt: '--', trans_alt: '18000 ft',
    dep_qnh: '30.12 inHg ofp', arr_qnh: '30.08 inHg ofp', alt_airport: 'KPVD', wind_comp: 'T15', wind_isa: 'P4',
    cargo: '0 lb', est_tow: '26400 lb', reserve_alt_fuel: '1150 lb',
  };
  for (const k of Object.keys(expected)) assert.equal(w.field(k), expected[k], k);
  w.settings().show_mt.changed(true);
  assert.equal(w.field('est_tow'), '26400 lb', 'tonnes only apply to kg plans');
  assert.equal(w.hooks.info(), 'SimBrief<br>C680<br>KJFK-KBOS');
});

test('live QNH accepts the METAR result shapes the sim might return', async () => {
  const cases = [
    ['LLBG 250920Z 27010KT CAVOK 25/15 Q1015 NOSIG', '1015 hPa'],
    [[{ metarString: 'LLBG 250920Z 27010KT CAVOK 25/15 A2998' }], '29.98 inHg'],
    [{ metar: 'LLBG 250920Z 27010KT CAVOK 25/15 Q1011' }, '1011 hPa'],
    [{ altimeterQ: 1012.6 }, '1013 hPa'],
    [{ altimeterQ: 29.92 }, '29.92 inHg'],
    [{ altimeterQ: 101560 }, '1016 hPa'],
  ];
  for (const [result, expected] of cases) {
    const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL), metars: { EGLL: result } });
    w.hooks.run();
    await flush();
    assert.equal(w.field('dep_qnh'), expected, JSON.stringify(result));
  }
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL), metars: { EGLL: { icao: 'EGLL', temp: 20 } } });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1017 hPa ofp', 'unknown shape falls back to the OFP');
  assert.ok(w.logs.indexOf('SimBrief: no METAR QNH for EGLL, callback got 1 argument(s): [{"icao":"EGLL","temp":20}]') >= 0, w.logs.join(' | '));
});

test('the saved OFP gets live QNH on open, before the refresh finishes', async () => {
  const first = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  first.hooks.run();
  await flush();
  const w = makeWidget({
    stored: Object.assign(first.stored(), { simbrief_show: false }),
    fetch: () => new Promise(() => {}),
    metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1009' } },
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('status'), 'refreshing...');
  assert.equal(w.field('dep_qnh'), '1009 hPa');
});

test('labels stay grouped with their values', () => {
  const w = makeWidget();
  const loose = [...w.el.querySelectorAll('.pre_class')].filter((l) => !l.parentNode.classList.contains('pair_class'));
  assert.deepEqual(loose.map((l) => l.textContent), []);
});

test('at the airport, QNH comes from the sim pressure when there is no METAR', async () => {
  const atHeathrow = { 'A:PLANE LATITUDE': 51.4700, 'A:PLANE LONGITUDE': -0.4543, 'A:SEA LEVEL PRESSURE': 1008.4 };
  let w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL), simvars: atHeathrow });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1008 hPa');
  assert.equal(w.field('arr_qnh'), '998 hPa ofp', 'destination is far away, so it keeps the OFP value');

  const atJfk = { 'A:PLANE LATITUDE': 40.64, 'A:PLANE LONGITUDE': -73.78, 'A:SEA LEVEL PRESSURE': 1019.0 };
  w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(KJFK), simvars: atJfk });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '30.09 inHg', 'inHg where the airport reports in inHg');

  w = makeWidget({
    stored: { simbrief_id: '1' }, fetch: respond(EGLL), simvars: atHeathrow,
    metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1011' } },
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1011 hPa', 'a METAR wins over the sim pressure');
});

test('a missing METAR is logged once per airport', async () => {
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  w.hooks.run(); // open: saved OFP lookup + refreshed OFP lookup
  await flush();
  w.hooks.run(); // close
  w.hooks.run(); // open again
  await flush();
  assert.deepEqual(w.logs.filter((l) => /EGLL/.test(l)).length, 1, w.logs.join(' | '));
});

test('METAR lookups that pass nothing, or answer by return value', async () => {
  // callback runs with no arguments: logged, OFP value kept
  let w = makeWidget({
    stored: { simbrief_id: '1' }, fetch: respond(EGLL),
    findMetar: (icao, cb) => { setImmediate(() => cb()); },
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1017 hPa ofp');
  assert.ok(w.logs.indexOf('SimBrief: no METAR QNH for EGLL, callback got 0 argument(s): []') >= 0, w.logs.join(' | '));

  // result returned directly instead of through the callback
  w = makeWidget({
    stored: { simbrief_id: '1' }, fetch: respond(EGLL),
    findMetar: (icao) => ({ metarString: icao + ' 251150Z 27010KT 9999 Q1004' }),
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1004 hPa');

  // result as the second callback argument, e.g. (error, metar)
  w = makeWidget({
    stored: { simbrief_id: '1' }, fetch: respond(EGLL),
    findMetar: (icao, cb) => { setImmediate(() => cb(null, { metarString: icao + ' 251150Z 27010KT 9999 Q1002' })); },
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('dep_qnh'), '1002 hPa');
});

test('route colouring', async () => {
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  w.hooks.run();
  await flush();
  const colours = {};
  w.el.querySelectorAll('[data-f="route"] span').forEach((s) => { colours[s.textContent] = s.style.color; });
  assert.deepEqual(colours, {
    'EGLL/09R': 'palevioletred', DET1J: 'mistyrose', DET: 'lightgoldenrodyellow', L6: 'lightblue', DVR: 'lightgoldenrodyellow',
    UL9: 'lightblue', UL607: 'lightblue', '5030N00500E': 'cadetblue', BENUX2A: 'darkseagreen', 'ELLX/24': 'lightgreen',
  });
  assert.equal(w.field('route'), 'EGLL/09R DET1J DET L6 DVR UL9 KONAN UL607 REMBA 5030N00500E BENUX2A ELLX/24');
  w.settings().route_colors.changed(false);
  assert.equal(w.el.querySelectorAll('[data-f="route"] span').length, 0);
});

test('SimBrief error without a cached OFP shows the reason', async () => {
  const w = makeWidget({ stored: { simbrief_id: 'nobody' }, fetch: respond('{"fetch":{"userid":null,"status":"Error: Unknown UserID"}}') });
  w.hooks.run();
  await flush();
  assert.match(w.message(), /Error: Unknown UserID\. Try using your Pilot ID/);
  assert.equal(w.hooks.style(), 'error');
});

test('unreadable response is explained', async () => {
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond('<html>502 Bad Gateway</html>') });
  w.hooks.run();
  await flush();
  assert.match(w.message(), /unreadable response/);
});

test('after a restart the cached OFP shows at once and survives being offline', async () => {
  const first = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  first.hooks.run();
  await flush();

  const w = makeWidget({ stored: first.stored(), fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
  assert.ok(w.visible());
  assert.equal(w.message(), null);
  assert.equal(w.field('dep_airport'), 'EGLL / LHR');
  assert.equal(w.field('status'), 'refreshing...');
  await flush();
  assert.equal(w.message(), null);
  assert.equal(w.field('status'), 'update failed: Could not reach SimBrief. Check your internet connection.');
});

test('timeout, then a late response still fills the window', async () => {
  let resolve;
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: () => new Promise((r) => { resolve = r; }) });
  w.hooks.run();
  w.fireTimers(15000);
  assert.match(w.message(), /did not respond within 15 seconds/);
  resolve({ text: () => Promise.resolve(EGLL) });
  await flush();
  assert.equal(w.message(), null);
  assert.equal(w.field('dep_airport'), 'EGLL / LHR');
});

test('an older response never overwrites a newer one', async () => {
  const pending = [];
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: () => new Promise((r) => pending.push(r)) });
  w.hooks.run(); // open
  w.hooks.run(); // close
  w.hooks.run(); // open again
  pending[1]({ text: () => Promise.resolve(KJFK) });
  await flush();
  pending[0]({ text: () => Promise.resolve(EGLL) });
  await flush();
  assert.equal(w.field('dep_airport'), 'KJFK / JFK');
});

test('otto commands', async () => {
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  assert.deepEqual(w.hooks.prefixes, ['simbrief']);
  assert.equal(w.search('simbrief').label, 'Show SimBrief OFP');
  assert.equal(w.search('simbrief off').label, 'Hide SimBrief OFP');
  assert.equal(w.search('simbrief refresh').label, 'Reload latest SimBrief OFP');
  assert.equal(w.search('simbrief id').execute, null);
  assert.equal(w.search('simbrief id <b>x</b>').label, 'Set SimBrief id to &lt;b&gt;x&lt;/b&gt;');

  assert.equal(w.search('simbrief id NewPilot').execute(), false);
  assert.equal(w.stored().simbrief_id, 'NewPilot');
  assert.ok(w.visible());
  assert.match(w.fetches[w.fetches.length - 1], /username=NewPilot/);
  assert.equal(w.settings().simbrief_id.value, 'NewPilot');
  await flush();
  assert.equal(w.search('simbrief').label, 'Hide SimBrief OFP');
});

test('two widgets in the same document stay independent', async () => {
  const dom = new JSDOM('<body></body>');
  const a = makeWidget({ dom, stored: { simbrief_id: '1' }, fetch: respond(EGLL) });
  const b = makeWidget({ dom, stored: { simbrief_id: '2' }, fetch: respond(KJFK) });
  a.hooks.run();
  b.hooks.run();
  await flush();
  assert.equal(a.field('dep_airport'), 'EGLL / LHR');
  assert.equal(b.field('dep_airport'), 'KJFK / JFK');
});

test('no updates after exit', async () => {
  let resolve;
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: () => new Promise((r) => { resolve = r; }) });
  w.hooks.run();
  w.hooks.exit();
  resolve({ text: () => Promise.resolve(EGLL) });
  await flush();
  assert.equal(w.field('dep_airport'), '--');
});
