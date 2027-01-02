# Mimlet's ArkType adapter

Introduced in the coordinated toolkit `0.1.0-alpha.1` train.

Native builders for **ArkType 2**. The peer range accepts ArkType `>=2.2.5 <3`; each
release from 2.2.5 through 2.2.7 is tested against the packed adapter (alpha.3 and
earlier pin 2.2.5). `mimlet doctor` reports a newer, untested ArkType 2 release as
`PEER_VERSION_UNTESTED`. `fromArkType(schema, options)` generates
encoded input through ArkType's Standard JSON Schema projection and validates
through the original Type. Input/output inference, morphs, brands, defaults,
scoped recursion and native error paths are retained.

See the [executable Zod and ArkType guide](https://jeffreynijs.github.io/mimlet/guide/zod-and-arktype.html) for tested
recipes and the [compatibility matrix](https://jeffreynijs.github.io/mimlet/guide/compatibility.html) for version bounds.

## Install

Releases, including betas, are published on npm's `latest` tag. Pin exact versions
when you need to reproduce fixtures; see [Getting started](https://jeffreynijs.github.io/mimlet/guide/getting-started.html).

```sh
npm install --save-dev @mimlet/arktype arktype@2.2.7
```

Basic fixtures do not need a separate core install. For examples below that import
types, named setters or session helpers from `@mimlet/core`, add it as a direct dev
dependency: `npm install --save-dev @mimlet/core` or `pnpm add --save-dev @mimlet/core`.
When pinning the adapter, pin the core to the same toolkit version.

## Builders and factories

`.build()` creates input; `.buildValidated()` returns native transformed output.
Use complete `.replace()` values to switch object-union variants. The ordinary
Mimlet configuration, clone policy, list budgets and fluent operations apply.

`fromArkTypeFactory(schema, factory, options)` bypasses JSON conversion and retains
the factory's argument tuple. Known async factories expose async build methods.
Native Date/bigint values and opaque predicates can therefore use explicit factories
while keeping ArkType validation. This does not add asynchronous morph semantics
or a reverse encoder to ArkType.

`arkTypeFields(schema)` lists an object type's top-level input props from the native
`schema.in.props`, so a morph lists the keys of the input it receives. Pass it to
`fluent()` from `@mimlet/core` for a `withX()` setter per field:
`fluent(fromArkType(Form), arkTypeFields(Form))`. In a generic helper, type the
parameter as `S extends Type<object>`. Unions and non-object types throw a
`TypeError`; symbol keys get no setter. See
[named setters](https://jeffreynijs.github.io/mimlet/guide/fluent-builders.html#a-setter-for-every-schema-field).

## Native operations and generation

`arkTypeAdapter(schema, options)` exposes the original `source` and `standard`
handle. `checkInput(value)` delegates to native `allows()` without applying morphs
or output predicates. `decode(input)` delegates to `assert()`. Validated builder
failures retain native issues inside `BuilderValidationError`; thrown callback
errors propagate without retries. Native undeclared-key and cloning policies stay
under the schema's control.

`generation()` prepares and caches the input JSON Schema generator on demand, and
`create(session?)` generates input. Profiles, offline references, budgets and
versioned custom providers use the shared JSON Schema contract. Automatic builders
prepare generation immediately. Unsupported conversion or exhausted sampling
raises an error; a factory supplies data for constraints that cannot be synthesized.
Automatic generation rejects lossy input projections even when an ArkType scope
configures a custom JSON Schema fallback; use `fromArkTypeFactory()` in that case.

The published `0.1.0-beta.9` artifact predates this strict projection fallback:
ArkType 2.2.9 and newer may silently discard unsupported native input constraints
during conversion. For that artifact, stay on the tested 2.2.5–2.2.7 range for
automatic generation or use explicit factories for affected schemas.

Use `generation().session(seed)` for generator-owned replay identity and keep
application schema/morph versions in the identity when output depends on opaque
functions. A session-less `fromArkType()` build starts from that seed-1 session, so
two builders over Types with the same input JSON Schema return the same values. Give
them a `name`, as in `fromArkType(Lead, { name: 'Lead' })`, or pass one
`createTestSession()` from `@mimlet/core` to every build in a test. Patch factories and
transforms always receive a session, and `fromArkTypeFactory` takes a typed
`defaultSession` option. The core remains free of vendor dependencies. Native declarations need
DOM and Node types; the schema-free core does not inherit those requirements.
