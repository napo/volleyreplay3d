// Fail when the version disagrees between package.json, tauri.conf.json and
// Cargo.toml, or with the expected version passed as an argument (the git
// tag without the leading v, in the release workflow).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')).version;
const conf = JSON.parse(readFileSync(join(appDir, 'src-tauri/tauri.conf.json'), 'utf8')).version;
const cargo = readFileSync(join(appDir, 'src-tauri/Cargo.toml'), 'utf8')
  .match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const expected = process.argv[2];

const versions = { 'package.json': pkg, 'tauri.conf.json': conf, 'Cargo.toml': cargo };
const unique = new Set(Object.values(versions));
if (unique.size !== 1) {
  console.error('Version mismatch:', versions);
  process.exit(1);
}
if (expected && expected !== pkg) {
  console.error(`Tag version ${expected} does not match app version ${pkg}`);
  process.exit(1);
}
console.log(`Version ${pkg} consistent across package.json, tauri.conf.json, Cargo.toml`);
