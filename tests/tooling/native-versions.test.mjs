import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { it } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { readVendorMatrix } from '../../scripts/check-workspace.mjs';
import { runVendorCanary } from '../../scripts/vendor-canary.mjs';

const root = new URL('../../', import.meta.url);
const matrix = await readVendorMatrix(fileURLToPath(root));
// An adapter with several native libraries (class-validator) has one group per library.
const adapters = [...new Set(matrix.groups.map((group) => group.adapter))].sort();
const workflow = (name) => readFile(new URL(`.github/workflows/${name}.yml`, root), 'utf8');
/** The workflow's adapter matrix, as a flow list (`adapter: [a, b]`) or a block list. */
const adapterMatrix = (text) => {
  const flow = /^ {8}adapter: \[([^\]\n]+)\]$/m.exec(text)?.[1];
  const block = /^ {8}adapter:\n((?: {10}- [a-z0-9-]+\n)+)/m.exec(text)?.[1];
  const names = flow ? flow.split(',') : block?.trim().split('\n');
  return names?.map((name) => name.replace(/^\s*-?\s*/, '').trim()).sort();
};

it('tests every recorded native version group in CI and in the weekly canary', async () => {
  assert.deepEqual(adapterMatrix(await workflow('runtime-compatibility')), adapters);
  assert.deepEqual(adapterMatrix(await workflow('native-canary')), adapters);
});

it('keeps the canary unprivileged: scheduled or dispatched, read-only and pinned', async () => {
  const text = await workflow('native-canary');
  const triggers = /^on:\n((?: {2}.*\n)+)/m.exec(text)?.[1] ?? '';
  assert.deepEqual(
    [...triggers.matchAll(/^ {2}([a-z_]+):/gm)].map((match) => match[1]),
    ['schedule', 'workflow_dispatch']
  );
  assert.match(text, /^permissions:\n {2}contents: read\n\n/m);
  assert.equal(text.match(/permissions:/g).length, 1);
  assert.match(text, /if: github\.repository == 'JeffreyNijs\/mimlet'/);
  assert.match(text, /persist-credentials: false/);
  assert.doesNotMatch(text, /secrets\.|pull_request|issues: write|contents: write/);
  const actions = [...text.matchAll(/uses: ([^\s]+)/g)].map((match) => match[1]);
  assert(actions.length > 0);
  for (const action of actions) assert.match(action, /^[a-z0-9-]+\/[a-z0-9-]+@[0-9a-f]{40}$/);
  // The adapter name reaches the shell through the environment, not template expansion.
  assert.match(text, /run: node scripts\/test-vendor-versions\.mjs "\$ADAPTER" --latest/);
});

function canary(dependency, resolveLatest, check = async () => {}) {
  const group = matrix.groups.find((entry) => entry.dependency === dependency);
  assert(group);
  const reports = [];
  const warnings = [];
  const run = () =>
    runVendorCanary(group, {
      resolveLatest,
      check,
      report: (result) => reports.push(result),
      warn: (message) => warnings.push(message),
    });
  return { run, reports, warnings };
}

it('reports newer unsupported major and 0.x minor lines without pretending to test them', async () => {
  for (const [dependency, latest] of [
    ['arktype', '3.0.4'],
    ['class-validator', '0.16.0'],
  ]) {
    const { run, reports, warnings } = canary(
      dependency,
      () => latest,
      () => {
        assert.fail('an unsupported native library must not be installed or tested');
      }
    );
    await run();
    assert.deepEqual(
      reports.map((report) => report.status),
      ['outside-supported-range']
    );
    assert.equal(reports[0].latest, latest);
    assert.equal(warnings.length, 1);
    assert(warnings[0].includes(`${dependency}@${latest} was not tested`));
  }
});

it('tests versions inside the published range and reports a supported failure as red', async () => {
  const failure = new Error('native adapter regression');
  const { run, reports, warnings } = canary(
    'effect',
    () => '4.2.1',
    (latest) => {
      assert.equal(latest, '4.2.1');
      throw failure;
    }
  );
  await assert.rejects(run, (error) => error === failure);
  assert.deepEqual(
    reports.map((report) => report.status),
    ['supported-check-failed']
  );
  assert.deepEqual(warnings, []);
  const success = canary('effect', () => '4.2.1');
  await success.run();
  assert.deepEqual(
    success.reports.map((report) => report.status),
    ['passed']
  );
});

it('fails closed on resolver errors, invalid versions, and a latest tag below the floor', async () => {
  const resolverFailure = new Error('registry resolution failed');
  const failure = canary('arktype', () => {
    throw resolverFailure;
  });
  await assert.rejects(failure.run, (error) => error === resolverFailure);
  assert.deepEqual(failure.reports, []);
  assert.deepEqual(failure.warnings, []);
  for (const [latest, expected] of [
    ['03.0.4', /expected an exact/],
    ['9007199254740992.0.0', /outside safe integer bounds/],
    ['3.0.4-rc.1', /expected an exact/],
    [null, /expected an exact/],
    [['3.0.4'], /expected an exact/],
    ['2.2.4', /below the supported floor/],
  ]) {
    const { run, reports, warnings } = canary('arktype', () => latest);
    await assert.rejects(run, expected);
    assert.deepEqual(reports, []);
    assert.deepEqual(warnings, []);
  }
});
