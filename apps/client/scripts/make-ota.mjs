// Zips the contents of dist/ (index.html at the zip root) into ota/rentee-<version>.zip, ready to upload in Admin → App updates.
// Bump "version" in package.json first: installed apps only take bundles NEWER than what they run.
import AdmZip from 'adm-zip';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const dist = new URL('../dist/', import.meta.url);
if (!existsSync(new URL('index.html', dist))) { console.error('dist/index.html missing — run vite build first'); process.exit(1); }
mkdirSync(new URL('../ota/', import.meta.url), { recursive: true });
const zip = new AdmZip();
zip.addLocalFolder(dist.pathname);
const out = new URL(`../ota/rentee-${pkg.version}.zip`, import.meta.url).pathname;
zip.writeZip(out);
const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
console.log(`\nOTA bundle ready: ${out}\n  version : ${pkg.version}\n  sha256  : ${sha}\nUpload it at Admin → App updates (or POST /api/admin/app-bundles).`);
