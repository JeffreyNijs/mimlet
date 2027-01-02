import { createTestSession } from './session.js';
import type { GenerationSession } from './session.js';
import type { BuiltList } from './types.js';
import {
  classInstance,
  classNameOf,
  copyWithFields,
  patchFields,
  type InstanceInput,
} from './class-instance.js';

export interface ScenarioOptions {
  readonly name?: string;
  readonly maxNodes?: number;
  readonly maxListSize?: number;
}
export interface ScenarioDescription {
  readonly name: string;
  readonly nodes: ReadonlyArray<{
    readonly name: string;
    readonly dependencies: ReadonlyArray<string>;
    /** What builds the node: `'definition'`, `'override'` or `'trait:<name>'`. */
    readonly origin: string;
    /** How many `patch()` calls change the node's value after its factory. */
    readonly patches: number;
  }>;
  readonly traits: ReadonlyArray<string>;
}
export class ScenarioError extends Error {
  constructor(
    readonly code: 'SCENARIO_DEFINITION' | 'SCENARIO_CONFLICT' | 'SCENARIO_EXECUTION',
    message: string,
    readonly node?: string,
    cause?: unknown
  ) {
    super(message, { cause });
    this.name = 'ScenarioError';
  }
}
type MayBeAsync<T> = unknown extends T
  ? true
  : [Extract<T, PromiseLike<unknown>>] extends [never]
    ? false
    : true;
type Either<A extends boolean, B extends boolean> = true extends A | B ? true : false;
type Names<T> = Extract<keyof T, string>;
// A name is guaranteed only if at least one tuple slot can contain that name alone.
// A variable array (or a union in a slot) does not promise to request every possible key.
type DefinitelySelected<K, N> = K extends readonly [infer Head, ...infer Tail]
  ? [Head] extends [N]
    ? true
    : DefinitelySelected<Tail, N>
  : false;
type Selected<T, K extends readonly Names<T>[]> = {
  [N in K[number] as DefinitelySelected<K, N> extends true ? N : never]: T[N];
} & {
  [N in K[number] as DefinitelySelected<K, N> extends true ? never : N]?: T[N];
};
type Add<T, N extends string, V> = {
  [K in keyof T | N]: K extends N ? V : K extends keyof T ? T[K] : never;
};
/**
 * The dependencies a replacement for node `K` receives: the values of the nodes it declared.
 * A scenario type written without its dependency map gives every node as optional.
 */
type DependenciesOf<T, D, K> = K extends keyof D
  ? Readonly<Pick<T, Extract<D[K], keyof T>>>
  : Readonly<Partial<T>>;
type Replacements<T, D> = {
  [K in keyof T]?: (
    session: GenerationSession,
    dependencies: DependenciesOf<T, D, K>
  ) => T[K] | PromiseLike<T[K]>;
};
type ReplacementResult<P> = {
  [K in keyof P]: P[K] extends (...args: never[]) => infer R ? R : never;
}[keyof P];
/** Values without fields to set: arrays, built-in objects with internal state and functions. */
type Unpatchable =
  | ReadonlyArray<unknown>
  | Date
  | RegExp
  | Error
  | ReadonlyMap<unknown, unknown>
  | ReadonlySet<unknown>
  | ArrayBuffer
  | ArrayBufferView
  | PromiseLike<unknown>
  | ((...args: never[]) => unknown);
/**
 * The fields `patch(name, fields)` can set on a node's value: any of its data fields, read as
 * `InstanceInput` reads a class (no methods, no fields typed `never`). A value that is not a
 * record or a class instance has none.
 */
export type ScenarioPatchFields<V> = V extends Unpatchable
  ? never
  : V extends object
    ? Partial<InstanceInput<V>>
    : never;
/** A function is a patcher: it has `Symbol.hasInstance`, which a record of fields never sets. */
type PatchObject<V> = ScenarioPatchFields<V> & { readonly [Symbol.hasInstance]?: never };

interface ScenarioOperations<T extends object, Async extends boolean, D> {
  /** Append an independent scenario as ordinary nodes. The fragment keeps its session scopes. */
  include<U extends object, B extends boolean, E>(
    fragment: Scenario<U, B, E> & ([Names<T> & Names<NoInfer<U>>] extends [never] ? unknown : never)
  ): Scenario<T & U, Either<Async, B>, D & E>;
  /** Dependencies must already exist, making cycles and forward references impossible. */
  node<
    N extends string,
    const Deps extends ReadonlyArray<Names<T>>,
    F extends (
      dependencies: Readonly<Pick<T, Deps[number]>>,
      session: GenerationSession
    ) => unknown,
  >(
    name: N extends keyof T | 'then' ? never : N,
    dependencies: Deps,
    factory: F
  ): Scenario<
    Add<T, N, Awaited<ReturnType<F>>>,
    Either<Async, MayBeAsync<ReturnType<F>>>,
    Add<D, N, Deps[number]>
  >;
  /**
   * Replace at the node, before any dependent node runs. The factory receives the node's
   * session and its declared dependencies, so a replacement can keep their relations.
   */
  override<
    K extends Names<T>,
    F extends (
      session: GenerationSession,
      dependencies: DependenciesOf<T, D, K>
    ) => NoInfer<T[K]> | PromiseLike<NoInfer<T[K]>>,
  >(
    name: K,
    factory: F
  ): Scenario<T, Either<Async, MayBeAsync<ReturnType<F>>>, D>;
  /**
   * Change the value a node builds and keep its derivation: the patcher runs after the node's
   * factory (or its override or trait) and before any dependent node, which sees the patched
   * value. It receives the value, the node's declared dependencies and the node's session, and
   * returns the node's value, such as `(deal) => ({ ...deal, status: 'lost' })`. Patches run
   * in the order they were added; a later override or trait replaces the node and its patches.
   * When the value was a class instance, returning a plain object (such as a spread copy)
   * fails the build: pass the changed fields instead, as `patch(name, { status: 'lost' })`.
   */
  patch<
    K extends Names<T>,
    F extends (
      value: T[K],
      dependencies: DependenciesOf<T, D, K>,
      session: GenerationSession
    ) => NoInfer<T[K]> | PromiseLike<NoInfer<T[K]>>,
  >(
    name: K,
    patcher: F
  ): Scenario<T, Either<Async, MayBeAsync<ReturnType<F>>>, D>;
  /**
   * Set fields of the value a node built and keep its derivation, as
   * `crm.patch('deal', { status: 'lost' })`. The fields are checked against the node's type, so
   * a misspelled key is a compile error. Each build copies the value with the fields set and
   * never changes the original: the copy keeps the prototype, so a class instance stays an
   * instance of its class, and a field with a setter on the class is assigned through it. The
   * fields are read once, when `patch()` is called.
   */
  patch<K extends Names<T>>(name: K, fields: PatchObject<T[K]>): Scenario<T, Async, D>;
  /** Named presets reject conflicting node replacements unless explicitly authorized. */
  trait<P extends Replacements<T, D>>(
    name: string,
    replacements: P & Record<Exclude<keyof P, keyof T>, never>,
    options?: { readonly replaceConflicts?: boolean }
  ): Scenario<T, Either<Async, MayBeAsync<ReplacementResult<P>>>, D>;
  /** Without a session, uses a fresh `createTestSession()` (seed 1) for this call. */
  buildAsync(session?: GenerationSession): Promise<T>;
  /** Build only these outputs and their transitive prerequisites. The result contains only the
   * requested nodes. Required factories still run in declaration order, with their usual scopes.
   */
  buildOnlyAsync<const K extends readonly Names<T>[]>(
    names: K,
    session?: GenerationSession
  ): Promise<Selected<T, K>>;
  /** Without a session, the items share one fresh `createTestSession()`. */
  buildListAsync<N extends number>(count: N, session?: GenerationSession): Promise<BuiltList<T, N>>;
  describe(): ScenarioDescription;
}
/**
 * `T` maps each node name to its value, `Async` is true once a node, override, patch or trait
 * is async, and `D` maps each node name to the names of its dependencies.
 */
export type Scenario<
  T extends object = Record<never, never>,
  Async extends boolean = false,
  D = Record<never, never>,
> = ScenarioOperations<T, Async, D> &
  (Async extends true
    ? Record<never, never>
    : {
        /** Without a session, uses a fresh `createTestSession()` (seed 1) for this call. */
        build(session?: GenerationSession): T;
        /** Synchronous counterpart to buildOnlyAsync(). */
        buildOnly<const K extends readonly Names<T>[]>(
          names: K,
          session?: GenerationSession
        ): Selected<T, K>;
        /** Without a session, the items share one fresh `createTestSession()`. */
        buildList<N extends number>(count: N, session?: GenerationSession): BuiltList<T, N>;
      });

type Factory = (
  dependencies: Readonly<Record<string, unknown>>,
  session: GenerationSession
) => unknown;
type Replacement = (
  session: GenerationSession,
  dependencies: Readonly<Record<string, unknown>>
) => unknown;
type Patcher = (
  value: unknown,
  dependencies: Readonly<Record<string, unknown>>,
  session: GenerationSession
) => unknown;
interface NodeDefinition {
  readonly name: string;
  readonly scopeName: string;
  readonly dependencies: ReadonlyArray<string>;
  readonly factory: Factory;
  readonly origin: string;
  /** Applied in order to the factory's value; a replacement of the node clears them. */
  readonly patches: ReadonlyArray<Patcher>;
}
interface Definition {
  readonly name: string;
  readonly maxNodes: number;
  readonly maxListSize: number;
  readonly nodes: ReadonlyArray<NodeDefinition>;
  readonly traits: ReadonlyArray<string>;
}
const scenarioDefinitions = new WeakMap<object, Definition>();
const NAME_LIMIT = 64;
const CAUSE_LIMIT = 200;
/** On one line, at most `limit` characters. */
function bounded(text: string, limit: number): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > limit ? `${line.slice(0, limit - 3)}...` : line;
}
/** A node or trait name for a message: quoted, on one line and bounded. */
function quoted(name: unknown): string {
  return typeof name === 'string' ? JSON.stringify(bounded(name, NAME_LIMIT)) : `(${typeof name})`;
}
/**
 * The cause's message for the scenario's own message: on one line and at most 200 characters,
 * as `BuilderValidationError` bounds its detail. Only a thrown string or an error's own
 * `message` data property is read, so no getter runs; other values add nothing.
 */
function summary(cause: unknown): string {
  try {
    const message: unknown =
      typeof cause === 'object' && cause !== null
        ? Object.getOwnPropertyDescriptor(cause, 'message')?.value
        : cause;
    return typeof message === 'string' ? bounded(message, CAUSE_LIMIT) : '';
  } catch {
    return '';
  }
}
/** Where a node failed: its factory, override or trait, or one of its patches. */
function stepOf(node: NodeDefinition, patch?: number): string {
  if (patch !== undefined) {
    return ` in patch ${patch + 1}`;
  }
  if (node.origin === 'override') {
    return ' in its override';
  }
  return node.origin.startsWith('trait:') ? ` in trait ${quoted(node.origin.slice(6))}` : '';
}
/**
 * A failed node: the message names the node, where it failed and the cause's message, for
 * example `Scenario node "deal" failed in patch 1: A patch of deal returned a plain object ...`.
 */
function failed(node: NodeDefinition, cause: unknown, patch?: number): ScenarioError {
  const reason = summary(cause);
  return new ScenarioError(
    'SCENARIO_EXECUTION',
    `Scenario node ${quoted(node.name)} failed${stepOf(node, patch)}${reason ? `: ${reason}` : ''}`,
    node.name,
    cause
  );
}
/** A definition error; the message ends with the node's name when there is one. */
function fail(message: string, node?: string): never {
  throw new ScenarioError(
    'SCENARIO_DEFINITION',
    node === undefined ? message : `${message}: ${quoted(node)}`,
    node
  );
}
function validName(name: string): void {
  if (typeof name !== 'string' || !name || name.length > 1024 || name === 'then') {
    fail('Scenario names must be nonempty strings of at most 1024 characters other than "then"');
  }
}
function callable(factory: unknown): asserts factory is (...args: unknown[]) => unknown {
  if (typeof factory !== 'function') {
    fail('Scenario factories must be functions');
  }
}
function checkedCount(count: number, maximum: number): void {
  if (!Number.isSafeInteger(count) || count < 0 || count > maximum) {
    throw new RangeError(`Scenario count must be an integer between 0 and ${maximum}`);
  }
}
function install(target: object, name: string, value: unknown): void {
  Object.defineProperty(target, name, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
/**
 * A patcher that returns a plain object for a class instance would silently drop the class
 * (TypeScript accepts a spread copy of a class without methods), so the build fails instead.
 */
function patched(node: string, before: unknown, after: unknown): unknown {
  if (
    classInstance(before) &&
    typeof after === 'object' &&
    after !== null &&
    !Array.isArray(after) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(after) as object | null)
  ) {
    const name = classNameOf(before);
    throw new TypeError(
      `A patch of ${node} returned a plain object in place of a ${name} instance; pass the changed fields, as in patch('${node}', { ... }), to keep the class, or return a ${name}`
    );
  }
  return after;
}
function synchronous(value: unknown): unknown {
  if (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  ) {
    void Promise.resolve(value).catch(() => {});
    throw new TypeError('Asynchronous scenario nodes require buildAsync()');
  }
  return value;
}
function makeScenario(definition: Definition) {
  const indexOf = (name: string) => {
    const index = definition.nodes.findIndex((node) => node.name === name);
    if (index < 0) {
      fail('Scenario dependency or replacement names an unknown node', name);
    }
    return index;
  };
  const selection = (names: readonly string[]) => {
    if (!Array.isArray(names)) {
      fail('Requested scenario outputs must be an array of node names');
    }
    const selected = new Set<string>();
    for (const name of names) {
      if (typeof name !== 'string') {
        fail('Requested scenario outputs must be strings');
      }
      if (selected.has(name)) {
        fail('Duplicate requested scenario output', name);
      }
      selected.add(name);
    }
    // Dependencies always precede their consumers. One reverse scan expands the
    // required set and produces the subgraph without recursion or reordering.
    const required = new Set(selected);
    const nodes: NodeDefinition[] = [];
    for (let at = definition.nodes.length - 1; at >= 0 && required.size > 0; at -= 1) {
      const node = definition.nodes[at];
      if (!node || !required.delete(node.name)) {
        continue;
      }
      nodes.push(node);
      for (const dependency of node.dependencies) {
        required.add(dependency);
      }
    }
    if (required.size > 0) {
      fail('Requested scenario output names an unknown node', required.values().next().value);
    }
    return { selected, nodes: nodes.reverse() };
  };
  const project = (selected: ReadonlySet<string>, values: Record<string, unknown>) => {
    const result: Record<string, unknown> = {};
    for (const name of selected) {
      install(result, name, values[name]);
    }
    return result;
  };
  /** The node's frozen dependency container and its scoped session, shared by its patches. */
  const inputs = (
    node: NodeDefinition,
    values: Record<string, unknown>,
    session: GenerationSession
  ) => {
    const dependencies: Record<string, unknown> = {};
    for (const name of node.dependencies) {
      install(dependencies, name, values[name]);
    }
    return [
      Object.freeze(dependencies),
      session.scope('scenario', node.scopeName, 'node', node.name),
    ] as const;
  };
  const execute = (nodes: readonly NodeDefinition[], session: GenerationSession) => {
    const values: Record<string, unknown> = {};
    for (const node of nodes) {
      let patch: number | undefined;
      try {
        const [dependencies, scoped] = inputs(node, values, session);
        let value = synchronous(Reflect.apply(node.factory, undefined, [dependencies, scoped]));
        for (const [index, patcher] of node.patches.entries()) {
          patch = index;
          const result = synchronous(
            Reflect.apply(patcher, undefined, [value, dependencies, scoped])
          );
          value = patched(node.name, value, result);
        }
        install(values, node.name, value);
      } catch (cause) {
        throw failed(node, cause, patch);
      }
    }
    return values;
  };
  const executeAsync = async (nodes: readonly NodeDefinition[], session: GenerationSession) => {
    const values: Record<string, unknown> = {};
    for (const node of nodes) {
      let patch: number | undefined;
      try {
        const [dependencies, scoped] = inputs(node, values, session);
        let value: unknown = await Reflect.apply(node.factory, undefined, [dependencies, scoped]);
        for (const [index, patcher] of node.patches.entries()) {
          patch = index;
          const result: unknown = await Reflect.apply(patcher, undefined, [
            value,
            dependencies,
            scoped,
          ]);
          value = patched(node.name, value, result);
        }
        install(values, node.name, value);
      } catch (cause) {
        throw failed(node, cause, patch);
      }
    }
    return values;
  };
  const build = (session: GenerationSession = createTestSession()) =>
    execute(definition.nodes, session);
  const buildAsync = (session: GenerationSession = createTestSession()) =>
    executeAsync(definition.nodes, session);
  const scenario = Object.freeze({
    include(fragment: object) {
      const source = scenarioDefinitions.get(fragment);
      if (!source) {
        fail('Expected a scenario created by this Mimlet core instance');
      }
      if (definition.nodes.length + source.nodes.length > definition.maxNodes) {
        fail('Including the scenario would exceed the node budget');
      }
      const occupied = new Set(definition.nodes.map((node) => node.name));
      for (const node of source.nodes) {
        if (occupied.has(node.name)) {
          fail('Duplicate scenario node', node.name);
        }
      }
      const traits = new Set(definition.traits);
      for (const trait of source.traits) {
        if (traits.has(trait)) {
          throw new ScenarioError(
            'SCENARIO_CONFLICT',
            `Duplicate scenario trait: ${quoted(trait)}`
          );
        }
      }
      return makeScenario({
        ...definition,
        nodes: [...definition.nodes, ...source.nodes],
        traits: [...definition.traits, ...source.traits],
      });
    },
    node(name: string, dependencies: ReadonlyArray<string>, factory: Factory) {
      validName(name);
      callable(factory);
      if (definition.nodes.some((node) => node.name === name)) {
        fail('Duplicate scenario node', name);
      }
      if (definition.nodes.length >= definition.maxNodes) {
        fail('Scenario exceeds the node budget', name);
      }
      if (!Array.isArray(dependencies) || new Set(dependencies).size !== dependencies.length) {
        fail('Dependencies must be a unique array of existing node names', name);
      }
      for (const dependency of dependencies) {
        indexOf(dependency);
      }
      return makeScenario({
        ...definition,
        nodes: [
          ...definition.nodes,
          {
            name,
            scopeName: definition.name,
            dependencies: [...dependencies],
            factory,
            origin: 'definition',
            patches: [],
          },
        ],
      });
    },
    override(name: string, factory: Replacement) {
      callable(factory);
      const index = indexOf(name);
      return makeScenario({
        ...definition,
        nodes: definition.nodes.map((node, at) =>
          at === index
            ? {
                ...node,
                origin: 'override',
                factory: (dependencies, session) =>
                  Reflect.apply(factory, undefined, [session, dependencies]),
                patches: [],
              }
            : node
        ),
      });
    },
    patch(name: string, patch: unknown) {
      let patcher: Patcher;
      if (typeof patch === 'function') {
        patcher = patch as Patcher;
      } else {
        let fields: ReturnType<typeof patchFields>;
        try {
          fields = patchFields(patch);
        } catch (cause) {
          throw new ScenarioError(
            'SCENARIO_DEFINITION',
            `${cause instanceof Error ? cause.message : 'Invalid scenario patch'}: ${quoted(name)}`,
            name,
            cause
          );
        }
        patcher = (value) => copyWithFields(value, fields);
      }
      const index = indexOf(name);
      return makeScenario({
        ...definition,
        nodes: definition.nodes.map((node, at) =>
          at === index ? { ...node, patches: [...node.patches, patcher] } : node
        ),
      });
    },
    trait(
      name: string,
      replacements: Record<string, Replacement>,
      options: { readonly replaceConflicts?: boolean } = {}
    ) {
      validName(name);
      if (definition.traits.includes(name)) {
        throw new ScenarioError('SCENARIO_CONFLICT', 'A named trait cannot be applied twice');
      }
      if (
        !replacements ||
        (Object.getPrototypeOf(replacements) !== Object.prototype &&
          Object.getPrototypeOf(replacements) !== null)
      ) {
        fail('Trait replacements must be a plain record');
      }
      const factories = new Map<string, Replacement>();
      for (const key of Reflect.ownKeys(replacements)) {
        if (typeof key !== 'string') {
          fail('Trait keys must be string node names');
        }
        const descriptor = Object.getOwnPropertyDescriptor(replacements, key);
        if (!descriptor || !('value' in descriptor)) {
          fail('Trait replacements must be data properties');
        }
        callable(descriptor.value);
        indexOf(key);
        factories.set(key, descriptor.value);
      }
      const nodes = definition.nodes.map((node) => {
        const factory = factories.get(node.name);
        if (!factory) {
          return node;
        }
        if (
          (node.origin !== 'definition' || node.patches.length > 0) &&
          !options.replaceConflicts
        ) {
          throw new ScenarioError(
            'SCENARIO_CONFLICT',
            `${
              node.origin === 'definition'
                ? 'Trait conflicts with an existing node patch'
                : 'Trait conflicts with an existing node override'
            }: ${quoted(node.name)}`,
            node.name
          );
        }
        return {
          ...node,
          origin: `trait:${name}`,
          factory: (dependencies: Readonly<Record<string, unknown>>, session: GenerationSession) =>
            Reflect.apply(factory, undefined, [session, dependencies]),
          patches: [],
        };
      });
      return makeScenario({ ...definition, nodes, traits: [...definition.traits, name] });
    },
    build,
    buildAsync,
    buildOnly(names: readonly string[], session: GenerationSession = createTestSession()) {
      const { selected, nodes } = selection(names);
      return project(selected, execute(nodes, session));
    },
    async buildOnlyAsync(
      names: readonly string[],
      session: GenerationSession = createTestSession()
    ) {
      const { selected, nodes } = selection(names);
      return project(selected, await executeAsync(nodes, session));
    },
    // List items share one default session, so they continue its streams instead of restarting.
    buildList(count: number, session?: GenerationSession) {
      checkedCount(count, definition.maxListSize);
      const shared = session === undefined ? createTestSession() : session;
      return Array.from({ length: count }, () => build(shared));
    },
    async buildListAsync(count: number, session?: GenerationSession) {
      checkedCount(count, definition.maxListSize);
      const shared = session === undefined ? createTestSession() : session;
      const values = [];
      for (let index = 0; index < count; index += 1) {
        values.push(await buildAsync(shared));
      }
      return values;
    },
    describe(): ScenarioDescription {
      return Object.freeze({
        name: definition.name,
        traits: Object.freeze([...definition.traits]),
        nodes: Object.freeze(
          definition.nodes.map(({ name, dependencies, origin, patches }) =>
            Object.freeze({
              name,
              dependencies: Object.freeze([...dependencies]),
              origin,
              patches: patches.length,
            })
          )
        ),
      });
    },
  });
  scenarioDefinitions.set(scenario, definition);
  return scenario;
}
export function createScenario(options: ScenarioOptions = {}): Scenario {
  const name = options.name ?? 'default';
  validName(name);
  const maxNodes = options.maxNodes ?? 1000;
  const maxListSize = options.maxListSize ?? 1000;
  checkedCount(maxNodes, 100_000);
  checkedCount(maxListSize, 100_000);
  return makeScenario({
    name,
    maxNodes,
    maxListSize,
    nodes: [],
    traits: [],
  }) as unknown as Scenario;
}
