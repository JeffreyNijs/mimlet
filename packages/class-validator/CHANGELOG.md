# @mimlet/class-validator

## 0.1.0-beta.10

### Patch Changes

- 2463152: Explain standalone DTO reflection metadata setup and direct core imports for named builders; distinguish it from framework-provided metadata setup.
- Updated dependencies [2463152]
- Updated dependencies [2463152]
- Updated dependencies [2463152]
  - @mimlet/core@0.1.0-beta.10

## 0.1.0-beta.9

### Patch Changes

- Updated dependencies [14e2c9c]
  - @mimlet/core@0.1.0-beta.9

## 0.1.0-beta.8

### Patch Changes

- Updated dependencies [f9f37ba]
- Updated dependencies [f9f37ba]
  - @mimlet/core@0.1.0-beta.8

## 0.1.0-beta.7

### Patch Changes

- d1d3fd6: A factory that returns only a field typed `never` (or only unknown keys) now gets the named
  error message when every field of the payload is optional, as in most query DTOs.
  `fromClassValidator(ViewLeadIndexQuery, () => ({ sort: 'x' }))` for a DTO with `sort?: never`
  used to fail with a message that named no key:
  `Type '{ sort: string; }' is not assignable to type 'NoInfer<{ search?: ...; pagination?: ... }> | PromiseLike<...>'`.
  It now fails with
  `Type 'string' is not assignable to type '"sort is typed never in the class and cannot be set"'`,
  and `() => ({ nmae: 'x' })` with `"nmae is not a field of the class"`. This applies to
  `fromClassValidator()`, `fromClassValidatorAsync()`, the builders of
  `withClassValidatorDefaults()` and `createInstanceBuilder()`. A DTO or class with a required
  field still reports the missing field.

  The factory's type parameter now accepts such a factory so that the check can name the key;
  `ClassValidatorBuilder<T, F>` and `AsyncClassValidatorBuilder<T, F>` accept the same factory
  types. `DtoFactory<T>`, for annotating a factory, is unchanged. `@mimlet/core` exports the
  constraint as `KnownFieldsConstraint<Shape>` for adapters that use `KnownFieldsFactory`.

- Updated dependencies [d1d3fd6]
- Updated dependencies [d1d3fd6]
- Updated dependencies [d1d3fd6]
  - @mimlet/core@0.1.0-beta.7

## 0.1.0-beta.6

### Minor Changes

- feada79: Add `withClassValidatorDefaults(options)`, which binds options once and returns
  `fromClassValidator`, `fromClassValidatorAsync` and `classValidatorSchema` with them applied:
  `const query = withClassValidatorDefaults({ ...validationPipeOptions, wire: qs })`, then
  `query.fromClassValidator(ViewOrdersQuery, () => ({}))`. A call's own options override the
  defaults key by key. The builders have the same types as the unbound functions return, and
  `transform: false` in the defaults types `buildValidated()` as the payload. `async`, `name` and
  `defaultSession` stay per call and throw as defaults.

  The builder option `name` now reaches the builder (`describe().name`). Before, it was passed to
  class-validator as a validator option, which also made `transform: false` return
  `classToPlain()` output instead of the payload.

- feada79: `classValidatorFields(Dto)` (experimental) and its type now agree on fields typed `never`. The
  runtime cannot see TypeScript types, so a decorated field such as `sort?: never` with
  `@Equals(undefined)` is in the list; its type, `ClassValidatorFieldNames<Dto>`, now includes such
  fields too (`fluent()` still gives them no typed setter). The new `exclude` option leaves fields
  out of both, and its names are checked against the class:
  `classValidatorFields(ViewOrdersQuery, { exclude: ['sort'] })`. A field that holds a function on
  `new Dto()` is no longer listed, as in `DtoInput`. When no field is found at all, as for an
  undecorated DTO compiled with `useDefineForClassFields` off, the function throws instead of
  returning an empty list that `fluent()` would reject anyway.

### Patch Changes

- feada79: `fromClassValidator(Dto, factory)` and `fromClassValidatorAsync(Dto, factory)` now report a key
  that is not a payload field as a compile error in a factory without a return type annotation:
  `fromClassValidator(CreateRoleCommand, () => ({ name: 'Admin', nmae: 'x' }))` fails with
  `Type 'string' is not assignable to type '"nmae is not a field of the class"'`. Before, the
  key compiled, `build()` sent it, and only the pipe's `forbidNonWhitelisted` rejected it. The
  check covers fields typed `never` (`"search is typed never in the class and cannot be set"`),
  methods, nested DTOs and arrays of them, async factories, factories with arguments or a session,
  and the builders of `withClassValidatorDefaults()`. Literal fields still need no `as const`. A
  nested type without known keys (`object`, `Record<string, unknown>`) accepts any key.

  The check comes from `@mimlet/core`, which now exports it as `KnownFieldsFactory` (the check
  `createInstanceBuilder()` uses) and `KnownNestedFieldsFactory` (which also checks nested records
  and arrays). `createInstanceBuilder()` now names a method
  (`"isBlocked is a method of the class, not a field"`) and a field typed `never` in its
  messages. A factory declared to return exactly the record type (or a promise of it) is not
  checked, so generic helpers such as
  `<T extends object>(dto: DtoClass<T>, make: () => DtoInput<T>) => fromClassValidator(dto, make)`
  keep compiling: the check cannot decide keys that depend on a type parameter.

- Updated dependencies [feada79]
- Updated dependencies [feada79]
  - @mimlet/core@0.1.0-beta.6

## 0.1.0-beta.5

### Minor Changes

- f282b74: Add `@mimlet/class-validator`: builders for class-validator DTOs that validate the way
  NestJS's `ValidationPipe` validates a request. `build()` returns the payload a client sends;
  `buildValidated()` returns what the pipe hands to the controller, by default the DTO
  instance. `fromClassValidator(Dto, factory, options)` takes the pipe's options unchanged,
  plus `wire` (`JSON` by default, the `qs` module for query strings, or `false`);
  `fromClassValidatorAsync()` runs async constraints; `classValidatorSchema(Dto, options)` is
  the Standard Schema on its own; `DtoInput<T>` types the payload; and
  `classValidatorFields(Dto)` (experimental) lists the fields for `fluent()`. Unlike the pipe,
  `transform` defaults to `true`. Supports class-validator `>=0.14.1 <0.16` (every release
  from 0.14.1 through 0.15.1 tested, including parity with NestJS 11 and 12's
  `ValidationPipe`) and class-transformer `>=0.5.1 <0.6`.

### Patch Changes

- Updated dependencies [659949f]
- Updated dependencies [659949f]
- Updated dependencies [eca2898]
  - @mimlet/core@0.1.0-beta.5
