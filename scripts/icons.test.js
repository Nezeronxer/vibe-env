// Verify the desktop resources without requiring an icon generator on every CI worker.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
const icon = name => read('app/icons/' + name);
const { bundle } = JSON.parse(read('app/tauri.conf.json'));
for (const name of bundle.icon) assert.ok(read('app/' + name).length, name);
assert.equal(bundle.windows.nsis.installerIcon, 'icons/icon.ico');
assert.equal(bundle.windows.nsis.uninstallerIcon, 'icons/icon.ico');
assert.match(read('ui/icons/nightshift.svg').toString(), /<g id="mark"/);
assert.deepEqual(read('app/icon.svg'), read('ui/icons/nightshift.svg'), 'desktop and UI logo differ');

function png(data, size) {
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(data.readUInt32BE(16), size);
  assert.equal(data.readUInt32BE(20), size);
  assert.equal(data[25], 6, 'expected an RGBA image');
  assert.equal(data.subarray(-8, -4).toString(), 'IEND');
}
for (const [file, size] of Object.entries({
  '32x32.png': 32, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512, 'tray.png': 44
})) png(icon(file), size);

const ico = icon('icon.ico'), sizes = new Set();
assert.equal(ico.readUInt32LE(0), 0x10000);
for (let i = 0; i < ico.readUInt16LE(4); i++) {
  const entry = 6 + 16 * i, size = ico[entry] || 256;
  const offset = ico.readUInt32LE(entry + 12), length = ico.readUInt32LE(entry + 8);
  assert.equal(ico[entry + 1] || 256, size);
  png(ico.subarray(offset, offset + length), size);
  sizes.add(size);
}
for (const size of [16, 24, 32, 48, 64, 256]) assert.ok(sizes.has(size), 'missing Windows icon ' + size);

const icns = icon('icon.icns');
assert.equal(icns.toString('ascii', 0, 4), 'icns');
assert.equal(icns.readUInt32BE(4), icns.length);
const needed = new Map([['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]]);
for (let start = 8; start < icns.length;) {
  const type = icns.toString('ascii', start, start + 4), length = icns.readUInt32BE(start + 4);
  assert.ok(length >= 8 && start + length <= icns.length, type);
  if (needed.has(type)) png(icns.subarray(start + 8, start + length), needed.get(type));
  needed.delete(type);
  start += length;
}
assert.equal(needed.size, 0, 'missing a macOS icon');
console.log('PASS desktop icon sizes, transparency, tray, installer and package references');
