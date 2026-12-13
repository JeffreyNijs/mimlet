import { compareVersions, groupSupportedRange, satisfiesPeerRange } from './check-workspace.mjs';

/** A newer unsupported line is a compatibility notice, never a successful adapter test. */
export async function runVendorCanary(group, { resolveLatest, check, report, warn }) {
  const supported = groupSupportedRange(group);
  const latest = await resolveLatest();
  // compareVersions checks canonical exact versions, including no leading zeroes or prereleases.
  const relativeToFloor = compareVersions(latest, group.minimum);
  if (!latest.split('.').every((component) => Number.isSafeInteger(Number(component))))
    throw new Error(
      `Unexpected registry latest version outside safe integer bounds for ${group.dependency}`
    );
  const label = `${group.dependency}@${latest}`;
  const result = { dependency: group.dependency, supported, tested: group.range, latest };
  if (relativeToFloor < 0)
    throw new Error(
      `Unexpected registry latest ${label} below the supported floor ${group.minimum}`
    );
  if (!satisfiesPeerRange(latest, supported)) {
    await report({ ...result, status: 'outside-supported-range' });
    await warn(
      `${label} was not tested: above the supported peer range (${supported}) of @mimlet/${group.adapter}.`
    );
    return;
  }
  try {
    await check(latest);
  } catch (error) {
    await report({ ...result, status: 'supported-check-failed' });
    throw error;
  }
  await report({ ...result, status: 'passed' });
}
