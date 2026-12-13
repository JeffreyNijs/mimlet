import type * as z from 'zod/v4/core';
import { createSchemaBuilder } from '@mimlet/core';
import type {
  AnyFactory,
  AsyncSchemaBuilder,
  DefaultedSessionFor,
  DefaultSessionFor,
  GenerationSession,
  OptionalSessionArgs,
  SchemaBuilderFor,
  SessionArgs,
  StandardSchemaV1,
} from '@mimlet/core';
import type { JsonSchemaOptions } from '@mimlet/json-schema';
import { nativeValidation } from './native.js';

export interface ZodOptions extends JsonSchemaOptions {
  /** Native error customization, input reporting and JIT policy. */
  readonly parseOptions?: z.ParseContext<z.$ZodIssue>;
}

/**
 * The builder `fromZodFactory(schema, factory, options)` returns for a factory of type `F`:
 * the factory's arguments, and synchronous build methods unless `F` returns a promise. Pass
 * the factory's own type as `F`. As with the function, sync or async is decided once `S` is known.
 * Pass `true` as `Defaulted` when the options configure a `defaultSession`.
 */
export type ZodFactoryBuilder<
  S extends z.$ZodType,
  F extends (...args: never[]) => z.input<S> | PromiseLike<z.input<S>>,
  Defaulted extends boolean = false,
> = SchemaBuilderFor<StandardSchemaV1<z.input<S>, z.output<S>>, F, Defaulted>;

/**
 * With a `defaultSession`, builds may omit the leading session, and the factory, patch
 * factories and transforms always receive one, so the factory may declare it as required.
 */
export function fromZodFactory<
  S extends z.$ZodType,
  F extends (session: GenerationSession) => NoInfer<z.input<S>> | PromiseLike<NoInfer<z.input<S>>>,
>(
  source: S,
  factory: F,
  options: ZodOptions & DefaultedSessionFor<F>
): ZodFactoryBuilder<S, F, true>;
/** Native values and opaque constraints do not need a JSON representation when using a factory. */
// eslint-disable-next-line no-redeclare -- TypeScript overload
export function fromZodFactory<
  S extends z.$ZodType,
  F extends (...args: never[]) => NoInfer<z.input<S>> | PromiseLike<NoInfer<z.input<S>>>,
>(source: S, factory: F, options?: ZodOptions & DefaultSessionFor<F>): ZodFactoryBuilder<S, F>;
// eslint-disable-next-line no-redeclare -- TypeScript overload implementation
export function fromZodFactory(
  source: z.$ZodType,
  factory: AnyFactory,
  options: ZodOptions = {}
): unknown {
  return createSchemaBuilder(
    nativeValidation(source, options.parseOptions).standard,
    factory,
    options
  );
}

/** With a `defaultSession`, builds may omit the leading session; see `fromZodFactory()`. */
export function fromZodFactoryAsync<
  S extends z.$ZodType,
  F extends (session: GenerationSession) => NoInfer<z.input<S>> | PromiseLike<NoInfer<z.input<S>>>,
>(
  source: S,
  factory: F,
  options: ZodOptions & DefaultedSessionFor<F>
): AsyncSchemaBuilder<
  z.input<S>,
  z.output<S>,
  OptionalSessionArgs<Parameters<F>>,
  SessionArgs<Parameters<F>>
>;
/** Explicit native async validation with either a synchronous or asynchronous factory. */
// eslint-disable-next-line no-redeclare -- TypeScript overload
export function fromZodFactoryAsync<
  S extends z.$ZodType,
  F extends (...args: never[]) => NoInfer<z.input<S>> | PromiseLike<NoInfer<z.input<S>>>,
>(
  source: S,
  factory: F,
  options?: ZodOptions & DefaultSessionFor<F>
): AsyncSchemaBuilder<z.input<S>, z.output<S>, Parameters<F>>;
// eslint-disable-next-line no-redeclare -- TypeScript overload implementation
export function fromZodFactoryAsync(
  source: z.$ZodType,
  factory: AnyFactory,
  options: ZodOptions = {}
): unknown {
  // Forward the original factory tuple, while deliberately forcing async mode.
  return createSchemaBuilder(
    nativeValidation(source, options.parseOptions).standardAsync,
    async (...args: never[]) => factory(...args),
    options
  );
}
