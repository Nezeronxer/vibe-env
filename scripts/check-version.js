// One version across the app, Cargo workspace, release tag and source installer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const { version } = JSON.parse(read('app/tauri.conf.json'));
assert.match(version, /^\d+\.\d+\.\d+$/);
const lock = read('Cargo.lock').split('[[package]]');
for (const crate of ['core', 'app']) {
  const name = 'nightshift-' + crate;
  const entry = lock.find(item => item.includes('name = "' + name + '"'));
  assert.ok(entry, name);
  for (const body of [read(crate + '/Cargo.toml'), entry]) {
    assert.equal(/^version = "([^"]+)"/m.exec(body)?.[1], version, name + ' version');
  }
}
assert.equal(/^pkgver=(.+)$/m.exec(read('app/installer/aur/PKGBUILD'))?.[1], version, 'Arch version');
if (process.argv[2]) assert.equal(process.argv[2], 'v' + version, 'release tag');
console.log('PASS Nightshift ' + version);
