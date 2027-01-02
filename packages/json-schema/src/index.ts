import { Ajv, MissingRefError, type ErrorObject } from 'ajv';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import formatsModule from 'ajv-formats';
import { generateSync, type JsonSchema as ProviderSchema } from 'json-schema-faker';
import { createSchemaBuilder, createSession, schemaFields, SessionBudgetError } from '@mimlet/core';
import type {
  GenerationSession,
  SchemaBuilder,
  SchemaBuilderConfig,
  SchemaFields,
  SchemaInput,
  SchemaOutput,
  SessionKey,
  StandardJSONSchemaV1,
  StandardSchemaV1,
  ValidationIssue,
} from '@mimlet/core';
import { defaultProviderIdentity } from './provider-identity.js';
import { exactJson, generatorStore } from './shared.js';
export { clearGeneratorCache, configureGeneratorCache } from './shared.js';
export type { GeneratorCacheOptions, GeneratorCacheState } from './shared.js';
import {
  clipUri,
  copyJson,
  draft7ValidationSchema,
  dialect,
  fingerprint,
  inReference,
  limits,
  legacyReferenceProjection,
  locateReference,
  normalizeId,
  prepare,
  producerIdentity,
  providerResources,
  SchemaGenerationError,
  SchemaPreparationError,
  unpointer,
  type JsonSchema,
  type LegacySource,
  type SchemaDialect,
  type SchemaLimits,
} from './schema.js';
export { SchemaGenerationError, SchemaPreparationError } from './schema.js';
export type {
  JsonSchema,
  SchemaDialect,
  SchemaLimits,
  SchemaPreparationErrorOptions,
} from './schema.js';
export interface SampleRandom {
  next(): number;
  int(minimum: number, maximum: number): number;
  bool(probability?: number): boolean;
  pick<T>(values: readonly T[]): T;
}
export type GenerationProfile =
  'minimal' | 'defaults' | 'examples' | 'random' | 'boundary' | 'realistic';
export interface JsonGenerationProvider {
  /** Versioned semantic identity. Change this when generation behavior changes. */
  readonly id: string;
  readonly generate: (request: {
    readonly schema: JsonSchema;
    readonly references: Readonly<Record<string, JsonSchema>>;
    readonly profile: GenerationProfile;
    readonly dialect: SchemaDialect;
    readonly session: GenerationSession;
    readonly attempt: number;
  }) => unknown;
}
export interface JsonSchemaOptions extends SchemaLimits, SchemaBuilderConfig {
  /** Pure synchronous candidate generation. The original validator remains authoritative. */
  readonly provider?: JsonGenerationProvider;
  /** Custom assertions require a versioned extensionIdentity; they are never silently ignored. */
  readonly keywords?: Readonly<Record<string, (constraint: unknown, value: unknown) => boolean>>;
  readonly annotations?: ReadonlyArray<string>;
  readonly extensionIdentity?: string;
  readonly dialect?: SchemaDialect;
  readonly profile?: GenerationProfile;
  /** Exact URI -> in-memory schema. No network or filesystem resolver is installed. */
  readonly references?: Readonly<Record<string, JsonSchema>>;
  /** Trusted synchronous callbacks. Validation and generation must agree on each format. */
  readonly formats?: Readonly<
    Record<
      string,
      {
        readonly validate: (value: string) => boolean;
        readonly generate: (random: SampleRandom) => string;
      }
    >
  >;
  /** Required when custom callbacks participate in replay identity. */
  readonly formatsIdentity?: string;
}
export interface JsonSchemaIssue extends ValidationIssue {
  readonly keyword: string;
  readonly schemaPath: string;
  readonly instancePath: string;
}
export { NegativeCaseError } from './cases.js';
export type { NegativeTarget } from './cases.js';
import { boundaryHints, checkedNegative, synchronous } from './cases.js';
import { realisticHints, realisticIdentity, realisticValue } from './realistic.js';
import { certainlyValidSchema } from './meta.js';

const YEAR_SECONDS = 365 * 24 * 60 * 60;
/**
 * UTC date-times within a year of the session reference instant. The provider's own
 * min/max path formats the calendar day in the machine's local time zone with a fixed
 * time of day, so the same seed differed across time zones and every value was equal.
 */
function referenceDateTime(reference: Date): (random: SampleRandom) => string {
  const origin = Math.floor(reference.getTime() / 1000) * 1000;
  return (random) =>
    new Date(origin + random.int(-YEAR_SECONDS, YEAR_SECONDS) * 1000)
      .toISOString()
      .replace('.000Z', 'Z');
}
import type { NegativeTarget } from './cases.js';
function issues(errors: ErrorObject[] | null | undefined): JsonSchemaIssue[] {
  return (errors ?? []).map((error) => ({
    message: error.message ?? 'JSON Schema validation failed',
    path: [
      ...unpointer(error.instancePath),
      ...(error.keyword === 'required'
        ? [String(error.params.missingProperty)]
        : error.keyword === 'additionalProperties'
          ? [String(error.params.additionalProperty)]
          : []),
    ],
    keyword: error.keyword,
    instancePath: error.instancePath,
    schemaPath: error.schemaPath,
  }));
}
type Validator = InstanceType<typeof Ajv>;
type CompiledValidator = ReturnType<Validator['compile']>;
/** A validator and the supplied references it resolves, for one dialect and set of extensions. */
interface ValidatorContext {
  readonly validator: Validator;
  readonly knownFormats: ReadonlySet<string>;
  readonly extensions: ReadonlySet<string>;
  readonly normalizedReferences: ReadonlyMap<string, JsonSchema>;
  readonly externalResources: ReadonlyMap<string, JsonSchema>;
  readonly projectionChanged: boolean;
  readonly legacySources: WeakMap<object, LegacySource> | undefined;
  readonly legacyResourceKeys: ReadonlySet<string>;
  readonly legacyAmbiguousResources: ReadonlySet<string>;
  /** Supplied references that could not be prepared, reported only when the schema uses one. */
  readonly unprepared: ReadonlyMap<string, () => SchemaPreparationError>;
  /** Shared by every preparation with the same context key; compiled schemas are removed. */
  readonly shared: boolean;
  /** Schemas compiled so far; a shared context is replaced after `schemasPerValidator`. */
  compiled: number;
}
/** Amortizes the meta-schema compilation (several milliseconds) while bounding retained schemas. */
const schemasPerValidator = 32;
/** Everything a generator derives from its schema, references and generation options. */
interface Prepared {
  readonly sampling: JsonSchema;
  readonly normalizedReferences: ReadonlyMap<string, JsonSchema>;
  readonly resources: ReadonlyMap<string, JsonSchema>;
  readonly anonymousRoot: string | undefined;
  readonly compiled: CompiledValidator;
  readonly realistic:
    | (ReturnType<typeof realisticHints> & { resources: ReadonlyMap<string, JsonSchema> })
    | undefined;
  readonly identity: Readonly<{ fingerprint: string; provider: string; configuration: string }>;
}

function createValidatorContext(
  selected: SchemaDialect,
  maximum: Required<SchemaLimits>,
  keywords: Readonly<Record<string, (constraint: unknown, value: unknown) => boolean>>,
  annotations: ReadonlyArray<string>,
  customFormats: NonNullable<JsonSchemaOptions['formats']>,
  references: Readonly<Record<string, JsonSchema>>,
  shared: boolean
): ValidatorContext {
  const validator = new (selected === 'draft-07'
    ? Ajv
    : selected === 'draft-2019-09'
      ? Ajv2019
      : Ajv2020)({
    allErrors: true,
    strict: true,
    strictSchema: false,
    strictTypes: false,
    strictRequired: false,
    strictTuples: false,
    allowUnionTypes: true,
    allowMatchingProperties: true,
    ownProperties: true,
    coerceTypes: false,
    useDefaults: false,
    removeAdditional: false,
    validateFormats: true,
    logger: false,
    // Ajv's optimization pass only tidies the generated code: the validator accepts and
    // reports exactly the same. It took about a third of compiling a schema, and a
    // generator runs its validator only a few times per build.
    code: { optimize: false },
  }) as Validator;
  // ajv-formats is CommonJS; NodeNext represents its default through the module type.
  const addFormats = formatsModule as unknown as (instance: Ajv) => void;
  addFormats(validator);
  const extensions = new Set<string>();
  for (const name of [...Object.keys(keywords), ...annotations]) {
    if (
      !/^[A-Za-z_$][A-Za-z0-9_$-]{0,127}$/.test(name) ||
      ['__proto__', 'prototype', 'constructor'].includes(name) ||
      validator.getKeyword(name) ||
      extensions.has(name)
    ) {
      throw new TypeError(
        'Extensions must be unique safe names and cannot override built-in keywords'
      );
    }
    extensions.add(name);
    if (Object.hasOwn(keywords, name)) {
      const check = keywords[name];
      if (typeof check !== 'function') {
        throw new TypeError('Custom keywords require a synchronous validator');
      }
      validator.addKeyword({
        keyword: name,
        errors: false,
        validate(constraint: unknown, value: unknown) {
          const result = synchronous(check(constraint, value));
          if (typeof result !== 'boolean') {
            throw new TypeError('Custom keywords must return a boolean');
          }
          return result;
        },
      });
    } else {
      validator.addKeyword({ keyword: name, valid: true });
    }
  }
  if (Object.keys(keywords).length === 0 && Object.keys(customFormats).length === 0) {
    // Ajv checks every schema it adds against the meta-schema, and compiling the meta-schema is
    // a large part of preparing the first generator in a process. Skip that only for schemas
    // the quick check proves valid; any other schema gets Ajv's own check and error message,
    // at the same point as before. Callbacks could change what the formats accept, so a
    // validator with custom keywords or formats always checks.
    const validateSchema = validator.validateSchema.bind(validator);
    validator.validateSchema = (schema, throwOrLogError) => {
      if (certainlyValidSchema(schema, selected, validator.formats)) {
        validator.errors = null;
        return true;
      }
      return validateSchema(schema, throwOrLogError);
    };
  }
  for (const [name, format] of Object.entries(customFormats)) {
    if (!format || typeof format.validate !== 'function' || typeof format.generate !== 'function') {
      throw new TypeError('Formats require synchronous validate and generate functions');
    }
    const validate = format.validate;
    validator.addFormat(name, {
      type: 'string',
      validate(value: string) {
        const result = synchronous(validate(value));
        if (typeof result !== 'boolean') {
          throw new TypeError('Format validation must return a boolean synchronously');
        }
        return result;
      },
    });
  }
  const resolve = validator.opts.uriResolver.resolve.bind(validator.opts.uriResolver);
  const knownFormats = new Set(Object.keys(validator.formats));
  const normalizedReferences = new Map<string, JsonSchema>();
  const legacySources =
    selected === 'draft-2020-12' ? undefined : new WeakMap<object, LegacySource>();
  const legacyResourceOwners = new Map<string, JsonSchema>();
  const legacyAmbiguousResources = new Set<string>();
  const noteLegacyResource = (uri: string, schema: JsonSchema): void => {
    const previous = legacyResourceOwners.get(uri);
    if (previous !== undefined && previous !== schema) {
      legacyAmbiguousResources.add(uri);
    }
    legacyResourceOwners.set(uri, schema);
  };
  let projectionChanged = false;
  // A reference map often holds a whole component set. A reference that cannot be
  // prepared is left out and reported only if the schema actually reaches it.
  const unprepared = new Map<string, () => SchemaPreparationError>();
  for (const [uri, reference] of Object.entries(references)) {
    if (!uri || uri.includes('#')) {
      throw new SchemaPreparationError(
        'Reference keys must be nonempty document URIs without fragments',
        ''
      );
    }
    try {
      let changed = false;
      const document = prepare(reference, selected, maximum, knownFormats, extensions, {
        resolve,
        retrieval: uri,
        ...(legacySources === undefined ? {} : { legacySources }),
        onProjectionChange: () => {
          changed = true;
        },
      });
      if (legacySources) {
        // Keep competing keys visible even if native registration rejects a later document.
        providerResources(true, new Map([[uri, document]]), undefined, noteLegacyResource);
      }
      const validation = selected === 'draft-07' ? draft7ValidationSchema(reference) : reference;
      // Ajv registers a schema before rejecting it, so check it first to keep a
      // rejected reference unresolvable instead of half-registered.
      if (!validator.validateSchema(validation)) {
        throw new Error(`schema is invalid: ${validator.errorsText(validator.errors)}`);
      }
      validator.addSchema(validation, uri);
      normalizedReferences.set(uri, document);
      if (changed) {
        projectionChanged = true;
      }
    } catch (error) {
      // A new error for every schema that reaches it, also from a shared context.
      const failure = () => inReference(error, uri);
      unprepared.set(normalizeId(uri), failure);
      const id = reference && typeof reference === 'object' ? reference.$id : undefined;
      if (typeof id === 'string') {
        unprepared.set(normalizeId(id), failure);
      }
    }
  }
  for (const uri of unprepared.keys()) {
    if (legacyResourceOwners.has(uri)) {
      legacyAmbiguousResources.add(uri);
    }
  }
  return {
    validator,
    knownFormats,
    extensions,
    normalizedReferences,
    externalResources: providerResources(true, normalizedReferences),
    projectionChanged,
    legacySources,
    legacyResourceKeys: new Set(legacyResourceOwners.keys()),
    legacyAmbiguousResources,
    unprepared,
    shared,
    compiled: 0,
  };
}

/** Ajv's missing-reference error, also when it comes from another copy of Ajv. */
function missingReference(
  cause: unknown
): { readonly missingRef: string; readonly missingSchema: string } | undefined {
  if (cause instanceof MissingRefError) {
    return cause;
  }
  const candidate = cause as { readonly missingRef?: unknown; readonly missingSchema?: unknown };
  return cause instanceof Error &&
    typeof candidate.missingRef === 'string' &&
    typeof candidate.missingSchema === 'string'
    ? (candidate as { readonly missingRef: string; readonly missingSchema: string })
    : undefined;
}

function compile(
  context: ValidatorContext,
  source: JsonSchema,
  references: Readonly<Record<string, JsonSchema>>,
  selected: SchemaDialect
): CompiledValidator {
  const validation = selected === 'draft-07' ? draft7ValidationSchema(source) : source;
  try {
    return context.validator.compile(validation);
  } catch (cause) {
    const missing = missingReference(cause);
    if (!missing) {
      throw new SchemaPreparationError('Schema compilation failed', '', { cause });
    }
    const failure = context.unprepared.get(normalizeId(missing.missingSchema));
    if (failure) {
      throw failure();
    }
    const location = locateReference(
      missing.missingRef,
      [
        [undefined, source],
        ...Object.entries(references).filter(([uri]) => context.normalizedReferences.has(uri)),
      ],
      context.validator.opts.uriResolver.resolve.bind(context.validator.opts.uriResolver)
    );
    throw new SchemaPreparationError(
      `Unresolved reference ${clipUri(missing.missingRef)}`,
      location?.schemaPath ?? '',
      {
        cause,
        missingReference: missing.missingRef,
        ...(location?.reference === undefined ? {} : { reference: location.reference }),
      }
    );
  } finally {
    // The compiled function keeps what it needs. Dropping the schema from a shared validator's
    // own cache bounds that validator's memory by its reference set.
    if (context.shared && typeof validation === 'object' && validation !== null) {
      context.validator.removeSchema(validation);
    }
  }
}

/** Prepare once, generate many. Schemas are data snapshots; callbacks remain trusted code. */
export function jsonSchemaAdapter(schema: JsonSchema, options: JsonSchemaOptions = {}) {
  const maximum = limits(options);
  const source = copyJson(schema, maximum) as JsonSchema;
  const selected = dialect(source, options.dialect);
  const profile = options.profile ?? 'minimal';
  if (!['minimal', 'defaults', 'examples', 'random', 'boundary', 'realistic'].includes(profile)) {
    throw new TypeError('Unknown generation profile');
  }
  const references = copyJson(options.references ?? {}, maximum) as Record<string, JsonSchema>;
  const customFormats = { ...options.formats };
  if (
    Object.keys(customFormats).length > 0 &&
    (typeof options.formatsIdentity !== 'string' || !options.formatsIdentity)
  ) {
    throw new TypeError('Custom formats require an explicit formatsIdentity for reproducibility');
  }
  const provider = options.provider ? Object.freeze({ ...options.provider }) : undefined;
  if (
    provider &&
    (typeof provider.id !== 'string' || !provider.id || typeof provider.generate !== 'function')
  ) {
    throw new TypeError('A generation provider requires a versioned id and generate()');
  }
  const keywords = { ...options.keywords };
  if (options.annotations !== undefined && !Array.isArray(options.annotations)) {
    throw new TypeError('Annotations must be an array');
  }
  if (
    options.extensionIdentity !== undefined &&
    (typeof options.extensionIdentity !== 'string' || !options.extensionIdentity)
  ) {
    throw new TypeError('extensionIdentity must be a nonempty string');
  }
  const annotations = [...(options.annotations ?? [])];
  if (Object.keys(keywords).length && !options.extensionIdentity) {
    throw new TypeError('Custom keywords require extensionIdentity for reproducibility');
  }
  // Callbacks bind into the validator, so only preparations without them are shared. The key is
  // the exact text of the data plus every option that changes the prepared result.
  const store = generatorStore();
  const sourceText = exactJson(source);
  const referencesText = exactJson(references);
  const shareable =
    store.prepared.limit > 0 &&
    Object.keys(keywords).length === 0 &&
    Object.keys(customFormats).length === 0 &&
    sourceText !== undefined &&
    referencesText !== undefined;
  const contextKey = shareable
    ? `${JSON.stringify([selected, maximum, annotations])}\n${referencesText}`
    : undefined;
  const preparedKey =
    contextKey === undefined
      ? undefined
      : `${JSON.stringify([
          profile,
          provider?.id ?? null,
          options.formatsIdentity ?? '',
          options.extensionIdentity ?? '',
        ])}\n${contextKey}\n${sourceText}`;
  const prepareGeneration = (): Prepared => {
    // A schema that declares an `$id` would register it in a shared validator.
    const sharedValidator =
      contextKey !== undefined && sourceText !== undefined && !sourceText.includes('"$id"');
    let context = sharedValidator
      ? (store.validators.get(contextKey) as ValidatorContext | undefined)
      : undefined;
    if (!context) {
      context = createValidatorContext(
        selected,
        maximum,
        keywords,
        annotations,
        customFormats,
        references,
        sharedValidator
      );
      if (sharedValidator) {
        store.validators.set(contextKey, context);
      }
    }
    const shadowable = [...context.externalResources.values()].some(
      (schema) => typeof schema === 'object' && schema.$defs !== undefined
    );
    // JSF adds fetched definitions to a per-draw fragment registry. Give an anonymous root a
    // private generation-only identity when those definitions could shadow its local refs.
    let anonymousRoot: string | undefined;
    if (
      shadowable &&
      typeof source === 'object' &&
      (typeof source.$id !== 'string' || !normalizeId(source.$id))
    ) {
      anonymousRoot = `urn:mimlet:root:${fingerprint({ schema: source, references })}`;
      // Do not shadow a supplied resource/alias or a declared ID in the original root.
      const occupied = context.externalResources;
      const sourceJson = sourceText ?? JSON.stringify(source);
      while (occupied.has(anonymousRoot) || sourceJson.includes(anonymousRoot)) {
        anonymousRoot += ':root';
      }
    }
    let rootProjectionChanged = false;
    let rootHasReferences = false;
    const initialSampling = prepare(
      source,
      selected,
      maximum,
      context.knownFormats,
      context.extensions,
      {
        resolve: context.validator.opts.uriResolver.resolve.bind(
          context.validator.opts.uriResolver
        ),
        preserveRootFragments: !shadowable,
        ...(context.legacySources === undefined ? {} : { legacySources: context.legacySources }),
        onProjectionChange: () => {
          rootProjectionChanged = true;
        },
        onReference: () => {
          rootHasReferences = true;
        },
        ...(anonymousRoot === undefined ? {} : { anonymousRoot }),
      }
    );
    let compiled: CompiledValidator;
    try {
      compiled = compile(context, source, references, selected);
    } finally {
      // Ajv keeps every schema it compiled, even after removeSchema(), and each compiled
      // function keeps its validator alive. Retiring a shared validator after a fixed number
      // of schemas bounds what one cached generator can keep alive.
      if (sharedValidator && ++context.compiled >= schemasPerValidator) {
        store.validators.delete(contextKey);
      }
    }
    let legacy: ReturnType<typeof legacyReferenceProjection> | undefined;
    if (!provider && rootHasReferences && context.legacySources) {
      const ambiguous = new Set(context.legacyAmbiguousResources);
      const rootOwners = new Map<string, JsonSchema>();
      providerResources(initialSampling, new Map(), anonymousRoot, (uri, node) => {
        const previous = rootOwners.get(uri);
        if (context.legacyResourceKeys.has(uri) || (previous !== undefined && previous !== node)) {
          ambiguous.add(uri);
        }
        rootOwners.set(uri, node);
      });
      legacy = legacyReferenceProjection(
        initialSampling,
        context.normalizedReferences,
        context.legacySources,
        ambiguous,
        anonymousRoot
      );
    }
    const sampling = legacy?.root ?? initialSampling;
    const normalizedReferences = legacy?.documents ?? context.normalizedReferences;
    const needsResourceIndex =
      normalizedReferences.size > 0 || sourceText === undefined || sourceText.includes('"$id"');
    const resources = needsResourceIndex
      ? providerResources(sampling, normalizedReferences, anonymousRoot)
      : context.externalResources;
    const hints =
      profile === 'realistic' && !provider
        ? realisticHints(sampling, normalizedReferences, maximum, anonymousRoot)
        : undefined;
    const realistic = hints && {
      ...hints,
      resources: needsResourceIndex
        ? providerResources(hints.schema, hints.references, anonymousRoot)
        : resources,
    };
    const usesDateTime = `${sourceText ?? JSON.stringify(source)}\n${
      referencesText ?? JSON.stringify(references)
    }`.includes('"date-time"');
    const numericIdentity = producerIdentity(
      source,
      references,
      sampling,
      normalizedReferences,
      rootHasReferences,
      provider !== undefined,
      new Set(Object.keys(keywords)),
      selected,
      profile
    );
    const legacyConfiguration = fingerprint({
      profile,
      selected,
      maximum,
      formats: options.formatsIdentity ?? '',
      // Present only for schemas using the built-in date-time generator, so replays recorded
      // with the old time-zone-dependent values fail explicitly and others stay valid.
      ...(!provider && !customFormats['date-time'] && usesDateTime
        ? { dateTime: 'reference-window-utc-v1' }
        : {}),
      // Preserve the established identity for unaffected projections (including absolute
      // refs). If URI/fragment/resource semantics change, reject the old checkpoint rather
      // than quietly generating a new sequence; the custom provider still sees raw input.
      // A root without any schema-position refs cannot use the supplied projections.
      // For roots with refs, conservatively consider all successfully prepared references.
      ...(!provider && rootHasReferences && (rootProjectionChanged || context.projectionChanged)
        ? { references: 'offline-resource-scopes-v1' }
        : {}),
      ...(legacy?.changed ? { legacyPointers: 'schema-layout-v1' } : {}),
      extensions: options.extensionIdentity ?? '',
      keywords: Object.keys(keywords).sort(),
      annotations: annotations.slice().sort(),
      // Only realistic configurations carry the hint version, so other identities are unchanged.
      ...(realistic ? { realistic: realisticIdentity } : {}),
    });
    const identity = Object.freeze({
      fingerprint: numericIdentity.fingerprint,
      provider: provider?.id ?? defaultProviderIdentity,
      configuration:
        numericIdentity.hints.length === 0
          ? legacyConfiguration
          : `json-signed-zero-hints-v1:${fingerprint({
              legacy: legacyConfiguration,
              slots: numericIdentity.hints,
            })}`,
    });
    return Object.freeze({
      sampling,
      normalizedReferences,
      resources,
      anonymousRoot,
      compiled,
      realistic,
      identity,
    });
  };
  let prepared =
    preparedKey === undefined
      ? undefined
      : (store.prepared.get(preparedKey) as Prepared | undefined);
  if (!prepared) {
    prepared = prepareGeneration();
    if (preparedKey !== undefined) {
      store.prepared.set(preparedKey, prepared);
    }
  }
  const {
    sampling,
    normalizedReferences,
    resources,
    anonymousRoot,
    compiled,
    realistic,
    identity,
  } = prepared;
  const generators: Record<string, (random: SampleRandom) => string> = {};
  for (const [name, format] of Object.entries(customFormats)) {
    const generate = format.generate;
    Object.defineProperty(generators, name, {
      enumerable: true,
      value: (random: SampleRandom) => {
        const result = synchronous(generate(random));
        if (typeof result !== 'string') {
          throw new TypeError('Format generation must return a string synchronously');
        }
        return result;
      },
    });
  }
  const session = (seed: SessionKey = 1): GenerationSession => createSession({ ...identity, seed });
  const check = (value: unknown): boolean => {
    try {
      copyJson(value, maximum, false);
    } catch {
      return false;
    }
    return compiled(value) as boolean;
  };
  const inspectIssues = (value: unknown): JsonSchemaIssue[] => {
    try {
      copyJson(value, maximum, false);
    } catch {
      return [
        {
          message: 'Expected bounded JSON input',
          keyword: 'jsonData',
          schemaPath: '',
          instancePath: '',
          path: [],
        },
      ];
    }
    compiled(value);
    return issues(compiled.errors);
  };
  const standard: StandardSchemaV1<unknown> = {
    '~standard': {
      version: 1,
      vendor: 'test-builders/json-schema',
      validate(value) {
        // Reject non-JSON values and oversized/cyclic data before the compiled validator.
        let candidate;
        try {
          candidate = copyJson(value, maximum, false);
        } catch {
          return { issues: [{ message: 'Expected bounded JSON input' }] };
        }
        return check(candidate) ? { value: candidate } : { issues: issues(compiled.errors) };
      },
    },
  };
  function create(execution: GenerationSession = session()): unknown {
    const stream = execution.scope(identity.provider, identity.fingerprint, identity.configuration);
    let cause: unknown;
    for (let attempt = 0; attempt < maximum.maxAttempts; attempt += 1) {
      // Realistic candidates come first: with schema examples, then without them. The second
      // half of the attempts samples the unmodified copy, so a schema that defeats the hints
      // still gets minimal-profile candidates.
      const hinted =
        realistic && attempt < Math.ceil(maximum.maxAttempts / 2) ? realistic : undefined;
      const examples = hinted !== undefined && attempt < Math.ceil(maximum.maxAttempts / 4);
      try {
        const boundary = !provider && profile === 'boundary' && attempt === 0;
        const candidateSchema =
          hinted?.schema ?? (boundary ? boundaryHints(sampling, maximum, stream) : sampling);
        const candidateResources =
          hinted?.resources ??
          (boundary && resources.size > 0
            ? providerResources(candidateSchema, normalizedReferences, anonymousRoot)
            : resources);
        const refResolver = (uri: string): ProviderSchema => {
          let result: unknown;
          if (uri.startsWith('#/')) {
            // A secondary property-name draw has no root registry of its own. Local
            // pointers are already decoded and refer to this draw's original root.
            result = candidateSchema;
            for (const key of unpointer(uri.slice(1))) {
              if (!result || typeof result !== 'object' || !Object.hasOwn(result, key)) {
                result = undefined;
                break;
              }
              result = (result as Record<string, unknown>)[key];
            }
          } else if (!uri.startsWith('#')) {
            // JSF receives the whole document for non-local URI fragments and walks
            // the JSON Pointer itself. Never fetch, and never guess a document by name.
            const hash = uri.indexOf('#');
            result = candidateResources.get(hash < 0 ? uri : uri.slice(0, hash));
          }
          if (
            typeof result !== 'boolean' &&
            (typeof result !== 'object' || result === null || Array.isArray(result))
          ) {
            throw new SchemaPreparationError(`Unresolved reference ${clipUri(uri)}`, '', {
              missingReference: uri,
            });
          }
          return result as ProviderSchema;
        };
        const candidate = provider
          ? synchronous(
              provider.generate(
                Object.freeze({
                  schema: copyJson(source, maximum) as JsonSchema,
                  references: copyJson(references, maximum) as Record<string, JsonSchema>,
                  dialect: selected,
                  profile,
                  session: stream,
                  attempt,
                })
              )
            )
          : generateSync(
              // Keep validation separate from the generation-only resource projection.
              candidateSchema as ProviderSchema,
              {
                seed: stream.integer(0, 0xffffffff),
                maxDepth: maximum.maxValueDepth,
                refDepthMax: maximum.maxValueDepth,
                maxDefaultItems: profile === 'random' || profile === 'boundary' ? 3 : 0,
                optionalsProbability: profile === 'random' ? 0.5 : profile === 'boundary' ? 1 : 0,
                useDefaultValue: profile === 'defaults' && attempt === 0,
                useExamplesValue: (profile === 'examples' && attempt === 0) || examples,
                failOnInvalidTypes: true,
                validateSchemaVersion: true,
                formats: {
                  'date-time': referenceDateTime(execution.referenceDate()),
                  ...generators,
                },
                outputTransform(sampled, node) {
                  const value = hinted ? realisticValue(sampled, node, stream, examples) : sampled;
                  if (
                    !node ||
                    typeof node !== 'object' ||
                    !node.propertyNames ||
                    !value ||
                    typeof value !== 'object' ||
                    Array.isArray(value)
                  ) {
                    return value;
                  }
                  const output: Record<string, unknown> = {};
                  const original = value as Record<string, unknown>;
                  const fixed = new Set([
                    ...(node.required ?? []),
                    ...Object.keys(node.properties ?? {}),
                  ]);
                  for (const [key, item] of Object.entries(original)) {
                    let name = key;
                    if (!fixed.has(key)) {
                      let selected = false;
                      for (let attempt = 0; attempt < maximum.maxAttempts; attempt++) {
                        const candidate = generateSync(
                          {
                            allOf: [
                              { type: 'string', maxLength: maximum.maxStringLength },
                              node.propertyNames,
                            ],
                          },
                          {
                            seed: stream.integer(0, 0xffffffff),
                            maxDepth: maximum.maxValueDepth,
                            maxDefaultItems: 0,
                            formats: generators,
                            refResolver,
                          }
                        );
                        if (
                          typeof candidate === 'string' &&
                          candidate !== '__proto__' &&
                          !fixed.has(candidate) &&
                          !Object.hasOwn(output, candidate)
                        ) {
                          name = candidate;
                          selected = true;
                          break;
                        }
                      }
                      if (!selected) {
                        throw new SchemaGenerationError(
                          'Could not construct distinct property names',
                          maximum.maxAttempts
                        );
                      }
                    }
                    Object.defineProperty(output, name, {
                      value: item,
                      enumerable: true,
                      writable: true,
                      configurable: true,
                    });
                  }
                  return output;
                },
                refResolver,
              }
            );
        const value = copyJson(candidate, maximum, false);
        if (check(value)) {
          return value;
        }
        cause = issues(compiled.errors);
      } catch (error) {
        if (error instanceof SessionBudgetError) {
          throw error;
        }
        cause = error;
      }
    }
    throw new SchemaGenerationError(
      'No valid fixture was found within the generation budget; supply a custom factory or adjust the sampling profile',
      maximum.maxAttempts,
      { cause }
    );
  }
  return Object.freeze({
    source: copyJson(source, maximum) as JsonSchema,
    standard,
    identity,
    metadata: Object.freeze({
      dialect: selected,
      profile,
      generation: 'validated-sampling' as const,
      network: false as const,
    }),
    check,
    issues: inspectIssues,
    create,
    session,
    negative(
      execution: GenerationSession,
      mutation: (value: unknown) => unknown,
      target?: NegativeTarget
    ) {
      return checkedNegative(create(execution), mutation, inspectIssues, maximum, target);
    },
  });
}
/** Raw runtime JSON carries no invented application type. */
export function fromJsonSchema(
  schema: JsonSchema,
  options: JsonSchemaOptions = {}
): SchemaBuilder<unknown, unknown, [session?: GenerationSession], [session: GenerationSession]> {
  const adapter = jsonSchemaAdapter(schema, options);
  return createSchemaBuilder(
    adapter.standard,
    (session?: GenerationSession) => adapter.create(session),
    { ...options, defaultSession: adapter.session }
  ) as unknown as SchemaBuilder<
    unknown,
    unknown,
    [session?: GenerationSession],
    [session: GenerationSession]
  >;
}
/** Generate encoded INPUT through Standard JSON Schema and parse once through the native validator. */
export function fromStandardJsonSchema<S extends StandardJSONSchemaV1 & StandardSchemaV1>(
  schema: S,
  options: JsonSchemaOptions = {}
): SchemaBuilder<
  SchemaInput<S>,
  SchemaOutput<S>,
  [session?: GenerationSession],
  [session: GenerationSession]
> {
  const properties = schema?.['~standard'];
  if (
    properties?.version !== 1 ||
    typeof properties.validate !== 'function' ||
    typeof properties.jsonSchema?.input !== 'function'
  ) {
    throw new TypeError('Expected Standard Schema and Standard JSON Schema v1 capabilities');
  }
  const input = properties.jsonSchema.input({ target: options.dialect ?? 'draft-2020-12' });
  const adapter = jsonSchemaAdapter(
    copyJson(input, limits(options), true, true) as JsonSchema,
    options
  );
  // This cast binds a conversion advertised by the schema itself, not an unrelated user generic.
  return createSchemaBuilder(
    schema,
    (session?: GenerationSession) => adapter.create(session) as SchemaInput<S>,
    { ...options, defaultSession: adapter.session }
  ) as unknown as SchemaBuilder<
    SchemaInput<S>,
    SchemaOutput<S>,
    [session?: GenerationSession],
    [session: GenerationSession]
  >;
}
/**
 * The top-level `properties` names of the schema's input JSON Schema, for a setter per field:
 * `fluent(fromStandardJsonSchema(schema), standardJsonSchemaFields(schema))`. Converts the
 * input projection with the same dialect as `fromStandardJsonSchema()`; nothing is generated.
 */
export function standardJsonSchemaFields<
  S extends StandardJSONSchemaV1<object, unknown> & StandardSchemaV1<object, unknown>,
>(
  schema: S,
  options: Pick<JsonSchemaOptions, 'dialect'> = {}
): SchemaFields<Extract<keyof SchemaInput<S>, string>> {
  const converter = schema?.['~standard']?.jsonSchema;
  if (typeof converter?.input !== 'function') {
    throw new TypeError('Expected Standard JSON Schema v1 capabilities');
  }
  const input = converter.input({ target: options.dialect ?? 'draft-2020-12' });
  const properties: unknown =
    input && typeof input === 'object'
      ? Object.getOwnPropertyDescriptor(input, 'properties')?.value
      : undefined;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
    throw new TypeError('Expected an input JSON Schema with top-level properties');
  }
  return schemaFields(Object.keys(properties) as Extract<keyof SchemaInput<S>, string>[]);
}
