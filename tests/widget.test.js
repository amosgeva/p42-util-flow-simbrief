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
const text = (el) => (el ? el.textContent.replace(/ /g, ' ').replace(/\s+/g, ' ').trim() : undefined);

// Loads the widget the way Flow does: code runs with `this` = script context and the hook functions in scope.
function makeWidget(opts) {
  const o = Object.assign({ stored: null, metars: {}, simvars: {}, fetch: respond('{}'), dom: new JSDOM('<body></body>') }, opts);
  const win = o.dom.window;
  const doc = win.document;
  const hooks = {};
  const timers = [];
  const fetches = [];
  const logs = [];
  const copied = [];
  const opened = [];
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
      command: {
        copy_text: (t) => copied.push(t),
        open_browser: (u) => opened.push(u),
      },
    },
  };
  const api = {};
  ['run', 'info', 'state', 'style', 'settings_define', 'exit', 'html_created', 'loop_1hz'].forEach((n) => {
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
  const q = (sel) => el.querySelector(sel);
  const fire = (target, type) => target.dispatchEvent(new win.MouseEvent(type, { bubbles: true }));
  return {
    hooks, el, fetches, logs, copied, opened,
    settings: () => hooks.settings_define,
    stored: () => exported,
    field: (name) => text(q('[data-f="' + name + '"]')),
    page: (name) => q('[data-page="' + name + '"]'),
    pageText: (name) => text(q('[data-page="' + name + '"]')),
    qnh: (key) => text(q('[data-qnh="' + key + '"]')),
    activeTab: () => q('.sb_tab.active').getAttribute('data-tab'),
    visible: () => el.style.display === 'flex',
    message: () => (q('[data-f="message_box"]').style.display === 'flex' ? q('[data-f="message"]').innerHTML : null),
    click: (sel) => fire(typeof sel === 'string' ? q(sel) : sel, 'click'),
    dblclick: (sel) => fire(q(sel), 'dblclick'),
    fireTimers: (ms) => timers.filter((t) => t.live && t.ms === ms).forEach((t) => { t.live = false; t.fn(); }),
    search: (qry) => { let res; hooks.search(qry, (r) => { res = r; }); return res[0]; },
  };
}

// label -> value of the key/value rows in a page
function rows(page) {
  const out = {};
  page.querySelectorAll('.sb_kv').forEach((r) => { out[text(r.children[0])] = text(r.children[1]); });
  return out;
}

async function loaded(opts) {
  const w = makeWidget(Object.assign({ stored: { simbrief_id: '1' }, fetch: respond(EGLL) }, opts));
  w.hooks.run();
  await flush();
  return w;
}

test('code stays within what Coherent GT (Chrome 49) supports', () => {
  assert.doesNotThrow(() => acorn.parse('(function(){' + params.code_js + '\n})', { ecmaVersion: 2015 }));
  const code = params.code_js.replace(/^\s*\/\/.*$/gm, '');
  for (const api of ['padStart', 'padEnd', 'Object.values', 'Object.entries', 'async ', 'await ', '.includes(', 'AbortController', '?.', '??', '.closest(']) {
    assert.equal(code.indexOf(api), -1, 'uses ' + api.trim());
  }
  assert.doesNotMatch(params.code_css, /display:\s*grid|[^-]gap:/, 'CSS grid and flex gap need Chrome 57+/84+');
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
  assert.equal(w.field('callsign'), 'SimBrief');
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

test('header shows the flight, age badge and buttons', async () => {
  const w = makeWidget({ stored: { simbrief_id: 'Test Pilot' }, fetch: respond(EGLL) });
  w.hooks.run();
  assert.equal(w.fetches[0], 'https://www.simbrief.com/api/xml.fetcher.php?username=Test%20Pilot&json=1');
  assert.match(w.message(), /Loading/);
  assert.equal(w.hooks.style(), 'armed');
  assert.match(w.el.querySelector('[data-f="refresh_btn"]').className, /spinning/);
  await flush();

  assert.equal(w.message(), null);
  assert.equal(w.field('callsign'), 'TST414');
  assert.equal(w.field('aircraft'), 'A320');
  assert.equal(w.field('citypair'), 'EGLL › ELLX');
  assert.match(w.field('badge'), /^OFP \d+d ago$/);
  assert.match(w.el.querySelector('[data-f="badge"]').className, /stale/);
  assert.doesNotMatch(w.el.querySelector('[data-f="refresh_btn"]').className, /spinning/);
  assert.equal(w.hooks.style(), 'active');
  assert.equal(w.hooks.state(), 'mdi:clipboard-clock-outline:ELLX');
  assert.equal(w.hooks.info(), 'SimBrief<br>TST414 A320<br>EGLL-ELLX');
  assert.equal(w.el.querySelector('[data-f="status"]').style.display, 'none');
});

test('overview: airports, tiles, fuel bar and weight limits', async () => {
  const w = await loaded({ metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1009' } } });
  assert.equal(w.activeTab(), 'overview');
  // labels are uppercase through CSS only, so compare case-insensitively
  const t = w.pageText('overview').replace(/ /g, '').toUpperCase();
  for (const part of ['DEPARTUREEGLL09R', 'Elev83ft', 'TA6000ft', 'Out11:50Z', 'ARRIVALELLX24', 'AltnEDFH', 'In13:10Z',
    'CRZFL350', 'BLOCK01:20', 'DIST302nm', 'CI20', 'BLOCKFUEL5,416kg']) {
    assert.ok(t.indexOf(part.toUpperCase()) >= 0, part + ' in: ' + t);
  }
  assert.equal(w.qnh('dep'), '1009 hPaLIVE');
  assert.equal(w.qnh('arr'), '998 hPaOFP');

  const segments = [...w.page('overview').querySelectorAll('.sb_stack span')].map((s) => s.style.width);
  assert.equal(segments.length, 6, 'trip, cont, altn, res, extra, taxi');
  const legend = [...w.page('overview').querySelectorAll('.sb_legend span')].map(text);
  assert.deepEqual(legend, ['Trip2,413', 'Cont121', 'Altn1,009', 'Res1,112', 'Extra561', 'Taxi200']);

  const weights = [...w.page('overview').querySelectorAll('.sb_weight')].map((r) => [text(r.querySelector('.sb_wvalue')), r.className]);
  assert.deepEqual(weights, [
    ['59,778 / 62,500 kg', 'sb_weight'],
    ['65,044 / 73,500 kg', 'sb_weight'],
    ['62,674 / 64,500 kg', 'sb_weight warn'],
  ]);

  w.settings().show_mt.changed(true);
  const mt = [...w.page('overview').querySelectorAll('.sb_wvalue')].map(text);
  assert.deepEqual(mt, ['59.8 / 62.5 mt', '65.0 / 73.5 mt', '62.7 / 64.5 mt']);
});

test('tabs switch pages and are remembered', async () => {
  const w = await loaded();
  w.click('.sb_tab[data-tab="perf"]');
  assert.equal(w.activeTab(), 'perf');
  assert.equal(w.page('perf').className, 'sb_page active');
  assert.equal(w.page('overview').className, 'sb_page');
  assert.equal(w.stored().tab, 'perf');

  const again = makeWidget({ stored: w.stored(), fetch: respond(EGLL) });
  assert.equal(again.activeTab(), 'perf');
});

test('fuel & weights page', async () => {
  const w = await loaded();
  assert.deepEqual(rows(w.page('fuel')), {
    Taxi: '200 kg', Trip: '2,413 kg', Contingency: '121 kg', Alternate: '1,009 kg', 'Final reserve': '1,112 kg', Extra: '561 kg',
    Block: '5,416 kg', 'Min takeoff': '4,655 kg', 'Plan takeoff': '5,216 kg', 'Plan landing': '2,803 kg',
    Passengers: '150', Cargo: '3,842 kg', Payload: '15,749 kg', OEW: '44,029 kg',
    ZFW: '59,778 / 62,500 kg', TOW: '65,044 / 73,500 kg', LW: '62,674 / 64,500 kg',
  });
});

test('route page uses the navlog for colours, and offers copy and PDF buttons', async () => {
  const w = await loaded();
  const colours = {};
  w.page('route').querySelectorAll('.sb_routetext span').forEach((s) => { colours[s.textContent] = s.style.color; });
  assert.deepEqual(colours, {
    'EGLL/09R': 'rgb(219, 112, 147)', DET1J: 'rgb(255, 228, 225)', DET: 'rgb(250, 250, 210)', L6: 'rgb(173, 216, 230)',
    DVR: 'rgb(250, 250, 210)', UL9: 'rgb(173, 216, 230)', UL607: 'rgb(173, 216, 230)', '5030N00500E': 'rgb(95, 158, 160)',
    BENUX2A: 'rgb(143, 188, 143)', 'ELLX/24': 'rgb(144, 238, 144)',
  });
  assert.equal(text(w.page('route').querySelector('.sb_routetext')), 'EGLL/09R DET1J DET L6 DVR UL9 KONAN UL607 REMBA 5030N00500E BENUX2A ELLX/24');
  assert.match(w.pageText('route'), /SID DET1J · STAR BENUX2A/);
  const profile = rows(w.page('route'));
  assert.equal(profile['Level changes'], 'FL350 EGLL, FL370 REMBA');
  assert.equal(profile['Air distance'], '318 nm');

  w.click('[data-action="copy_route"]');
  assert.deepEqual(w.copied, ['EGLL DET1J DET L6 DVR UL9 KONAN UL607 REMBA 5030N00500E BENUX2A ELLX']);
  assert.equal(w.field('badge'), 'Copied');
  w.click(w.page('route').querySelector('[data-action="copy_fpl"]'));
  assert.match(w.copied[1], /^\(FPL-TST414-IS/);
  w.click(w.page('route').querySelector('[data-action="open_pdf"]'));
  assert.deepEqual(w.opened, ['https://www.simbrief.com/ofp/flightplans/EGLLELLX_PDF_1786793700.pdf']);
});

test('a route without a STAR, where SimBrief names the last leg after a fix', async () => {
  const ofp = JSON.parse(EGLL);
  ofp.general.route = 'DET L6 DVR UL9 KONAN';
  ofp.navlog.fix = [
    { ident: 'DET', type: 'vor', via_airway: 'DCT', is_sid_star: '0' },
    { ident: 'DVR', type: 'vor', via_airway: 'L6', is_sid_star: '0' },
    { ident: 'KONAN', type: 'wpt', via_airway: 'UL9', is_sid_star: '0' },
    { ident: 'ELLX', type: 'apt', via_airway: 'KONAN', is_sid_star: '1' },
  ];
  const w = await loaded({ fetch: respond(JSON.stringify(ofp)) });
  assert.equal(text(w.page('route').querySelector('.sb_label')), 'Route', 'no SID or STAR in the card title');
  const konan = [...w.page('route').querySelectorAll('.sb_routetext span')].filter((s) => s.textContent === 'KONAN');
  assert.equal(konan.length, 0, 'KONAN is a plain waypoint');
});

test('route colour settings, including invalid values', async () => {
  const w = await loaded();
  w.settings().color_sid.changed('#FF000080');
  w.settings().color_airway.changed('red; background: url(x)');
  const span = (t) => [...w.page('route').querySelectorAll('.sb_routetext span')].filter((s) => s.textContent === t)[0];
  assert.equal(span('DET1J').style.color, 'rgba(255, 0, 0, 0.5)');
  assert.equal(span('L6').style.color, 'rgb(173, 216, 230)', 'invalid colour falls back to the default');
  w.settings().route_colors.changed(false);
  assert.equal(w.page('route').querySelectorAll('.sb_routetext span').length, 0);
});

test('without a navlog the route is coloured from its patterns', async () => {
  const w = await loaded({ fetch: respond(KJFK) });
  const colours = {};
  w.page('route').querySelectorAll('.sb_routetext span').forEach((s) => { colours[s.textContent] = s.style.color; });
  assert.equal(colours.ROBUC3, 'rgb(143, 188, 143)', 'last token looks like a STAR');
  assert.equal(colours.DCT, 'rgb(138, 146, 156)');
  assert.equal(colours.MERIT, undefined, 'plain waypoint');
  assert.equal(w.page('route').querySelector('[data-action="copy_fpl"]'), null, 'no ATC plan in this OFP');
  assert.equal(w.page('route').querySelector('[data-action="open_pdf"]'), null, 'no PDF in this OFP');
});

test('weather page shows the OFP METARs and live QNH', async () => {
  const w = await loaded({ metars: { ELLX: 'ELLX 251150Z 24012KT 9999 Q1001' } });
  const t = w.pageText('weather');
  assert.match(t, /DEPARTURE ?EGLL LONDON HEATHROW/i);
  assert.match(t, /EGLL 151120Z AUTO 01008KT 300V050 9999 FEW038 26\/14 Q1017/);
  assert.match(t, /ALTERNATE ?EDFH FRANKFURT HAHN/i);
  const qnh = [...w.page('weather').querySelectorAll('[data-qnh]')].map((n) => n.getAttribute('data-qnh') + '=' + text(n));
  assert.deepEqual(qnh, ['dep=1017 hPaOFP', 'arr=1001 hPaLIVE', 'altn=1016 hPaOFP']);
});

test('perf page: takeoff and landing from the TLR, cruise always', async () => {
  const w = await loaded();
  const r = rows(w.page('perf'));
  assert.equal(r['V1 / VR / V2'], '142 / 145 / 149', 'planned runway 09R, not the first listed');
  assert.equal(r.Thrust, 'FLEX 52°C');
  assert.equal(r.Flaps, 'FULL', 'the landing card is last');
  assert.equal(r.Vref, '134');
  assert.equal(r.LDA, '12467 ft');
  assert.equal(r['Cruise speed'], '447 kt · M.78');
  assert.equal(r['Wind component'], 'H12');
  assert.match(w.pageText('perf'), /TAKEOFF ?RWY 09R/i);
  assert.match(w.pageText('perf'), /LANDING ?RWY 24/i);
  assert.match(w.pageText('perf'), /Flaps ?1\+F/);

  const none = await loaded({ fetch: respond(KJFK) });
  assert.match(none.pageText('perf'), /This OFP has no takeoff or landing performance/);
  assert.equal(rows(none.page('perf'))['Cost index'], '35');
});

test('a lbs OFP with empty values and an alternate list', async () => {
  const w = await loaded({ fetch: respond(KJFK) });
  assert.equal(w.field('callsign'), 'SimBrief', 'no callsign, airline or flight number');
  assert.equal(w.field('citypair'), 'KJFK › KBOS');
  const t = w.pageText('overview').replace(/ /g, '').toUpperCase();
  for (const part of ['CRZ17000FT', 'BLOCK01:02', 'ALTNKPVD']) assert.ok(t.indexOf(part) >= 0, part);
  assert.equal(w.qnh('dep'), '30.12 inHgOFP');
  w.settings().show_mt.changed(true);
  assert.equal(rows(w.page('fuel')).Block, '5,200 lb', 'tonnes only apply to kg plans');
  assert.equal(w.hooks.info(), 'SimBrief<br>C680<br>KJFK-KBOS');
});

test('live QNH accepts the METAR result shapes the sim might return', async () => {
  const cases = [
    ['EGLL 250920Z 27010KT CAVOK 25/15 Q1015 NOSIG', '1015 hPaLIVE'],
    [[{ metarString: 'EGLL 250920Z 27010KT CAVOK 25/15 A2998' }], '29.98 inHgLIVE'],
    [{ metar: 'EGLL 250920Z 27010KT CAVOK 25/15 Q1011' }, '1011 hPaLIVE'],
    [{ altimeterQ: 1012.6 }, '1013 hPaLIVE'],
    [{ altimeterQ: 29.92 }, '29.92 inHgLIVE'],
    [{ altimeterQ: 101560 }, '1016 hPaLIVE'],
  ];
  for (const [result, expected] of cases) {
    const w = await loaded({ metars: { EGLL: result } });
    assert.equal(w.qnh('dep'), expected, JSON.stringify(result));
  }
  const w = await loaded({ metars: { EGLL: { icao: 'EGLL', temp: 20 } } });
  assert.equal(w.qnh('dep'), '1017 hPaOFP', 'unknown shape falls back to the OFP');
  assert.ok(w.logs.indexOf('SimBrief: no METAR QNH for EGLL, callback got 1 argument(s): [{"icao":"EGLL","temp":20}]') >= 0, w.logs.join(' | '));
});

test('METAR lookups that pass nothing, or answer by return value', async () => {
  let w = await loaded({ findMetar: (icao, cb) => { setImmediate(() => cb()); } });
  assert.equal(w.qnh('dep'), '1017 hPaOFP');
  assert.ok(w.logs.indexOf('SimBrief: no METAR QNH for EGLL, callback got 0 argument(s): []') >= 0, w.logs.join(' | '));

  w = await loaded({ findMetar: (icao) => ({ metarString: icao + ' 251150Z 27010KT 9999 Q1004' }) });
  assert.equal(w.qnh('dep'), '1004 hPaLIVE');

  w = await loaded({ findMetar: (icao, cb) => { setImmediate(() => cb(null, { metarString: icao + ' 251150Z 27010KT 9999 Q1002' })); } });
  assert.equal(w.qnh('dep'), '1002 hPaLIVE');
});

test('a missing METAR is logged once per airport', async () => {
  const w = await loaded();
  w.hooks.run();
  w.hooks.run();
  await flush();
  assert.equal(w.logs.filter((l) => /EGLL/.test(l)).length, 1, w.logs.join(' | '));
});

test('at the airport, QNH comes from the sim pressure when there is no METAR', async () => {
  const atHeathrow = { 'A:PLANE LATITUDE': 51.4700, 'A:PLANE LONGITUDE': -0.4543, 'A:SEA LEVEL PRESSURE': 1008.4 };
  let w = await loaded({ simvars: atHeathrow });
  assert.equal(w.qnh('dep'), '1008 hPaLIVE');
  assert.equal(w.qnh('arr'), '998 hPaOFP', 'destination is far away, so it keeps the OFP value');

  w = await loaded({ fetch: respond(KJFK), simvars: { 'A:PLANE LATITUDE': 40.64, 'A:PLANE LONGITUDE': -73.78, 'A:SEA LEVEL PRESSURE': 1019.0 } });
  assert.equal(w.qnh('dep'), '30.09 inHgLIVE', 'inHg where the airport reports in inHg');

  w = await loaded({ simvars: atHeathrow, metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1011' } } });
  assert.equal(w.qnh('dep'), '1011 hPaLIVE', 'a METAR wins over the sim pressure');
});

test('the saved OFP gets live QNH on open, before the refresh finishes', async () => {
  const first = await loaded();
  const w = makeWidget({
    stored: Object.assign(first.stored(), { simbrief_show: false }),
    fetch: () => new Promise(() => {}),
    metars: { EGLL: { metarString: 'EGLL 251150Z 27010KT 9999 Q1009' } },
  });
  w.hooks.run();
  await flush();
  assert.equal(w.field('status'), 'Refreshing...');
  assert.equal(w.qnh('dep'), '1009 hPaLIVE');
});

test('an OFP saved by v1.4 is dropped instead of drawn half-empty', () => {
  const w = makeWidget({ stored: { simbrief_id: '1', ofp: { dep: { icao: 'EGLL' }, arr: { icao: 'ELLX' } } }, fetch: () => new Promise(() => {}) });
  w.hooks.run();
  assert.match(w.message(), /Loading/);
});

test('SimBrief error without a saved OFP shows the reason and a retry button', async () => {
  let body = '{"fetch":{"userid":null,"status":"Error: Unknown UserID"}}';
  const w = makeWidget({ stored: { simbrief_id: 'nobody' }, fetch: () => respond(body)() });
  w.hooks.run();
  await flush();
  assert.match(w.message(), /Error: Unknown UserID\. Try using your Pilot ID/);
  assert.equal(w.hooks.style(), 'error');
  assert.notEqual(w.el.querySelector('[data-f="retry"]').style.display, 'none');
  body = EGLL;
  w.click('[data-f="retry"]');
  await flush();
  assert.equal(w.message(), null);
  assert.equal(w.field('callsign'), 'TST414');
});

test('unreadable response is explained', async () => {
  const w = await loaded({ fetch: respond('<html>502 Bad Gateway</html>') });
  assert.match(w.message(), /unreadable response/);
});

test('after a restart the saved OFP shows at once and survives being offline', async () => {
  const first = await loaded();
  const w = makeWidget({ stored: first.stored(), fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
  assert.ok(w.visible());
  assert.equal(w.message(), null);
  assert.equal(w.field('callsign'), 'TST414');
  assert.equal(w.field('status'), 'Refreshing...');
  await flush();
  assert.equal(w.message(), null);
  assert.equal(w.field('status'), 'Update failed: Could not reach SimBrief. Check your internet connection.');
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
  assert.equal(w.field('citypair'), 'EGLL › ELLX');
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
  assert.equal(w.field('citypair'), 'KJFK › KBOS');
});

test('close button, and double-click on the title bar only', async () => {
  const w = await loaded();
  w.dblclick('.sb_tabs');
  assert.ok(w.visible(), 'double-click on the tabs does nothing');
  w.dblclick('.sb_title');
  assert.equal(w.visible(), false);
  w.hooks.run();
  w.click('[data-action="close"]');
  assert.equal(w.visible(), false);
  assert.equal(w.stored().simbrief_show, false);
});

test('the refresh button reloads', async () => {
  const w = await loaded();
  w.click('[data-action="refresh"]');
  assert.equal(w.fetches.length, 2);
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
  assert.equal(a.field('citypair'), 'EGLL › ELLX');
  assert.equal(b.field('citypair'), 'KJFK › KBOS');
});

test('Flow can still use the widget after exit, and loading then finishes', async () => {
  const w = await loaded();
  w.hooks.exit(); // e.g. a Working Directory reload
  w.click('[data-action="refresh"]');
  assert.equal(w.field('status'), 'Refreshing...');
  await flush();
  assert.equal(w.field('status'), '');
  assert.equal(w.el.querySelector('[data-f="status"]').style.display, 'none');
  assert.equal(w.hooks.style(), 'active');
});

test('the watchdog ends a load that never answers, even if timers never fire', async () => {
  const saved = (await loaded()).stored();
  const realNow = Date.now;
  try {
    const pending = makeWidget({ stored: saved, fetch: () => new Promise(() => {}) });
    assert.equal(pending.field('status'), 'Refreshing...');
    pending.hooks.loop_1hz();
    assert.equal(pending.field('status'), 'Refreshing...', 'not yet');
    const start = realNow();
    Date.now = () => start + 18000;
    pending.hooks.loop_1hz();
    assert.equal(pending.field('status'), 'Update failed: SimBrief did not respond within 15 seconds.');
    assert.equal(pending.hooks.style(), 'error');
    assert.ok(pending.logs.some((l) => /still loading after 17 s/.test(l)), pending.logs.join(' | '));
  } finally {
    Date.now = realNow;
  }
});

test('no updates after exit', async () => {
  let resolve;
  const w = makeWidget({ stored: { simbrief_id: '1' }, fetch: () => new Promise((r) => { resolve = r; }) });
  w.hooks.run();
  w.hooks.exit();
  resolve({ text: () => Promise.resolve(EGLL) });
  await flush();
  assert.equal(w.field('callsign'), 'SimBrief');
});
