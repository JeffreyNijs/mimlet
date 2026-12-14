/** Browser acceptance runs against installed npm tarballs, not source aliases. */
import assert from 'node:assert/strict';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withPackedConsumer } from './packed-consumer.mjs';
import { browserOptions } from './browser-options.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const options = browserOptions(process.argv.slice(2));
const fixture = join(root, 'tests/browser');
await withPackedConsumer(fixture, async ({ temporary }) => {
  for (const file of await readdir(fixture)) {
    if (
      [
        'node_modules',
        'package.json',
        'package-lock.json',
        'playwright-report',
        'test-results',
      ].includes(file)
    )
      continue;
    await cp(join(fixture, file), join(temporary, file), { recursive: true });
  }
  // Reuse the pinned browser bundler as tooling, but resolve the app's public imports
  // from the isolated consumer. Inspect emitted module attribution, not bundle sizes.
  const requireDocs = createRequire(join(root, 'apps/docs/package.json'));
  const { build } = await import(pathToFileURL(requireDocs.resolve('vite')).href);
  const generator =
    /(?:^|\/)node_modules\/(?:@mimlet\/json-schema|ajv|ajv-formats|json-schema-faker)(?:\/|$)/;
  const environment = process.env.NODE_ENV;
  try {
    for (const name of ['factory', 'automatic']) {
      const result = await build({
        root: temporary,
        configFile: false,
        publicDir: false,
        envFile: false,
        logLevel: 'error',
        build: {
          write: false,
          minify: true,
          target: 'es2022',
          lib: { entry: join(temporary, 'zod', `${name}.mjs`), formats: ['es'] },
        },
      });
      const outputs = Array.isArray(result) ? result : [result];
      const chunks = outputs.flatMap((item) => ('output' in item ? item.output : []));
      assert.equal(chunks.length, 1, `expected one browser bundle for ${name}`);
      const [chunk] = chunks;
      assert(chunk?.type === 'chunk');
      const generationModules = Object.entries(chunk.modules)
        .filter(
          ([id, module]) => module.renderedLength > 0 && generator.test(id.replaceAll('\\', '/'))
        )
        .map(([id]) => id);
      if (name === 'factory') {
        assert.deepEqual(generationModules, [], 'factory-only bundle retained generation modules');
      } else {
        // A positive control prevents a broken attribution check from passing vacuously.
        assert(generationModules.length > 0, 'automatic bundle did not retain generation modules');
      }
      await writeFile(join(temporary, 'zod', `${name}.js`), chunk.code);
    }
  } finally {
    // Vite sets NODE_ENV during builds; keep the rest of the runner independent.
    if (environment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = environment;
  }
  // The docs sandbox is not a package: smoke-test the exact bundles the website ships,
  // built from the workspace packages the same way `pnpm docs:build` builds them.
  execFileSync('pnpm', ['--dir', 'apps/docs', 'docs:runtime'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    timeout: 300_000,
  });
  execFileSync(
    process.execPath,
    [join(root, 'apps/docs/scripts/sandbox-runtime.ts'), '--out', join(temporary, 'sandbox')],
    { cwd: root, stdio: 'inherit', timeout: 300_000 }
  );
  const cli = join(temporary, 'node_modules/@playwright/test/cli.js');
  try {
    if (options.install) {
      execFileSync(
        process.execPath,
        [cli, 'install', '--with-deps', 'chromium', 'firefox', 'webkit'],
        {
          cwd: temporary,
          stdio: 'inherit',
          timeout: 600_000,
        }
      );
    }
    execFileSync(
      process.execPath,
      [
        cli,
        'test',
        ...(options.list ? ['--list'] : []),
        ...(options.project ? ['--project', options.project] : []),
        '--repeat-each',
        String(options.repeat),
      ],
      {
        cwd: temporary,
        stdio: 'inherit',
        timeout: 900_000,
      }
    );
  } finally {
    const result = join(root, 'test-results/browser');
    await mkdir(result, { recursive: true });
    for (const folder of ['playwright-report', 'test-results']) {
      if (existsSync(join(temporary, folder))) {
        await cp(join(temporary, folder), join(result, folder), { recursive: true });
      }
    }
  }
});
