// Builds the expenses widget (widgets/expenses, its own Angular project) and copies the result into public/widgets/expenses/
// so the portal serves it from its own origin (the CSP only allows scripts from 'self').
//
//   node scripts/build-widget.mjs               always build
//   node scripts/build-widget.mjs --if-missing  build only when the output is not there yet (used by `npm start`)
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const widget = join(root, 'widgets', 'expenses');
const target = join(root, 'public', 'widgets', 'expenses');

if (process.argv.includes('--if-missing') && existsSync(join(target, 'main.js'))) {
  console.log('Expenses widget already built (public/widgets/expenses/main.js). Run `npm run build:widget` to rebuild.');
  process.exit(0);
}

function run(args) {
  // shell: true so `npm` resolves on Windows (npm.cmd) as well as on Linux (Vercel). The arguments are constants.
  const result = spawnSync(`npm ${args.join(' ')}`, { cwd: widget, stdio: 'inherit', shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(join(widget, 'node_modules'))) run(['ci', '--no-audit', '--no-fund']);
run(['run', 'build']);

const dist = join(widget, 'dist');
const browser = readdirSync(dist)
  .map((name) => join(dist, name, 'browser'))
  .find((dir) => existsSync(join(dir, 'main.js')));
if (!browser) {
  console.error('The widget build produced no main.js under widgets/expenses/dist/*/browser.');
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(browser, target, { recursive: true, filter: (src) => !src.endsWith('index.html') });
console.log(`Expenses widget copied to ${target}`);
