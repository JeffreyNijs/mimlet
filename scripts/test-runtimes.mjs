/** Exercise packed consumer entry points in the selected runtime, without workspace imports. */
import { execFileSync } from 'node:child_process';
import { mkdtemp, cp, mkdir, rm } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { locateNpm, withPackedConsumer } from './packed-consumer.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = process.argv[2] ?? 'node';
if (!['node', 'bun', 'deno'].includes(runtime) || process.argv.length > 3)
  throw new Error('Usage: node scripts/test-runtimes.mjs [node|bun|deno]');
const npm = locateNpm();
const executable = runtime === 'node' ? process.execPath : runtime;
function runContract(directory, file, installedNpm = false) {
  const args =
    runtime === 'deno'
      ? [
          'run',
          '--no-config',
          '--no-lock',
          '--cached-only',
          ...(installedNpm ? ['--node-modules-dir=manual'] : []),
          file,
        ]
      : [file];
  // Deno receives no filesystem, environment, subprocess or network API permissions.
  execFileSync(executable, args, { cwd: directory, stdio: 'inherit', timeout: 30_000 });
}
execFileSync(executable, ['--version'], { stdio: 'inherit', timeout: 10_000 });
// Keep the core-only contract free of node_modules so an undeclared package cannot mask failure.
const temporary = await mkdtemp(join(tmpdir(), 'toolkit-runtime-'));
try {
  const [packed] = JSON.parse(
    execFileSync(
      process.execPath,
      [
        npm,
        'pack',
        join(root, 'packages/core'),
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        temporary,
      ],
      { encoding: 'utf8', cwd: temporary, timeout: 30_000 }
    )
  );
  await mkdir(join(temporary, 'core'));
  execFileSync('tar', [
    '-xzf',
    join(temporary, packed.filename),
    '--strip-components=1',
    '-C',
    join(temporary, 'core'),
  ]);
  await cp(join(root, 'tests/runtimes/contract.mjs'), join(temporary, 'contract.mjs'));
  runContract(temporary, 'contract.mjs');
} finally {
  await rm(temporary, { recursive: true, force: true });
}

await withPackedConsumer(join(root, 'tests/compatibility/zod'), async ({ temporary }) => {
  await cp(join(root, 'tests/runtimes/zod-factory.mjs'), join(temporary, 'zod-factory.mjs'));
  runContract(temporary, 'zod-factory.mjs', true);
  // The automatic JSON Schema provider reads MIMLET_GENERATOR_CACHE. Do not grant the
  // Deno worker environment access just to exercise a second entry point.
  if (runtime !== 'deno') {
    await cp(join(root, 'tests/runtimes/zod-automatic.mjs'), join(temporary, 'zod-automatic.mjs'));
    runContract(temporary, 'zod-automatic.mjs', true);
  }
});
