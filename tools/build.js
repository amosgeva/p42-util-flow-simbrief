#!/usr/bin/env node
// Packs src/code.{js,html,css} into the Flow template JSON and regenerates layout.json.
//
//   node tools/build.js            build src -> Flow/templates/<package>.json, update layout.json
//   node tools/build.js --check    exit 1 if the template is out of sync with src (no writes)
//   node tools/build.js --extract  write src/ from the current template (bootstrap / recovery)
//   node tools/build.js --zip      build, then write dist/<package>-v<version>.zip ready for the Community folder
//
// src/ can also be used directly as Flow's "Working Directory" for live editing in the sim.

'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
// The MSFS package name comes from the template, not the checkout folder (which may be named anything).
const templates = fs.readdirSync(path.join(root, 'Flow', 'templates')).filter((f) => f.endsWith('.json'));
if (templates.length !== 1) throw new Error('Expected one template in Flow/templates, found ' + templates.length);
const pkg = path.basename(templates[0], '.json');
const templatePath = path.join(root, 'Flow', 'templates', pkg + '.json');
const srcDir = path.join(root, 'src');
const SOURCES = { code_js: 'code.js', code_html: 'code.html', code_css: 'code.css' };

// Flow writes .NET-style JSON: CRLF inside code strings and < > & ' escaped as \u00XX.
const toCrlf = (s) => s.replace(/\r?\n/g, '\r\n');
const encode = (obj) =>
  JSON.stringify(obj).replace(/[<>&']/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
const script = template.scripts[0];

function readSources() {
  const out = {};
  for (const key of Object.keys(SOURCES)) {
    let code = fs.readFileSync(path.join(srcDir, SOURCES[key]), 'utf8');
    if (key === 'code_js') code = code.replace(/__VERSION__/g, manifest.package_version);
    out[key] = toCrlf(code);
  }
  return out;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}

// Same shape as MSFSLayoutGenerator: sizes plus Windows FILETIME (100 ns ticks since 1601).
// A file whose size is unchanged keeps its recorded date, so checkouts don't churn layout.json.
function writeLayout() {
  const layoutPath = path.join(root, 'layout.json');
  const previous = {};
  try {
    const raw = fs.readFileSync(layoutPath, 'utf8').replace(/"date":(\d+)/g, '"date":"$1"');
    JSON.parse(raw).content.forEach((e) => { previous[e.path] = e; });
  } catch (e) {
    // no usable layout.json yet
  }
  const files = ['ContentInfo', 'Flow'].flatMap((d) => walk(path.join(root, d))).sort();
  const content = files.map((f) => {
    const st = fs.statSync(f);
    const rel = path.relative(root, f).split(path.sep).join('/');
    const old = previous[rel];
    return {
      path: rel,
      size: st.size,
      date: old && old.size === st.size ? BigInt(old.date) : (BigInt(Math.floor(st.mtimeMs)) + 11644473600000n) * 10000n,
    };
  });
  const json = JSON.stringify({ content }, (k, v) => (typeof v === 'bigint' ? '@@' + v + '@@' : v))
    .replace(/"@@(\d+)@@"/g, '$1');
  fs.writeFileSync(layoutPath, json);
}

const mode = process.argv[2];

if (mode === '--extract') {
  fs.mkdirSync(srcDir, { recursive: true });
  for (const key of Object.keys(SOURCES)) {
    fs.writeFileSync(path.join(srcDir, SOURCES[key]), script.params[key].replace(/\r\n/g, '\n'));
  }
  console.log('Extracted template code into src/');
  process.exit(0);
}

const sources = readSources();
const changed = Object.keys(SOURCES).filter((k) => script.params[k] !== sources[k]);

if (mode === '--check') {
  if (changed.length) {
    console.error('Template out of sync with src/: ' + changed.join(', ') + '. Run: node tools/build.js');
    process.exit(1);
  }
  console.log('Template is in sync with src/.');
  process.exit(0);
}

if (changed.length) {
  Object.assign(script.params, sources);
  script.params.last_edit = Date.now();
  fs.writeFileSync(templatePath, encode(template));
  console.log('Updated ' + path.relative(root, templatePath) + ' (' + changed.join(', ') + ')');
} else {
  console.log('Template already up to date.');
}
writeLayout();
console.log('Regenerated layout.json for v' + manifest.package_version);
if (mode === '--zip') writeZip();

// Only what MSFS needs goes in the release, inside a folder named after the package.
function writeZip() {
  const files = ['manifest.json', 'layout.json', 'ReadMe.txt', 'LICENSE']
    .map((f) => path.join(root, f))
    .concat(['ContentInfo', 'Flow'].flatMap((d) => walk(path.join(root, d))).sort());
  const out = path.join(root, 'dist', pkg + '-v' + manifest.package_version + '.zip');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip(files.map((f) => ({
    name: pkg + '/' + path.relative(root, f).split(path.sep).join('/'),
    data: fs.readFileSync(f),
    mtime: fs.statSync(f).mtime,
  }))));
  console.log('Wrote ' + path.relative(root, out) + ' (' + files.length + ' files)');
}

// Minimal deflate zip writer, so building a release needs no dependencies.
function zip(entries) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const packed = zlib.deflateRawSync(e.data, { level: 9 });
    const d = e.mtime;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);        // version needed
    local.writeUInt16LE(0x0800, 6);    // UTF-8 names
    local.writeUInt16LE(8, 8);         // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);      // version made by
    local.copy(central, 6, 4, 26);     // shared fields: version needed .. uncompressed size
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat(dir, end));
}
