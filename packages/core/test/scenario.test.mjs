import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import {
  createScenario,
  createSession,
  restoreSession,
  createBuilder,
  createInstanceBuilder,
  ScenarioError,
} from '../dist/index.js';
const identity = { fingerprint: 'orders/v1', provider: 'fixture@1' };
const session = () => createSession({ ...identity, seed: 42 });
const recipe = () =>
  createScenario({ name: 'checkout' })
    .node('customer', [], (_deps, s) => ({ id: s.sequence('customer', 1), name: 'Ada' }))
    .node('lines', ['customer'], ({ customer }, s) =>
      Array.from({ length: 3 }, () => ({
        customer,
        price: s.scope('price').integer(1, 100),
        quantity: 2,
      }))
    )
    .node('total', ['lines'], ({ lines }) =>
      lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
    );

describe('correlated immutable scenarios', () => {
  it('constructs related entities and recomputes downstream values after overrides', () => {
    const original = recipe();
    const named = original.override('customer', () => ({ id: 99, name: 'Grace' }));
    const changed = named.override('lines', () => [
      { customer: { id: 99, name: 'Grace' }, price: 3, quantity: 4 },
    ]);
    const value = named.build(session());
    assert.equal(value.customer.name, 'Grace');
    assert(value.lines.every((line) => line.customer === value.customer));
    assert.equal(
      value.total,
      value.lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
    );
    assert.equal(changed.build(session()).total, 12);
    assert.equal(original.build(session()).customer.name, 'Ada');
    assert.equal(Object.isFrozen(original), true);
  });
  it('replays entire scenarios and does not perturb existing named streams when adding independent nodes', () => {
    const original = recipe();
    const extended = original.node('noise', [], (_deps, s) =>
      Array.from({ length: 100 }, () => s.random())
    );
    const s = session();
    const before = s.snapshot();
    const first = original.buildList(10, s);
    assert.deepEqual(
      first,
      original.buildList(10, restoreSession(JSON.parse(JSON.stringify(before)), identity))
    );
    assert.deepEqual(
      extended
        .buildList(10, session())
        .map(({ customer, lines, total }) => ({ customer, lines, total })),
      first
    );
    assert.notEqual(first[0], first[1]);
    assert.notEqual(first[0].customer, first[1].customer);
    assert.equal(first[1].customer.id, 2);
  });
  it('isolates dependency containers and only exposes declared nodes to callbacks', () => {
    const s = createScenario()
      .node('secret', [], () => 1)
      .node('allowed', [], () => 2)
      .node('consumer', ['allowed'], function (deps) {
        assert.equal(this, undefined);
        assert.deepEqual(Object.keys(deps), ['allowed']);
        assert(Object.isFrozen(deps));
        assert.throws(() => {
          deps.allowed = 3;
        }, TypeError);
        return deps.allowed;
      });
    assert.equal(s.build(session()).consumer, 2);
    const source = { value: 4 };
    const bound = createScenario().node(
      'value',
      [],
      function () {
        return this.value;
      }.bind(source)
    );
    assert.equal(bound.build(session()).value, 4);
  });
  it('applies named presets atomically and makes conflicts explicit', () => {
    const base = recipe();
    const vip = base.trait('vip', { customer: () => ({ id: 42, name: 'VIP' }) });
    assert.equal(vip.build(session()).customer.id, 42);
    assert.equal(base.build(session()).customer.name, 'Ada');
    assert.throws(
      () => vip.trait('other', { customer: () => ({ id: 1, name: 'x' }) }),
      (e) => e.code === 'SCENARIO_CONFLICT' && e.node === 'customer'
    );
    assert.throws(
      () => vip.trait('vip', {}),
      (e) => e.code === 'SCENARIO_CONFLICT'
    );
    const replaced = vip.trait(
      'explicit',
      { customer: () => ({ id: 2, name: 'new' }) },
      { replaceConflicts: true }
    );
    assert.equal(replaced.build(session()).customer.name, 'new');
    assert.equal(
      replaced.override('customer', () => ({ id: 3, name: 'last' })).build(session()).customer.id,
      3
    );
    assert.throws(
      () => base.override('total', () => 1).trait('conflict', { total: () => 2 }),
      (e) => e.code === 'SCENARIO_CONFLICT'
    );
    assert.equal(base.trait('none', {}).build(session()).customer.name, 'Ada');
    assert.equal(
      base
        .trait('null-record', Object.assign(Object.create(null), { total: () => 7 }))
        .build(session()).total,
      7
    );
  });
  it('never evaluates trait accessors while validating presets', () => {
    const base = recipe();
    for (const invalid of [
      null,
      [],
      new Date(),
      { unknown: () => 1 },
      { total: 1 },
      { [Symbol('x')]: () => 1 },
      {
        get total() {
          return assert.fail('getter invoked');
        },
      },
      new Proxy({}, { ownKeys: () => ['total'], getOwnPropertyDescriptor: () => undefined }),
    ]) {
      assert.throws(() => base.trait('invalid', invalid), ScenarioError);
    }
  });
  it('rejects missing dependencies, cycles, duplicate declarations, invalid names, and callbacks before execution', () => {
    const base = createScenario().node('a', [], () => assert.fail('must not execute'));
    const cases = [
      () => base.node('a', [], () => 1),
      () => base.node('b', ['missing'], () => 1),
      () => base.node('b', ['b'], () => 1),
      () => base.node('b', ['a', 'a'], () => 1),
      () => base.node('b', null, () => 1),
      () => base.node('b', [], null),
      () => base.override('missing', () => 1),
      () => base.override('a', null),
      () => createScenario({ maxNodes: 0 }).node('a', [], () => 1),
      ...[null, '', 'then', 'x'.repeat(1025)].map((name) => () => base.node(name, [], () => 1)),
    ];
    for (const fn of cases) assert.throws(fn, ScenarioError);
    for (const options of [
      { maxNodes: -1 },
      { maxNodes: 100001 },
      { maxListSize: Infinity },
      { maxNodes: 0.5 },
    ])
      assert.throws(() => createScenario(options), RangeError);
  });
  it('handles prototype-like node names as ordinary own values', () => {
    const recipe = createScenario()
      .node('__proto__', [], () => ({ polluted: true }))
      .node('constructor', ['__proto__'], (deps) => deps.__proto__)
      .node('toString', [], () => null);
    const value = recipe.build(session());
    assert(Object.hasOwn(value, '__proto__'));
    assert.equal(Object.getPrototypeOf(value), Object.prototype);
    assert.equal(value.constructor, value.__proto__);
    assert.equal({}.polluted, undefined);
    assert.equal(value.toString, null);
  });
  it('executes async dependencies and list items sequentially', async () => {
    const calls = [];
    let active = 0;
    const value = createScenario()
      .node('a', [], async (_deps, s) => {
        assert.equal(active, 0);
        active++;
        const index = s.sequence('id');
        calls.push(`start:${index}`);
        await setImmediate();
        active--;
        calls.push(`finish:${index}`);
        return index;
      })
      .node('b', ['a'], ({ a }) => {
        calls.push(`dependent:${a}`);
        return a * 2;
      });
    assert.deepEqual(await value.buildListAsync(2, session()), [
      { a: 0, b: 0 },
      { a: 1, b: 2 },
    ]);
    assert.deepEqual(calls, [
      'start:0',
      'finish:0',
      'dependent:0',
      'start:1',
      'finish:1',
      'dependent:1',
    ]);
    assert.equal((await value.override('a', async () => 3).buildAsync(session())).b, 6);
    assert.equal((await value.trait('async', { a: async () => 4 }).buildAsync(session())).b, 8);
  });
  it('preserves the failing node and native cause and names both in the message', async () => {
    const cause = new Error('original');
    const broken = createScenario().node('failure', [], () => {
      throw cause;
    });
    const check = (e) =>
      e instanceof ScenarioError &&
      e.code === 'SCENARIO_EXECUTION' &&
      e.node === 'failure' &&
      e.cause === cause &&
      e.message === 'Scenario node "failure" failed: original';
    assert.throws(() => broken.build(session()), check);
    await assert.rejects(broken.buildAsync(session()), check);
    const asynchronous = createScenario().node('failure', [], () => Promise.reject(cause));
    assert.throws(
      () => asynchronous.build(session()),
      (e) =>
        e.cause.message.includes('buildAsync') &&
        e.message ===
          'Scenario node "failure" failed: Asynchronous scenario nodes require buildAsync()'
    );
    await assert.rejects(asynchronous.buildAsync(session()), check);
    await setImmediate();
  });
  it('names the step that failed: the factory, an override, a trait or a patch', async () => {
    const boom = (message) => () => {
      throw new TypeError(message);
    };
    const failing = (scenario, message) => {
      assert.throws(
        () => scenario.build(session()),
        (e) =>
          e instanceof ScenarioError && e.code === 'SCENARIO_EXECUTION' && e.message === message
      );
      return assert.rejects(
        scenario.buildAsync(session()),
        (e) => e instanceof ScenarioError && e.message === message
      );
    };
    await failing(
      recipe().override('lines', boom('no lines')),
      'Scenario node "lines" failed in its override: no lines'
    );
    await failing(
      recipe().trait('empty', { lines: boom('no lines') }),
      'Scenario node "lines" failed in trait "empty": no lines'
    );
    await failing(
      recipe()
        .patch('customer', (customer) => customer)
        .patch('customer', boom('second patch')),
      'Scenario node "customer" failed in patch 2: second patch'
    );
    // A patch after an override is still a patch.
    await failing(
      recipe()
        .override('total', () => 0)
        .patch('total', boom('patched')),
      'Scenario node "total" failed in patch 1: patched'
    );
  });
  it('names the dependency that failed, not the nodes that depend on it', async () => {
    const scenario = createScenario()
      .node('lead', [], () => {
        throw new RangeError('no lead');
      })
      .node('deal', ['lead'], ({ lead }) => ({ lead }));
    const check = (e) =>
      e.node === 'lead' &&
      e.message === 'Scenario node "lead" failed: no lead' &&
      e.cause instanceof RangeError;
    assert.throws(() => scenario.build(session()), check);
    await assert.rejects(scenario.buildAsync(session()), check);
    // A node whose factory fails on a dependency's value is the failed node.
    const broken = createScenario()
      .node('lead', [], () => null)
      .node('deal', ['lead'], ({ lead }) => ({ name: lead.name }));
    assert.throws(
      () => broken.build(session()),
      (e) =>
        e.node === 'deal' &&
        /^Scenario node "deal" failed: Cannot read properties of null/.test(e.message)
    );
    // A scenario built inside a node reports its own node inside the outer one.
    const inner = createScenario().node('score', [], () => {
      throw new Error('no score');
    });
    const outer = createScenario().node('report', [], (_deps, s) => inner.build(s));
    assert.throws(
      () => outer.build(session()),
      (e) =>
        e.node === 'report' &&
        e.message === 'Scenario node "report" failed: Scenario node "score" failed: no score'
    );
  });
  it('bounds the message: one line, a clipped node name and at most 200 characters of the cause', () => {
    const long = 'x'.repeat(500);
    const cases = [
      [
        new Error(`first line\n   second\tline`),
        'Scenario node "n" failed: first line second line',
      ],
      [new Error(long), `Scenario node "n" failed: ${'x'.repeat(197)}...`],
      // A thrown string is its own message; other values and empty messages add nothing.
      ['thrown text', 'Scenario node "n" failed: thrown text'],
      [{ message: 7 }, 'Scenario node "n" failed'],
      [42, 'Scenario node "n" failed'],
      [undefined, 'Scenario node "n" failed'],
      [new Error(''), 'Scenario node "n" failed'],
      // A getter is not called for the message.
      [
        Object.defineProperty({}, 'message', {
          get() {
            throw new Error('getter ran');
          },
        }),
        'Scenario node "n" failed',
      ],
      // An exotic cause cannot replace the node failure itself.
      [
        new Proxy(
          {},
          {
            getOwnPropertyDescriptor() {
              throw new Error('trap');
            },
          }
        ),
        'Scenario node "n" failed',
      ],
    ];
    for (const [cause, message] of cases) {
      const scenario = createScenario().node('n', [], () => {
        throw cause;
      });
      assert.throws(
        () => scenario.build(session()),
        (e) => e.message === message && e.cause === cause
      );
    }
    const name = `node ${'y'.repeat(100)}`;
    assert.throws(
      () =>
        createScenario()
          .node(name, [], () => {
            throw new Error('boom');
          })
          .build(session()),
      (e) =>
        e.node === name && e.message === `Scenario node "node ${'y'.repeat(56)}..." failed: boom`
    );
  });
  it('names the node in definition and conflict errors', () => {
    assert.throws(
      () => recipe().node('order', ['custmer'], () => 1),
      (e) =>
        e.code === 'SCENARIO_DEFINITION' &&
        e.node === 'custmer' &&
        e.message === 'Scenario dependency or replacement names an unknown node: "custmer"'
    );
    assert.throws(
      () => recipe().node('customer', [], () => 1),
      (e) => e.message === 'Duplicate scenario node: "customer"'
    );
    assert.throws(
      () => recipe().patch('customer', []),
      (e) =>
        e.code === 'SCENARIO_DEFINITION' &&
        e.message === 'A scenario patch is a function or a plain record of fields: "customer"'
    );
    assert.throws(
      () =>
        recipe()
          .override('customer', () => ({ id: 1, name: 'x' }))
          .trait('t', { customer: () => ({}) }),
      (e) =>
        e.code === 'SCENARIO_CONFLICT' &&
        e.message === 'Trait conflicts with an existing node override: "customer"'
    );
  });
  it('validates allocation budgets before touching sessions or callbacks', async () => {
    const base = createScenario({ maxListSize: 2 }).node('a', [], () =>
      assert.fail('must not run')
    );
    assert.deepEqual(base.buildList(0, null), []);
    assert.deepEqual(await base.buildListAsync(0, null), []);
    for (const n of [-1, 3, 0.5, NaN, Infinity]) {
      assert.throws(() => base.buildList(n, null), RangeError);
      await assert.rejects(base.buildListAsync(n, null), RangeError);
    }
    assert.deepEqual(createScenario().build(session()), {});
    assert.deepEqual(await createScenario().buildAsync(session()), {});
  });
  it('copies definition arrays, retains origins, and exposes no fixtures in descriptions', () => {
    const dependencies = ['a'];
    const base = createScenario()
      .node('a', [], () => 'private-value')
      .node('b', dependencies, ({ a }) => a);
    dependencies.length = 0;
    const preset = base.trait('test', { a: () => 'secret' });
    const description = preset.describe();
    assert.deepEqual(
      description.nodes.map((n) => n.origin),
      ['trait:test', 'definition']
    );
    assert.deepEqual(description.traits, ['test']);
    assert.deepEqual(description.nodes[1].dependencies, ['a']);
    assert.equal(JSON.stringify(description).includes('secret'), false);
    assert.throws(() => description.nodes[1].dependencies.push('other'), TypeError);
    assert.equal(preset.build(session()).b, 'secret');
    assert.equal(base.build(session()).b, 'private-value');
  });
  it('patches a node after its own factory and before its dependents', () => {
    const leads = createBuilder((s) => ({ uuid: `lead-${s.sequence('lead', 1)}` }));
    const deals = createBuilder((s, leadUuid = 'none') => ({
      uuid: `deal-${s.sequence('deal', 1)}`,
      leadUuid,
      status: 'open',
      amount: s.integer(1, 1000),
    }));
    const crm = createScenario({ name: 'crm' })
      .node('lead', [], (_deps, s) => leads.build(s))
      .node('deal', ['lead'], ({ lead }, s) => deals.build(s, lead.uuid))
      .node('summary', ['deal'], ({ deal }) => ({ deal: deal.uuid, status: deal.status }));
    const seen = [];
    const lost = crm.patch('deal', function (deal, dependencies, s) {
      assert.equal(this, undefined);
      assert(Object.isFrozen(dependencies));
      seen.push(Object.keys(dependencies), typeof s.integer);
      return { ...deal, status: 'lost' };
    });
    const original = crm.build(session());
    const patched = lost.build(session());
    // The derivation (the lead's key and the generated values) is kept; only the patch differs.
    assert.deepEqual(patched.deal, { ...original.deal, status: 'lost' });
    assert.equal(patched.deal.leadUuid, patched.lead.uuid);
    // Dependents see the patched value.
    assert.deepEqual(patched.summary, { deal: patched.deal.uuid, status: 'lost' });
    assert.deepEqual(seen, [['lead'], 'function']);
    // The original scenario is unchanged and patches compose in order.
    assert.equal(crm.build(session()).deal.status, 'open');
    assert.equal(Object.isFrozen(lost), true);
    const won = lost.patch('deal', (deal) => ({ ...deal, status: `${deal.status}>won` }));
    assert.equal(won.build(session()).summary.status, 'lost>won');
    assert.deepEqual(
      won.describe().nodes.map(({ name, origin, patches }) => [name, origin, patches]),
      [
        ['lead', 'definition', 0],
        ['deal', 'definition', 2],
        ['summary', 'definition', 0],
      ]
    );
    // A patch draws from the node's own stream after the factory, like more factory code.
    const drawn = createScenario({ name: 'crm' })
      .node('lead', [], (_deps, s) => [s.random(), s.random()])
      .build(session()).lead;
    const continued = createScenario({ name: 'crm' })
      .node('lead', [], (_deps, s) => [s.random()])
      .patch('lead', (lead, _deps, s) => [...lead, s.random()])
      .build(session()).lead;
    assert.deepEqual(continued, drawn);
  });
  it('replaces patches with a later override or trait and keeps them under earlier ones', () => {
    const base = recipe();
    const patched = base.patch('customer', (customer) => ({ ...customer, name: 'Grace' }));
    assert.equal(patched.build(session()).customer.name, 'Grace');
    // An override replaces the whole node, including its earlier patches.
    const overridden = patched.override('customer', () => ({ id: 7, name: 'Lin' }));
    assert.deepEqual(overridden.build(session()).customer, { id: 7, name: 'Lin' });
    assert.equal(overridden.describe().nodes[0].patches, 0);
    // A patch after an override or a trait changes the replacement's value.
    assert.deepEqual(
      overridden.patch('customer', (customer) => ({ ...customer, id: 8 })).build(session())
        .customer,
      { id: 8, name: 'Lin' }
    );
    const vip = base
      .trait('vip', { customer: () => ({ id: 42, name: 'VIP' }) })
      .patch('customer', (customer) => ({ ...customer, name: 'VIP Ada' }));
    assert.deepEqual(vip.build(session()).customer, { id: 42, name: 'VIP Ada' });
    // A trait would drop the patch, so it conflicts unless the replacement is explicit.
    assert.throws(
      () => patched.trait('vip', { customer: () => ({ id: 42, name: 'VIP' }) }),
      (e) => e.code === 'SCENARIO_CONFLICT' && e.node === 'customer' && e.message.includes('patch')
    );
    const replaced = patched.trait(
      'vip',
      { customer: () => ({ id: 42, name: 'VIP' }) },
      { replaceConflicts: true }
    );
    assert.equal(replaced.build(session()).customer.name, 'VIP');
    // A trait on another node does not conflict with the patch.
    assert.equal(patched.trait('free', { total: () => 0 }).build(session()).customer.name, 'Grace');
  });
  it('patches async nodes, awaits async patches and keeps sync builds strict', async () => {
    let calls = 0;
    const delayed = createScenario()
      .node('a', [], async () => 1)
      .patch('a', (a) => {
        calls++;
        return a + 1;
      })
      .node('b', ['a'], ({ a }) => a * 10);
    assert.deepEqual(await delayed.buildAsync(session()), { a: 2, b: 20 });
    assert.equal(calls, 1);
    // A synchronous build reports the async factory and never runs its patches.
    assert.throws(
      () => delayed.build(session()),
      (e) =>
        e.code === 'SCENARIO_EXECUTION' && e.node === 'a' && e.cause.message.includes('buildAsync')
    );
    assert.equal(calls, 1);
    const asyncPatch = createScenario()
      .node('a', [], () => 1)
      .patch('a', async (a) => a + 5)
      .node('b', ['a'], ({ a }) => a * 2);
    assert.deepEqual(await asyncPatch.buildAsync(session()), { a: 6, b: 12 });
    assert.deepEqual(await asyncPatch.buildListAsync(2, session()), [
      { a: 6, b: 12 },
      { a: 6, b: 12 },
    ]);
    assert.throws(
      () => asyncPatch.build(session()),
      (e) => e.code === 'SCENARIO_EXECUTION' && e.cause.message.includes('buildAsync')
    );
    await setImmediate();
  });
  it('reports patch failures at the node and rejects invalid patches before execution', async () => {
    const cause = new Error('patch failed');
    const failing = recipe().patch('lines', () => {
      throw cause;
    });
    const check = (e) =>
      e instanceof ScenarioError &&
      e.code === 'SCENARIO_EXECUTION' &&
      e.node === 'lines' &&
      e.cause === cause;
    assert.throws(() => failing.build(session()), check);
    await assert.rejects(failing.buildAsync(session()), check);
    for (const invalid of [
      () => recipe().patch('missing', (value) => value),
      () => recipe().patch('total', null),
      () => recipe().patch('total', 1),
    ]) {
      assert.throws(invalid, (e) => e instanceof ScenarioError && e.code === 'SCENARIO_DEFINITION');
    }
  });
  it('patches fields of a class instance and keeps its class', async () => {
    class Deal {
      uuid;
      leadUuid;
      status;
      #notes = [];
      get label() {
        return `${this.uuid}:${this.status}`;
      }
      set code(value) {
        this.uuid = `deal-${value}`;
      }
      isOpen() {
        return this.status === 'open';
      }
      notes() {
        return this.#notes;
      }
    }
    const deals = createInstanceBuilder(Deal, (s, leadUuid = 'none') => ({
      uuid: `deal-${s.sequence('deal', 1)}`,
      leadUuid,
      status: 'open',
    }));
    const crm = createScenario({ name: 'crm' })
      .node('lead', [], (_deps, s) => ({ uuid: `lead-${s.sequence('lead', 1)}` }))
      .node('deal', ['lead'], ({ lead }, s) => deals.build(s, lead.uuid))
      .node('summary', ['deal'], ({ deal }) => ({ label: deal.label, open: deal.isOpen() }));
    const seen = [];
    const sent = crm
      .patch('deal', (deal) => {
        seen.push(deal);
        return deal;
      })
      .patch('deal', { status: 'sent' });
    const fixture = sent.build(session());
    assert.ok(fixture.deal instanceof Deal);
    assert.equal(fixture.deal.status, 'sent');
    assert.equal(fixture.deal.leadUuid, fixture.lead.uuid);
    assert.deepEqual(fixture.summary, { label: `${fixture.deal.uuid}:sent`, open: false });
    // The factory's instance is copied, never changed.
    assert.notEqual(seen[0], fixture.deal);
    assert.equal(seen[0].status, 'open');
    assert.deepEqual({ ...fixture.deal }, { ...seen[0], status: 'sent' });
    // No constructor runs for the copy, so #private fields do not exist on it.
    assert.deepEqual(seen[0].notes(), []);
    assert.throws(() => fixture.deal.notes(), TypeError);
    // A setter on the class is called; a getter without one fails the node.
    assert.equal(crm.patch('deal', { code: 7 }).build(session()).deal.uuid, 'deal-7');
    assert.throws(
      () => crm.patch('deal', { label: 'x' }).build(session()),
      (e) =>
        e.code === 'SCENARIO_EXECUTION' &&
        e.node === 'deal' &&
        e.cause.message.includes('label is computed by Deal')
    );
    // Async scenarios apply it after awaiting the node, and a trait still conflicts with it.
    const later = createScenario()
      .node('deal', [], async (_deps, s) => deals.build(s))
      .patch('deal', { status: 'won' });
    const resolved = (await later.buildAsync(session())).deal;
    assert.ok(resolved instanceof Deal);
    assert.equal(resolved.status, 'won');
    assert.equal(later.describe().nodes[0].patches, 1);
    assert.throws(
      () => sent.trait('closed', { deal: (s) => deals.with({ status: 'closed' }).build(s) }),
      (e) => e.code === 'SCENARIO_CONFLICT' && e.node === 'deal'
    );
  });
  it('patches fields of records and keeps their properties and integrity', () => {
    const marker = Symbol('marker');
    const base = createScenario()
      .node('frozen', [], () => Object.freeze({ id: 1, name: 'Ada' }))
      .node('sealed', [], () => Object.seal({ id: 2, name: 'Lin' }))
      .node('closed', [], () => Object.preventExtensions({ id: 3, name: 'Grace' }))
      .node('hidden', [], () => {
        const value = { id: 4, [marker]: 'kept' };
        Object.defineProperty(value, 'secret', { value: 's', enumerable: false, writable: true });
        let stored = 'start';
        Object.defineProperty(value, 'tracked', {
          enumerable: true,
          get: () => stored,
          set: (next) => {
            stored = `set:${next}`;
          },
        });
        return value;
      })
      .node('bare', [], () => Object.assign(Object.create(null), { id: 5 }));
    const fields = { name: 'Changed' };
    const patched = base
      .patch('frozen', fields)
      .patch('sealed', { name: 'Sealed' })
      .patch('closed', { extra: true })
      .patch('hidden', { secret: 't', tracked: 'now', id: 40 })
      .patch('bare', { id: 50 });
    // The fields are read once, when patch() is called.
    fields.name = 'Later';
    const value = patched.build(session());
    assert.deepEqual(value.frozen, { id: 1, name: 'Changed' });
    assert.equal(Object.isFrozen(value.frozen), true);
    assert.equal(Object.isSealed(value.sealed), true);
    assert.equal(Object.isFrozen(value.sealed), false);
    assert.equal(value.sealed.name, 'Sealed');
    assert.equal(Object.isExtensible(value.closed), false);
    assert.equal(value.closed.extra, true);
    assert.equal(value.hidden.id, 40);
    assert.equal(value.hidden[marker], 'kept');
    assert.equal(value.hidden.secret, 't');
    assert.equal(Object.getOwnPropertyDescriptor(value.hidden, 'secret').enumerable, false);
    assert.equal(value.hidden.tracked, 'set:now');
    assert.equal(Object.getPrototypeOf(value.bare), null);
    assert.equal(value.bare.id, 50);
    assert.deepEqual(base.build(session()).frozen, { id: 1, name: 'Ada' });
  });
  it('fails a patcher that returns a plain object for a class instance', async () => {
    class Deal {
      uuid = 'deal-1';
      status = 'open';
    }
    const scenario = createScenario().node('deal', [], () => new Deal());
    const spread = scenario.patch('deal', (deal) => ({ ...deal, status: 'sent' }));
    const check = (e) =>
      e.code === 'SCENARIO_EXECUTION' &&
      e.node === 'deal' &&
      e.cause instanceof TypeError &&
      e.cause.message.includes('plain object in place of a Deal instance') &&
      // The explanation is in the message itself, not only in the cause.
      e.message ===
        `Scenario node "deal" failed in patch 1: A patch of deal returned a plain object in place of a Deal instance; pass the changed fields, as in patch('deal', { ... }), to keep the class, or return a Deal`;
    assert.throws(() => spread.build(session()), check);
    await assert.rejects(
      scenario.patch('deal', async (deal) => ({ ...deal })).buildAsync(session()),
      check
    );
    // Changing the instance or returning another instance keeps the class.
    const assigned = scenario.patch('deal', (deal) => Object.assign(deal, { status: 'won' }));
    assert.equal(assigned.build(session()).deal.status, 'won');
    const replaced = scenario.patch('deal', () => Object.assign(new Deal(), { status: 'lost' }));
    assert.ok(replaced.build(session()).deal instanceof Deal);
    // Only class instances are checked: other values are kept as the patcher returns them.
    const values = createScenario()
      .node('record', [], () => ({ a: 1 }))
      .node('list', [], () => [1])
      .node('date', [], () => new Date(0))
      .patch('record', (record) => ({ ...record, a: 2 }))
      .patch('list', () => ({ length: 0 }))
      .patch('date', () => ({ time: 0 }))
      .build(session());
    assert.deepEqual(values, { record: { a: 2 }, list: { length: 0 }, date: { time: 0 } });
  });
  it('rejects invalid patch records before execution and unpatchable values when building', () => {
    for (const invalid of [
      () => recipe().patch('customer', [{ name: 'x' }]),
      () => recipe().patch('customer', new Map()),
      () =>
        recipe().patch(
          'customer',
          Object.defineProperty({}, 'name', { get: () => 'x', enumerable: true })
        ),
    ]) {
      assert.throws(
        invalid,
        (e) =>
          e instanceof ScenarioError && e.code === 'SCENARIO_DEFINITION' && e.node === 'customer'
      );
    }
    // Non-enumerable keys of the patch are not fields.
    const quiet = recipe().patch(
      'customer',
      Object.defineProperty({ name: 'Grace' }, 'id', { value: 0, enumerable: false })
    );
    assert.deepEqual(quiet.build(session()).customer, { id: 1, name: 'Grace' });
    for (const [name, value] of [
      ['number', () => 1],
      ['list', () => [1]],
      ['date', () => new Date(0)],
      ['view', () => new Uint8Array(1)],
    ]) {
      assert.throws(
        () => createScenario().node(name, [], value).patch(name, { a: 1 }).build(session()),
        (e) =>
          e.code === 'SCENARIO_EXECUTION' &&
          e.node === name &&
          e.cause.message.includes('needs a record or a class instance')
      );
    }
  });
  it('composes existing builders without a separate fixture execution implementation', () => {
    const users = createBuilder((s) => ({ id: s.sequence('id') }));
    const scenario = createScenario()
      .node('user', [], (_deps, s) => users.build(s))
      .node('order', ['user'], ({ user }) => ({ customerId: user.id }));
    assert.deepEqual(scenario.build(session()), { user: { id: 0 }, order: { customerId: 0 } });
  });
});

describe('selected scenario outputs', () => {
  it('builds the transitive union in declaration order without touching other branches', () => {
    const calls = [];
    const recipe = createScenario({ name: 'workspace' })
      .node('customer', [], () => (calls.push('customer'), { id: 'old' }))
      .node('search', [], () => {
        throw new Error('search fixture should not run');
      })
      .node(
        'order',
        ['customer'],
        ({ customer }) => (calls.push('order'), { customerId: customer.id, amount: 10 })
      )
      .node('invoice', ['order'], ({ order }) => (calls.push('invoice'), order.amount))
      .node('email', ['order'], ({ order }) => (calls.push('email'), order.customerId));
    const changed = recipe.patch('customer', { id: 'new' });
    assert.deepEqual(changed.buildOnly(['email', 'invoice']), { email: 'new', invoice: 10 });
    assert.deepEqual(calls, ['customer', 'order', 'invoice', 'email']);
    assert.deepEqual(recipe.buildOnly(['email']), { email: 'old' });
    assert.throws(() => changed.build(), { node: 'search', code: 'SCENARIO_EXECUTION' });
  });

  it('preserves selected values and their scoped stream positions from a saved session', () => {
    const s = session();
    const saved = JSON.parse(JSON.stringify(s.snapshot()));
    const original = recipe().node('other', [], (_deps, scoped) => scoped.random());
    const full = original.build(restoreSession(saved, identity));
    assert.deepEqual(original.buildOnly(['lines', 'total'], s), {
      lines: full.lines,
      total: full.total,
    });
    assert.deepEqual(original.buildOnly(['lines', 'total'], restoreSession(saved, identity)), {
      lines: full.lines,
      total: full.total,
    });
    assert.equal(
      s.snapshot().streams.some(([key]) => key.includes('other')),
      false
    );
  });

  it('validates selections before running factories and allows the empty selection', async () => {
    let ran = false;
    const input = createScenario().node('known', [], () => (ran = true));
    assert.deepEqual(input.buildOnly([]), {});
    assert.deepEqual(await input.buildOnlyAsync([]), {});
    assert.throws(() => input.buildOnly('known'), { code: 'SCENARIO_DEFINITION' });
    assert.throws(() => input.buildOnly([undefined]), { code: 'SCENARIO_DEFINITION' });
    assert.throws(() => input.buildOnly(['known', 'missing']), {
      code: 'SCENARIO_DEFINITION',
      node: 'missing',
    });
    assert.throws(() => input.buildOnly(['known', 'known']), { code: 'SCENARIO_DEFINITION' });
    await assert.rejects(input.buildOnlyAsync(['missing']), { code: 'SCENARIO_DEFINITION' });
    assert.equal(ran, false);
  });

  it('runs async dependencies and keeps async selection independent of later argument edits', async () => {
    const input = createScenario()
      .node('remote', [], async () => {
        await setImmediate();
        return 2;
      })
      .node('side', [], async () => {
        throw new Error('not selected');
      })
      .node('total', ['remote'], ({ remote }) => remote + 5);
    const names = ['total'];
    const result = input.buildOnlyAsync(names);
    names[0] = 'side';
    assert.deepEqual(await result, { total: 7 });
    await assert.rejects(input.buildOnlyAsync(['side']), {
      node: 'side',
      code: 'SCENARIO_EXECUTION',
    });
  });
});

describe('composed scenario fragments', () => {
  const accounts = () =>
    createScenario({ name: 'accounts' })
      .node('customer', [], (_, run) => ({ id: run.integer(1, 1000000), name: 'Ada' }))
      .node('account', ['customer'], ({ customer }) => ({ customerId: customer.id, active: true }));

  it('shares independently declared nodes as patchable dependencies in two hosts', () => {
    const shared = accounts()
      .trait('inactive-account', {
        account: (_, { customer }) => ({ customerId: customer.id, active: false }),
      })
      .patch('customer', { name: 'Grace' });
    const ledger = createScenario({ name: 'ledger' })
      .node('journal', [], () => 'general')
      .include(shared)
      .node('invoice', ['account', 'journal'], ({ account, journal }) => ({
        customerId: account.customerId,
        journal,
      }));
    const support = createScenario({ name: 'support' })
      .node('queue', [], () => 'incoming')
      .include(shared)
      .node('ticket', ['customer', 'queue'], ({ customer, queue }) => ({
        customerId: customer.id,
        queue,
      }));
    const expected = shared.build(session());
    assert.deepEqual(ledger.build(session()).customer, expected.customer);
    assert.deepEqual(support.build(session()).customer, expected.customer);
    assert.deepEqual(ledger.describe().traits, ['inactive-account']);
    assert.equal(ledger.build(session()).account.active, false);
    assert.deepEqual(ledger.patch('customer', { id: 42 }).buildOnly(['invoice'], session()), {
      invoice: { customerId: 42, journal: 'general' },
    });
    assert.deepEqual(support.buildOnly(['ticket'], session()), {
      ticket: { customerId: expected.customer.id, queue: 'incoming' },
    });
    assert.deepEqual(shared.build(session()), expected);
    assert.throws(() => ledger.trait('inactive-account', {}), { code: 'SCENARIO_CONFLICT' });
  });

  it('rejects duplicate nodes, duplicate traits, budgets, and unrecognized fragments before execution', () => {
    let ran = false;
    const root = createScenario().node('x', [], () => (ran = true));
    assert.throws(() => root.include(root), { code: 'SCENARIO_DEFINITION', node: 'x' });
    assert.throws(() => root.include({ build: root.build }), { code: 'SCENARIO_DEFINITION' });
    assert.throws(() => createScenario({ maxNodes: 1 }).include(accounts()), {
      code: 'SCENARIO_DEFINITION',
    });
    assert.throws(() => root.trait('same', {}).include(accounts().trait('same', {})), {
      code: 'SCENARIO_CONFLICT',
    });
    assert.equal(ran, false);
  });

  it('keeps scopes in nested and async fragments and invokes them in dependency order', async () => {
    const visited = [];
    const upstream = accounts().node('remote', ['customer'], async ({ customer }) => {
      await setImmediate();
      visited.push('remote');
      return customer.id;
    });
    const middle = createScenario({ name: 'middle' }).include(upstream);
    const outer = createScenario({ name: 'outer' })
      .node('shell', [], () => visited.push('shell'))
      .include(middle)
      .node('output', ['remote', 'shell'], ({ remote }) => (visited.push('output'), remote));
    const saved = session().snapshot();
    const shared = await upstream.buildAsync(restoreSession(saved, identity));
    visited.length = 0;
    const result = await outer.buildOnlyAsync(['output'], restoreSession(saved, identity));
    assert.deepEqual(result, { output: shared.customer.id });
    assert.deepEqual(visited, ['shell', 'remote', 'output']);
  });
});
