import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const listed = [...read('sw.js').match(/FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('every file the app loads is saved for offline use', () => {
  const root = new URL('..', import.meta.url);
  const needed = ['css', 'js', 'assets']
    .flatMap((dir) => readdirSync(new URL(dir, root), { recursive: true }).map((file) => `${dir}/${file}`))
    .filter((file) => /\.(css|js|png)$/.test(file));
  for (const file of needed) assert.ok(listed.includes(file), `${file} is missing from sw.js`);
  for (const file of listed) assert.ok(existsSync(new URL(file, root)), `${file} is listed but doesn't exist`);
});

test('the version matches in both places', () => {
  const version = (path) => read(path).match(/VERSION = '([^']+)'/)[1];
  assert.equal(version('sw.js'), version('js/main.js'));
});
