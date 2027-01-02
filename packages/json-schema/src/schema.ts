/** Data-only schema preparation. No URLs or file paths are fetched or executed. */
export type JsonSchema = boolean | JsonSchemaObject;
export interface JsonSchemaObject {
  readonly $schema?: string;
  readonly $id?: string;
  readonly $ref?: string;
  readonly type?: string | ReadonlyArray<string>;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly [keyword: string]: unknown;
}
export type SchemaDialect = 'draft-07' | 'draft-2019-09' | 'draft-2020-12';
export interface SchemaLimits {
  readonly maxSchemaNodes?: number;
  readonly maxSchemaDepth?: number;
  readonly maxSchemaCharacters?: number;
  readonly maxArrayLength?: number;
  readonly maxStringLength?: number;
  readonly maxValueDepth?: number;
  readonly maxValueNodes?: number;
  readonly maxAttempts?: number;
}
export interface SchemaPreparationErrorOptions extends ErrorOptions {
  /** URI of the supplied reference that `schemaPath` points into. */
  readonly reference?: string;
  /** A `$ref` target that was neither supplied nor defined in the schema. */
  readonly missingReference?: string;
}
const reasons = new WeakMap<SchemaPreparationError, string>();
export const clipUri = (uri: string): string =>
  uri.length > 200 ? `${uri.slice(0, 197)}...` : uri;
export class SchemaPreparationError extends Error {
  readonly code = 'SCHEMA_PREPARATION_FAILED';
  /** Set when the failure is inside a supplied reference; `schemaPath` is then relative to it. */
  readonly reference?: string;
  /** Set when a `$ref` could not be resolved; `schemaPath` points at that `$ref`. */
  readonly missingReference?: string;
  constructor(
    message: string,
    readonly schemaPath: string,
    options?: SchemaPreparationErrorOptions
  ) {
    const reference = options?.reference;
    super(
      `${message} at ${schemaPath || '/'}${reference === undefined ? '' : ` in reference ${clipUri(reference)}`}`,
      options && 'cause' in options ? { cause: options.cause } : undefined
    );
    this.name = 'SchemaPreparationError';
    if (reference !== undefined) {
      this.reference = reference;
    }
    if (options?.missingReference !== undefined) {
      this.missingReference = options.missingReference;
    }
    reasons.set(this, message);
  }
}
/** Attribute a failure inside a supplied reference to that reference. */
export function inReference(error: unknown, uri: string): SchemaPreparationError {
  const prepared = error instanceof SchemaPreparationError ? error : undefined;
  const reason = prepared && reasons.get(prepared);
  if (!prepared || reason === undefined) {
    // The validator rejected a reference that preparation accepted.
    return new SchemaPreparationError('Invalid referenced schema', '', {
      cause: error,
      reference: uri,
    });
  }
  // Preparation failures carry no cause; the reference replaces the missing context.
  return new SchemaPreparationError(reason, prepared.schemaPath, { reference: uri });
}
export class SchemaGenerationError extends Error {
  readonly code = 'SCHEMA_GENERATION_FAILED';
  constructor(
    message: string,
    readonly attempts: number,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = 'SchemaGenerationError';
  }
}
export const pointer = (key: string): string => key.replace(/~/g, '~0').replace(/\//g, '~1');
export const unpointer = (path: string): string[] =>
  path === ''
    ? []
    : path
        .slice(1)
        .split('/')
        .map((key) => key.replace(/~1/g, '/').replace(/~0/g, '~'));
const defaults: Required<SchemaLimits> = {
  maxSchemaNodes: 10_000,
  maxSchemaDepth: 64,
  maxSchemaCharacters: 1_000_000,
  maxArrayLength: 1_000,
  maxStringLength: 10_000,
  maxValueDepth: 12,
  maxValueNodes: 100_000,
  maxAttempts: 20,
};
export function limits(options: SchemaLimits): Required<SchemaLimits> {
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof SchemaLimits)[]) {
    const value = options[key];
    if (value === undefined) {
      continue;
    }
    if (!Number.isSafeInteger(value) || value < 0 || value > 10_000_000) {
      throw new RangeError(`${key} must be an integer between 0 and 10000000`);
    }
    result[key] = value;
  }
  if (result.maxSchemaDepth > 128 || result.maxValueDepth > 64) {
    throw new RangeError('Schema/value depth must not exceed 128/64');
  }
  return Object.freeze(result);
}
/** What a non-JSON value is, for error messages. Never includes the value itself. */
function describe(value: unknown): string {
  if (value === undefined) {
    return 'undefined';
  }
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : value > 0 ? 'Infinity' : '-Infinity';
  }
  if (typeof value !== 'object' || value === null) {
    return `a ${typeof value}`;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  const constructor =
    prototype && typeof prototype === 'object'
      ? Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value
      : undefined;
  const name: unknown =
    typeof constructor === 'function'
      ? Object.getOwnPropertyDescriptor(constructor, 'name')?.value
      : undefined;
  return typeof name === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(name)
    ? `an instance of ${name}`
    : 'an object that is not a plain record';
}
/**
 * Copy bounded JSON data. In a schema, a property whose value is `undefined` is left out as
 * `JSON.stringify` does; generated or overridden values keep rejecting it.
 */
export function copyJson(
  value: unknown,
  maximum: Required<SchemaLimits>,
  schema = true,
  standardMetadata = false
): unknown {
  let nodes = 0;
  let characters = 0;
  const stack = new WeakSet<object>();
  function visit(value: unknown, depth: number, path: string): unknown {
    nodes += 1;
    if (
      nodes > (schema ? maximum.maxSchemaNodes : maximum.maxValueNodes) ||
      depth > (schema ? maximum.maxSchemaDepth : maximum.maxValueDepth)
    ) {
      throw new SchemaPreparationError('Node or depth budget exhausted', path);
    }
    if (value === null || typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string') {
      characters += value.length;
      if (
        characters > maximum.maxSchemaCharacters ||
        (!schema && value.length > maximum.maxStringLength)
      ) {
        throw new SchemaPreparationError('String budget exhausted', path);
      }
      return value;
    }
    if (typeof value !== 'object' || value === null) {
      throw new SchemaPreparationError(`Expected JSON data, found ${describe(value)}`, path);
    }
    if (stack.has(value)) {
      throw new SchemaPreparationError(
        'Expected acyclic JSON data, found a reference back to an enclosing value',
        path
      );
    }
    const array = Array.isArray(value);
    if (
      !array &&
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    ) {
      throw new SchemaPreparationError(
        `Expected a plain JSON record, found ${describe(value)}`,
        path
      );
    }
    if (array && value.length > (schema ? maximum.maxSchemaNodes : maximum.maxArrayLength)) {
      throw new SchemaPreparationError('Array budget exhausted', path);
    }
    stack.add(value);
    const result: Record<string, unknown> | unknown[] = array ? [] : {};
    const keys = Reflect.ownKeys(value).filter((key) => {
      if (array && key === 'length') {
        return false;
      }
      // Standard conversion may attach its original protocol non-enumerably (e.g. Zod).
      // Strip only this known root metadata, not arbitrary hidden fields or accessors.
      if (standardMetadata && depth === 0 && key === '~standard') {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor && !descriptor.enumerable && 'value' in descriptor) {
          return false;
        }
      }
      return true;
    });
    if (array && keys.length !== value.length) {
      throw new SchemaPreparationError('Sparse arrays are not JSON', path);
    }
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
      if (
        typeof key !== 'string' ||
        !descriptor.enumerable ||
        !('value' in descriptor) ||
        (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length))
      ) {
        throw new SchemaPreparationError('Expected own enumerable JSON data properties', path);
      }
      if (schema && !array && descriptor.value === undefined) {
        continue;
      }
      characters += key.length;
      if (characters > maximum.maxSchemaCharacters) {
        throw new SchemaPreparationError('Character budget exhausted', path);
      }
      Object.defineProperty(result, key, {
        value: visit(descriptor.value, depth + 1, `${path}/${pointer(key)}`),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    stack.delete(value);
    return result;
  }
  return visit(value, 0, '');
}
const common = new Set([
  '$schema',
  '$id',
  '$ref',
  '$comment',
  'title',
  'description',
  'default',
  'examples',
  'readOnly',
  'writeOnly',
  'deprecated',
  'type',
  'enum',
  'const',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'items',
  'contains',
  'minItems',
  'maxItems',
  'uniqueItems',
  'properties',
  'required',
  'additionalProperties',
  'patternProperties',
  'minProperties',
  'maxProperties',
  'propertyNames',
  'allOf',
  'anyOf',
  'oneOf',
  'not',
  'if',
  'then',
  'else',
  'contentEncoding',
  'contentMediaType',
]);
const maps = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);
const singles = new Set([
  'additionalProperties',
  'propertyNames',
  'contains',
  'not',
  'if',
  'then',
  'else',
  'contentSchema',
  'unevaluatedProperties',
  'unevaluatedItems',
]);
const arrays = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
export function dialect(source: JsonSchema, requested?: SchemaDialect): SchemaDialect {
  if (
    source === null ||
    (typeof source !== 'boolean' && (typeof source !== 'object' || Array.isArray(source)))
  ) {
    throw new SchemaPreparationError('A schema must be a boolean or record', '');
  }
  if (
    requested !== undefined &&
    !['draft-07', 'draft-2019-09', 'draft-2020-12'].includes(requested)
  ) {
    throw new SchemaPreparationError('Unsupported requested dialect', '/$schema');
  }
  const declared = typeof source === 'object' ? source.$schema : undefined;
  if (declared !== undefined && typeof declared !== 'string') {
    throw new SchemaPreparationError('A dialect must be a string', '/$schema');
  }
  const found =
    declared === undefined
      ? undefined
      : /^(https?:\/\/json-schema.org\/draft-07\/schema#?)$/.test(declared)
        ? 'draft-07'
        : /^https?:\/\/json-schema.org\/draft\/2020-12\/schema#?$/.test(declared)
          ? 'draft-2020-12'
          : /^https?:\/\/json-schema.org\/draft\/2019-09\/schema#?$/.test(declared)
            ? 'draft-2019-09'
            : undefined;
  if (
    (declared !== undefined && found === undefined) ||
    (requested && found && requested !== found)
  ) {
    throw new SchemaPreparationError('Unsupported or conflicting JSON Schema dialect', '/$schema');
  }
  return found ?? requested ?? 'draft-2020-12';
}
/** Ajv registers a document at its explicit root ID, or otherwise at its retrieval key. */
export const normalizeId = (id: string): string => id.replace(/#\/?$/, '');
export type UriResolver = (base: string, reference: string) => string;
/** Original node and native-decoded fragment for a normalized legacy node. */
export interface LegacySource {
  readonly schema: JsonSchemaObject;
  readonly fragment?: string;
}
interface ReferenceScope {
  readonly resolve: UriResolver;
  readonly retrieval?: string;
  /** Private generation-only ID for an anonymous root when external definitions can shadow it. */
  readonly anonymousRoot?: string;
  readonly preserveRootFragments?: boolean;
  readonly onProjectionChange: () => void;
  readonly onReference?: () => void;
  readonly legacySources?: WeakMap<object, LegacySource>;
}

/** Legacy definitions are renamed only at schema keyword positions, not at arbitrary
 * pointer components (a property or definition name can itself be "definitions"). */
function normalizedDefinitionsPointer(fragment: string): string {
  if (!fragment.startsWith('/')) {
    return fragment;
  }
  const parts = fragment.slice(1).split('/');
  for (let index = 0; index < parts.length; index += 1) {
    const keyword = parts[index] ?? '';
    if (keyword === 'definitions') {
      parts[index] = '$defs';
    }
    if (maps.has(keyword) || arrays.has(keyword) || keyword === 'dependencies') {
      // A map name or array index follows the keyword before entering its child schema.
      index += 1;
    } else if (keyword === 'items') {
      if (/^(0|[1-9][0-9]*)$/.test(parts[index + 1] ?? '')) {
        index += 1;
      }
    } else if (!singles.has(keyword) && keyword !== 'additionalItems') {
      // This is not a schema-bearing keyword. Do not rewrite any literal-data path.
      break;
    }
  }
  return `/${parts.join('/')}`;
}

/** Normalize draft-07 only for the generation backend; validation keeps the original dialect. */
export function prepare(
  source: unknown,
  selected: SchemaDialect,
  maximum: Required<SchemaLimits>,
  knownFormats: ReadonlySet<string> | undefined,
  extensions: ReadonlySet<string>,
  scope: ReferenceScope
): JsonSchema {
  if (typeof source === 'boolean') {
    return source;
  }
  if (typeof source !== 'object' || source === null || Array.isArray(source)) {
    throw new SchemaPreparationError('A schema must be a boolean or JSON object', '');
  }
  const root = source as JsonSchemaObject;
  const rootBase = normalizeId((typeof root.$id === 'string' && root.$id) || scope.retrieval || '');
  const rootResource = normalizeId(scope.retrieval ?? '') || rootBase || scope.anonymousRoot || '';
  function resolved(base: string, reference: string, path: string): string {
    try {
      return scope.resolve(base, reference);
    } catch (cause) {
      throw new SchemaPreparationError('Invalid reference URI', path, { cause });
    }
  }
  function visit(
    schema: JsonSchema,
    path: string,
    inherited: string,
    separateDraw = false
  ): JsonSchema {
    if (typeof schema === 'boolean') {
      return schema;
    }
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      throw new SchemaPreparationError('Invalid subschema', path);
    }
    const base =
      path !== '' && typeof schema.$id === 'string'
        ? normalizeId(resolved(inherited, normalizeId(schema.$id), `${path}/$id`))
        : inherited;
    if (typeof schema.$id === 'string') {
      // Ajv uses the document's own ID as its base, not as a ref from its retrieval key.
      if (path === '') {
        resolved('', schema.$id, '/$id');
      }
      // A nested resource registry and explicitly scoped local references replace
      // the old incomplete lookup. Don't silently continue an old replay across it.
      if (path !== '' || (scope.retrieval && normalizeId(scope.retrieval) !== base)) {
        scope.onProjectionChange();
      }
    }
    const allowed = new Set([
      ...common,
      ...(selected === 'draft-07'
        ? ['definitions', 'dependencies', 'additionalItems']
        : [
            '$defs',
            ...(selected === 'draft-2020-12'
              ? ['prefixItems']
              : ['definitions', 'dependencies', 'additionalItems']),
            'minContains',
            'maxContains',
            'dependentSchemas',
            'dependentRequired',
            'unevaluatedProperties',
            'unevaluatedItems',
            'contentSchema',
          ]),
    ]);
    if (typeof schema.format === 'string' && knownFormats && !knownFormats.has(schema.format)) {
      throw new SchemaPreparationError('Unknown format', `${path}/format`);
    }
    for (const key of Object.keys(schema)) {
      if (!allowed.has(key) && !extensions.has(key)) {
        throw new SchemaPreparationError(
          `Unsupported schema keyword ${key}`,
          `${path}/${pointer(key)}`
        );
      }
    }
    for (const [minimum, bound] of [
      ['minItems', maximum.maxArrayLength],
      ['minLength', maximum.maxStringLength],
      ['minProperties', maximum.maxValueNodes],
    ] as const) {
      if (typeof schema[minimum] === 'number' && schema[minimum] > bound) {
        throw new SchemaPreparationError(`${minimum} exceeds generation budget`, path);
      }
    }
    if (schema.$schema !== undefined && dialect(schema, selected) !== selected) {
      throw new SchemaPreparationError('Nested dialect changes are not supported', path);
    }
    const result: Record<string, unknown> = {};
    let originalFragment: string | undefined;
    for (const [name, value] of Object.entries(schema)) {
      if (extensions.has(name)) {
        continue;
      }
      if (
        selected === 'draft-07' &&
        schema.$ref !== undefined &&
        !['$id', '$schema', '$ref', 'definitions'].includes(name)
      ) {
        continue;
      }
      if (name === '$schema') {
        result[name] = 'https://json-schema.org/draft/2020-12/schema';
        continue;
      }
      if (name === '$ref') {
        scope.onReference?.();
        if (typeof value !== 'string') {
          throw new SchemaPreparationError('A reference must be a string', path);
        }
        // The provider does not receive a base URI in its resolver callback. Resolve here,
        // while walking actual schema positions, and keep the original validator/identity intact.
        const uri = resolved(base, value, `${path}/$ref`);
        const hash = uri.indexOf('#');
        const document = hash < 0 ? uri : uri.slice(0, hash);
        let fragment = hash < 0 ? undefined : uri.slice(hash + 1);
        if (fragment !== undefined) {
          try {
            fragment = decodeURIComponent(fragment);
          } catch (cause) {
            throw new SchemaPreparationError('Invalid reference URI fragment', `${path}/$ref`, {
              cause,
            });
          }
          if (selected !== 'draft-2020-12') {
            originalFragment = fragment;
            fragment = normalizedDefinitionsPointer(fragment);
          }
        }
        const local = value.startsWith('#');
        const ownDocument =
          base === rootBase &&
          (local || document === normalizeId(resolved('', rootBase, `${path}/$ref`)));
        // A root with no ID may still need a private alias, so a fetched document's $defs
        // cannot shadow a later local pointer in the generator's shared registry. For an
        // explicit retrieval alias, use that exact key for pointers into the same document.
        const resource = ownDocument
          ? local && scope.preserveRootFragments
            ? ''
            : rootResource
          : document;
        const projected = `${resource}${fragment === undefined ? '' : `#${fragment}`}`;
        const previous =
          selected !== 'draft-2020-12' ? value.replace(/#\/definitions\//g, '#/$defs/') : value;
        if (projected !== previous || (resource !== '' && fragment !== undefined) || separateDraw) {
          scope.onProjectionChange();
        }
        result[name] = projected;
      } else if (name === '$id') {
        const projected = typeof value === 'string' ? base || value : value;
        if (projected !== value) {
          scope.onProjectionChange();
        }
        result[name] = projected;
      } else if (maps.has(name)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw new SchemaPreparationError('Invalid subschema map', path);
        }
        const children: Record<string, JsonSchema> = {};
        for (const [key, child] of Object.entries(value)) {
          if (key === '__proto__') {
            throw new SchemaPreparationError(
              'The provider cannot safely represent this property name',
              `${path}/${name}/${pointer(key)}`
            );
          }
          Object.defineProperty(children, key, {
            value: visit(child, `${path}/${name}/${pointer(key)}`, base, separateDraw),
            enumerable: true,
          });
        }
        result[name === 'definitions' ? '$defs' : name] = children;
      } else if (arrays.has(name) || (name === 'items' && Array.isArray(value))) {
        if (!Array.isArray(value)) {
          throw new SchemaPreparationError('Invalid schema array', path);
        }
        if (name === 'items' && selected === 'draft-2020-12') {
          throw new SchemaPreparationError('Tuple items require draft-07 or draft-2019-09', path);
        }
        result[name === 'items' ? 'prefixItems' : name] = value.map((s, i) =>
          visit(s, `${path}/${name}/${i}`, base, separateDraw)
        );
        if (name === 'items') {
          result.items = visit(
            (schema.additionalItems ?? true) as JsonSchema,
            `${path}/additionalItems`,
            base,
            separateDraw
          );
        }
      } else if (singles.has(name) || name === 'items') {
        result[name] = visit(
          value as JsonSchema,
          `${path}/${name}`,
          base,
          separateDraw || name === 'propertyNames'
        );
      } else if (name === 'additionalItems') {
        // Normalized together with tuple-form items. Ignored for non-tuples in draft-07.
      } else if (name === 'dependencies') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw new SchemaPreparationError('Invalid dependency map', path);
        }
        const required: Record<string, unknown> = {};
        const schemas: Record<string, unknown> = {};
        for (const [key, child] of Object.entries(value)) {
          if (key === '__proto__') {
            throw new SchemaPreparationError(
              'The provider cannot safely represent this property name',
              `${path}/${name}/${pointer(key)}`
            );
          }
          Object.defineProperty(Array.isArray(child) ? required : schemas, key, {
            value: Array.isArray(child)
              ? child
              : visit(child, `${path}/dependencies/${pointer(key)}`, base, separateDraw),
            enumerable: true,
          });
        }
        result.dependentRequired = required;
        result.dependentSchemas = schemas;
      } else {
        Object.defineProperty(result, name, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    // Narrow the sampling domain without widening or dropping original constraints.
    if (schema.type === 'array' || schema.items !== undefined || schema.prefixItems !== undefined) {
      result.maxItems = Math.min(
        schema.maxItems ?? Math.max(schema.minItems ?? 0, 3),
        maximum.maxArrayLength
      );
    }
    // An enum or const already fixes the values; a length hint would only drop valid ones.
    const finite = schema.enum !== undefined || schema.const !== undefined;
    if (
      !finite &&
      (schema.type === 'string' || schema.pattern !== undefined || schema.format !== undefined)
    ) {
      result.maxLength = Math.min(
        schema.maxLength ??
          (schema.pattern !== undefined || schema.format !== undefined
            ? maximum.maxStringLength
            : Math.max(schema.minLength ?? 0, 16)),
        maximum.maxStringLength
      );
    }
    scope.legacySources?.set(result, {
      schema,
      ...(originalFragment === undefined ? {} : { fragment: originalFragment }),
    });
    return result as JsonSchema;
  }
  return visit(source as JsonSchema, '', rootBase);
}

/** Index actual prepared resource nodes; aliases are lookup keys, never rewritten source data. */
export function providerResources(
  root: JsonSchema,
  documents: ReadonlyMap<string, JsonSchema>,
  anonymousRoot?: string,
  onResource?: (uri: string, schema: JsonSchema) => void
): ReadonlyMap<string, JsonSchema> {
  const resources = new Map<string, JsonSchema>();
  // Ajv's registered IDs take precedence over a retrieval alias when they coincide.
  for (const [uri, schema] of documents) {
    const key = normalizeId(uri);
    onResource?.(key, schema);
    resources.set(key, schema);
  }
  const declared = new Set<string>();
  const visit = (schema: JsonSchema): void => {
    if (typeof schema === 'boolean') {
      return;
    }
    if (typeof schema.$id === 'string' && schema.$id && !schema.$id.includes('#')) {
      onResource?.(schema.$id, schema);
      if (!declared.has(schema.$id)) {
        declared.add(schema.$id);
        resources.set(schema.$id, schema);
      }
    }
    for (const [name, value] of Object.entries(schema)) {
      if (maps.has(name)) {
        Object.values(value as Record<string, JsonSchema>).forEach(visit);
      } else if (arrays.has(name)) {
        (value as JsonSchema[]).forEach(visit);
      } else if (singles.has(name) || name === 'items') {
        visit(value as JsonSchema);
      }
    }
  };
  documents.forEach(visit);
  visit(root);
  if (anonymousRoot !== undefined) {
    if (resources.has(anonymousRoot)) {
      throw new SchemaPreparationError(
        'Private root resource conflicts with a supplied resource',
        ''
      );
    }
    onResource?.(anonymousRoot, root);
    resources.set(anonymousRoot, root);
  }
  return resources;
}
const isSchema = (value: unknown): value is JsonSchema =>
  typeof value === 'boolean' || (!!value && typeof value === 'object' && !Array.isArray(value));

/**
 * Follow the native-decoded original pointer through the actual raw target. Rewrite only
 * paths that enter a legacy layout which prepare has moved. The existing definitions
 * projection is retained; no property/definition names or arbitrary data paths are changed.
 */
function legacyLayoutPointer(
  fragment: string,
  original: JsonSchemaObject
): { fragment: string; source: JsonSchema } | undefined {
  if (!fragment.startsWith('/')) {
    return undefined;
  }
  const parts = fragment.slice(1).split('/');
  const keys = unpointer(fragment);
  let schema: JsonSchema = original;
  let changed = false;
  for (let index = 0; index < keys.length; index += 1) {
    const keyword = keys[index] ?? '';
    if (typeof schema === 'boolean' || !Object.hasOwn(schema, keyword)) {
      return undefined;
    }
    const value: unknown = schema[keyword];
    let child: unknown;
    if (maps.has(keyword) || keyword === 'dependencies') {
      // The old normalizer maps both names onto one map; don't guess where two coexist.
      if (
        ((keyword === 'definitions' || keyword === '$defs') &&
          Object.hasOwn(schema, 'definitions') &&
          Object.hasOwn(schema, '$defs')) ||
        ((keyword === 'dependencies' || keyword === 'dependentSchemas') &&
          Object.hasOwn(schema, 'dependencies') &&
          Object.hasOwn(schema, 'dependentSchemas'))
      ) {
        return undefined;
      }
      const key = keys[index + 1];
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        key === undefined ||
        !Object.hasOwn(value, key)
      ) {
        return undefined;
      }
      child = (value as Record<string, unknown>)[key];
      if (keyword === 'definitions') {
        parts[index] = '$defs';
      } else if (keyword === 'dependencies') {
        // Property dependency arrays are not schemas.
        if (!isSchema(child)) {
          return undefined;
        }
        parts[index] = 'dependentSchemas';
        changed = true;
      }
      index += 1;
    } else if (arrays.has(keyword) || (keyword === 'items' && Array.isArray(value))) {
      const key = keys[index + 1];
      if (
        !Array.isArray(value) ||
        key === undefined ||
        !/^(0|[1-9][0-9]*)$/.test(key) ||
        !Object.hasOwn(value, key)
      ) {
        return undefined;
      }
      child = value[Number(key)];
      if (keyword === 'items') {
        parts[index] = 'prefixItems';
        changed = true;
      }
      index += 1;
    } else if (keyword === 'additionalItems') {
      if (!Array.isArray(schema.items)) {
        return undefined;
      }
      child = value;
      parts[index] = 'items';
      changed = true;
    } else if (singles.has(keyword) || keyword === 'items') {
      child = value;
    } else {
      // A native JSON Pointer can enter opaque instance data. After a proven
      // shifted schema prefix, retain the entire literal suffix without treating
      // its keys as vocabulary, and verify the actual retained data node later.
      if (!changed) {
        return undefined;
      }
      const source = pointerTarget(schema, `/${parts.slice(index).join('/')}`);
      return isSchema(source) ? { fragment: `/${parts.join('/')}`, source } : undefined;
    }
    if (!isSchema(child)) {
      return undefined;
    }
    schema = child;
  }
  return changed ? { fragment: `/${parts.join('/')}`, source: schema } : undefined;
}

function pointerTarget(root: unknown, fragment: string): unknown {
  let target = root;
  if (fragment !== '' && !fragment.startsWith('/')) {
    return undefined;
  }
  for (const key of unpointer(fragment)) {
    if (!target || typeof target !== 'object' || !Object.hasOwn(target, key)) {
      return undefined;
    }
    target = (target as Record<string, unknown>)[key];
  }
  return target;
}

/** An opaque pointer target without any possible ref cannot reach a changed resource. */
function hasPotentialReference(root: object): boolean {
  const pending: unknown[] = [root];
  const visited = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop();
    if (value && typeof value === 'object' && !visited.has(value)) {
      visited.add(value);
      if (Object.hasOwn(value, '$ref')) {
        return true;
      }
      for (const child of Object.values(value)) {
        pending.push(child);
      }
    }
  }
  return false;
}

/** A data-only projection; use precisely the same resource node/alias lookup as generation. */
export function legacyReferenceProjection(
  root: JsonSchema,
  documents: ReadonlyMap<string, JsonSchema>,
  originals: WeakMap<object, LegacySource>,
  ambiguous: ReadonlySet<string>,
  anonymousRoot?: string
): { root: JsonSchema; documents: ReadonlyMap<string, JsonSchema>; changed: boolean } {
  const resources = providerResources(root, documents, anonymousRoot);
  const changedNodes = new WeakSet<object>();
  const knownNodes = new WeakSet<object>();
  let anyChanged = false;
  const rewrite = (schema: JsonSchema): JsonSchema => {
    if (typeof schema === 'boolean') {
      return schema;
    }
    let copy: Record<string, unknown> | undefined;
    let pointerChanged = false;
    const set = (key: string, value: unknown): void => {
      copy ??= { ...schema };
      copy[key] = value;
    };
    for (const [key, value] of Object.entries(schema)) {
      if (key === '$ref' && typeof value === 'string') {
        const original = originals.get(schema);
        const hash = value.indexOf('#');
        const uri = hash < 0 ? value : value.slice(0, hash);
        const owner = uri === '' ? root : resources.get(uri);
        const target = owner && typeof owner === 'object' ? originals.get(owner) : undefined;
        if (original?.fragment !== undefined && target && !ambiguous.has(uri)) {
          const translated = legacyLayoutPointer(original.fragment, target.schema);
          if (translated !== undefined) {
            const destination = pointerTarget(owner, translated.fragment);
            // The prepared node must be the actual original target, not a coincidentally
            // named node or a map overwritten by another vocabulary.
            const sameTarget =
              destination === translated.source ||
              (!!destination &&
                typeof destination === 'object' &&
                originals.get(destination)?.schema === translated.source);
            const corrected = `${uri}#${translated.fragment}`;
            if (sameTarget && corrected !== value) {
              set(key, corrected);
              pointerChanged = true;
              anyChanged = true;
            }
          }
        }
      } else if (maps.has(key)) {
        let mapCopy: Record<string, JsonSchema> | undefined;
        const map = value as Record<string, JsonSchema>;
        for (const [name, child] of Object.entries(map)) {
          const corrected = rewrite(child);
          if (corrected !== child) {
            mapCopy ??= { ...map };
            mapCopy[name] = corrected;
          }
        }
        if (mapCopy) {
          set(key, mapCopy);
        }
      } else if (arrays.has(key)) {
        const list = value as JsonSchema[];
        const corrected = list.map(rewrite);
        if (corrected.some((child, index) => child !== list[index])) {
          set(key, corrected);
        }
      } else if (singles.has(key) || key === 'items') {
        const corrected = rewrite(value as JsonSchema);
        if (corrected !== value) {
          set(key, corrected);
        }
      }
    }
    const result = (copy as JsonSchemaObject | undefined) ?? schema;
    if (pointerChanged) {
      changedNodes.add(result);
    }
    knownNodes.add(result);
    return result;
  };
  const correctedRoot = rewrite(root);
  let correctedDocuments: Map<string, JsonSchema> | undefined;
  for (const [uri, schema] of documents) {
    const corrected = rewrite(schema);
    if (corrected !== schema) {
      correctedDocuments ??= new Map(documents);
      correctedDocuments.set(uri, corrected);
    }
  }
  const projectedDocuments = correctedDocuments ?? documents;
  if (!anyChanged) {
    return { root, documents, changed: false };
  }
  // An unrelated entry in a supplied dictionary must not change replay. Follow actual
  // schema-bearing children and corrected ref targets; enter definitions only via a target.
  // If a target is unresolved, do not claim proven unchanged semantics.
  const projected = providerResources(correctedRoot, projectedDocuments, anonymousRoot);
  const visited = new WeakSet<object>();
  const pending = [correctedRoot];
  let changed = false;
  while (pending.length > 0) {
    const schema = pending.pop();
    if (schema === undefined || typeof schema === 'boolean' || visited.has(schema)) {
      continue;
    }
    visited.add(schema);
    if (changedNodes.has(schema)) {
      changed = true;
      break;
    }
    if (typeof schema.$ref === 'string') {
      const hash = schema.$ref.indexOf('#');
      const uri = hash < 0 ? schema.$ref : schema.$ref.slice(0, hash);
      const fragment = hash < 0 ? '' : schema.$ref.slice(hash + 1);
      const target = pointerTarget(uri === '' ? correctedRoot : projected.get(uri), fragment);
      if (!isSchema(target)) {
        changed = true;
        break;
      }
      if (typeof target === 'object' && !knownNodes.has(target)) {
        // A pointer into retained raw data can still be a native-valid schema.
        // Don't interpret its literal keys; absence of any $ref proves it
        // cannot reach a corrected resource. Otherwise remain conservative.
        if (hasPotentialReference(target)) {
          changed = true;
          break;
        }
      } else {
        pending.push(target);
      }
    }
    for (const [key, value] of Object.entries(schema)) {
      if (maps.has(key) && key !== '$defs') {
        for (const child of Object.values(value as Record<string, JsonSchema>)) {
          pending.push(child);
        }
      } else if (arrays.has(key)) {
        for (const child of value as JsonSchema[]) {
          pending.push(child);
        }
      } else if ((singles.has(key) && key !== 'contentSchema') || key === 'items') {
        pending.push(value as JsonSchema);
      }
    }
  }
  return { root: correctedRoot, documents: projectedDocuments, changed };
}
export function fingerprint(value: unknown): string {
  function canonical(v: unknown): string {
    if (Array.isArray(v)) {
      return `[${v.map(canonical).join(',')}]`;
    }
    if (v && typeof v === 'object') {
      return `{${Object.keys(v)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
        .join(',')}}`;
    }
    return JSON.stringify(v);
  }
  // 64-bit FNV-1a over code points, in two 32-bit halves: the prime is 2^40 + 0x1b3, and every
  // intermediate stays below 2^53, so plain numbers give the same digest as 64-bit arithmetic
  // at a fraction of the cost of BigInt.
  let high = 0xcbf29ce4;
  let low = 0x84222325;
  for (const character of canonical(value)) {
    low = (low ^ character.codePointAt(0)!) >>> 0;
    const product = low * 0x1b3;
    high = (high * 0x1b3 + Math.floor(product / 0x1_0000_0000) + low * 0x100) >>> 0;
    low = product >>> 0;
  }
  return `json-fnv1a64-v1:${high.toString(16).padStart(8, '0')}${low.toString(16).padStart(8, '0')}`;
}

const dataKeywords = new Set(['const', 'enum', 'default', 'examples']);
type SignedZeroSlot = readonly [path: string, sign: 'positive-zero' | 'negative-zero'];
/**
 * The historical JSON fingerprint collapses numeric +0 and -0. Version only projections
 * whose numeric values can be observed by a generation profile. Both signs need the new
 * identity: an old checkpoint cannot reveal which sign was in its source.
 */
export function producerIdentity(
  source: JsonSchema,
  references: Readonly<Record<string, JsonSchema>>,
  sampling: JsonSchema,
  preparedReferences: ReadonlyMap<string, JsonSchema>,
  usesReferences: boolean,
  observesRawInput: boolean,
  assertionKeywords: ReadonlySet<string>,
  selected: SchemaDialect,
  profile: 'minimal' | 'defaults' | 'examples' | 'random' | 'boundary' | 'realistic'
): { fingerprint: string; hints: readonly SignedZeroSlot[] } {
  const legacy = fingerprint({ schema: source, references });
  const slots: SignedZeroSlot[] = [];
  const hints: SignedZeroSlot[] = [];
  const data = (value: unknown, path: string, target = slots): void => {
    if (typeof value === 'number' && value === 0) {
      target.push([path, Object.is(value, -0) ? 'negative-zero' : 'positive-zero']);
    } else if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) {
        data(child, `${path}/${pointer(name)}`, target);
      }
    }
  };
  // Walk only actual schema positions. "default" may be an ordinary property/definition
  // name, and a const object may contain arbitrary data keys that look like keywords.
  const visit = (schema: JsonSchema, path: string, boundaryRoot: boolean): void => {
    if (typeof schema === 'boolean') {
      return;
    }
    for (const [name, value] of Object.entries(schema)) {
      const childPath = `${path}/${pointer(name)}`;
      if (name === 'const' || name === 'enum') {
        data(value, childPath);
      } else if (
        (name === 'default' && profile === 'defaults' && schema.const === undefined) ||
        (name === 'examples' &&
          (profile === 'examples' || profile === 'realistic') &&
          schema.const === undefined &&
          schema.enum === undefined)
      ) {
        // Native JSF prefers const, then enabled defaults, then enum, then examples.
        data(value, childPath, hints);
      } else if (
        profile === 'boundary' &&
        boundaryRoot &&
        (name === 'minimum' || name === 'maximum') &&
        value === 0 &&
        (schema.type === 'number' || schema.type === 'integer') &&
        schema.const === undefined &&
        schema.enum === undefined &&
        schema.multipleOf === undefined &&
        (typeof schema.minimum !== 'number' || schema.minimum <= 0) &&
        (typeof schema.maximum !== 'number' || schema.maximum >= 0) &&
        (typeof schema.exclusiveMinimum !== 'number' || schema.exclusiveMinimum < 0) &&
        (typeof schema.exclusiveMaximum !== 'number' || schema.exclusiveMaximum > 0)
      ) {
        // boundaryHints can literalize this endpoint; the original validator
        // rejects endpoints excluded by a stricter inclusive/exclusive bound.
        data(value, childPath, hints);
      } else if (maps.has(name)) {
        // A definition cannot contribute to a root with no schema-position references.
        if (name !== '$defs' || usesReferences) {
          for (const [key, child] of Object.entries(value as Record<string, JsonSchema>)) {
            visit(child, `${childPath}/${pointer(key)}`, boundaryRoot);
          }
        }
      } else if (arrays.has(name)) {
        (value as JsonSchema[]).forEach((child, index) =>
          visit(child, `${childPath}/${index}`, boundaryRoot)
        );
      } else if (
        (singles.has(name) && (name !== 'contentSchema' || usesReferences)) ||
        name === 'items'
      ) {
        // contentSchema is an annotation, unless expressly reached by a reference.
        visit(value as JsonSchema, childPath, boundaryRoot);
      }
    }
  };
  // Custom assertion callbacks receive the original constraint, not the sampling
  // projection (which deliberately strips extensions). Walk raw schema positions only:
  // annotation values, property names and instance-data objects are not assertions.
  const visitAssertions = (schema: JsonSchema, path: string): void => {
    if (typeof schema === 'boolean') {
      return;
    }
    for (const [name, value] of Object.entries(schema)) {
      if (
        selected === 'draft-07' &&
        schema.$ref !== undefined &&
        !['$id', '$schema', '$ref', 'definitions'].includes(name)
      ) {
        continue;
      }
      const childPath = `${path}/${pointer(name)}`;
      if (assertionKeywords.has(name)) {
        data(value, childPath);
      } else if (maps.has(name) || name === 'dependencies') {
        if ((name === '$defs' || name === 'definitions') && !usesReferences) {
          continue;
        }
        for (const [key, child] of Object.entries(value as Record<string, JsonSchema | string[]>)) {
          if (!Array.isArray(child)) {
            visitAssertions(child, `${childPath}/${pointer(key)}`);
          }
        }
      } else if (arrays.has(name) || (name === 'items' && Array.isArray(value))) {
        (value as JsonSchema[]).forEach((child, index) =>
          visitAssertions(child, `${childPath}/${index}`)
        );
      } else if (
        (singles.has(name) && (name !== 'contentSchema' || usesReferences)) ||
        name === 'items' ||
        (name === 'additionalItems' && Array.isArray(schema.items))
      ) {
        visitAssertions(value as JsonSchema, childPath);
      }
    }
  };
  if (observesRawInput) {
    // Explicit providers receive the entire raw schema and dictionary and can even observe
    // signed structural counts; the built-in generation projection does not sample them.
    data(source, '/schema');
    data(references, '/references');
  } else {
    visit(sampling, '/schema', true);
    if (usesReferences) {
      for (const [uri, schema] of preparedReferences) {
        // Boundary hints are applied only to the root (including its embedded
        // definitions), never to independently supplied reference documents.
        visit(schema, `/references/${pointer(uri)}`, false);
      }
    }
    if (assertionKeywords.size > 0) {
      visitAssertions(source, '/schema');
      if (usesReferences) {
        for (const uri of preparedReferences.keys()) {
          const schema = references[uri];
          if (schema !== undefined) {
            visitAssertions(schema, `/references/${pointer(uri)}`);
          }
        }
      }
    }
  }
  // Match the historical JSON key-order independence. Escaped paths and typed signs are
  // separate data, not in-band substitutes that could collide with a literal string.
  const order = ([a]: SignedZeroSlot, [b]: SignedZeroSlot) => (a < b ? -1 : a > b ? 1 : 0);
  slots.sort(order);
  hints.sort(order);
  return {
    fingerprint:
      slots.length === 0 ? legacy : `json-signed-zero-v1:${fingerprint({ legacy, slots })}`,
    hints,
  };
}

/** Find where the schema or one of its references uses a `$ref` that resolves to `target`. */
export function locateReference(
  target: string,
  documents: ReadonlyArray<readonly [reference: string | undefined, schema: unknown]>,
  resolver: UriResolver
): { readonly reference?: string; readonly schemaPath: string } | undefined {
  const resolve = (base: string, reference: string): string | undefined => {
    try {
      return normalizeId(resolver(base, reference));
    } catch {
      return undefined;
    }
  };
  const wanted = resolve('', target);
  for (const [reference, schema] of documents) {
    const visit = (node: unknown, base: string, path: string): string | undefined => {
      if (!node || typeof node !== 'object') {
        return undefined;
      }
      const record = node as Record<string, unknown>;
      const array = Array.isArray(node);
      const scope =
        !array && typeof record.$id === 'string'
          ? path === ''
            ? normalizeId(record.$id || base)
            : (resolve(base, record.$id) ?? base)
          : base;
      if (
        !array &&
        typeof record.$ref === 'string' &&
        wanted !== undefined &&
        resolve(scope, record.$ref) === wanted
      ) {
        return `${path}/$ref`;
      }
      for (const [key, child] of Object.entries(node)) {
        // Instance data can contain a "$ref" key without being a reference.
        const found =
          !array && dataKeywords.has(key)
            ? undefined
            : visit(child, scope, `${path}/${pointer(key)}`);
        if (found !== undefined) {
          return found;
        }
      }
      return undefined;
    };
    const schemaPath = visit(schema, reference ?? '', '');
    if (schemaPath !== undefined) {
      return reference === undefined ? { schemaPath } : { reference, schemaPath };
    }
  }
  return undefined;
}

/** Ajv accepts ref siblings in draft-07; explicitly retain the dialect's older semantics. */
export function draft7ValidationSchema(schema: JsonSchema): JsonSchema {
  if (typeof schema === 'boolean') {
    return schema;
  }
  const result: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(schema)) {
    if (schema.$ref !== undefined && !['$schema', '$id', '$ref', 'definitions'].includes(name)) {
      continue;
    }
    let next = value;
    if (maps.has(name) || name === 'dependencies') {
      const children: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(value as Record<string, JsonSchema | string[]>)) {
        Object.defineProperty(children, key, {
          value: Array.isArray(child) ? child : draft7ValidationSchema(child),
          enumerable: true,
        });
      }
      next = children;
    } else if (arrays.has(name) || (name === 'items' && Array.isArray(value))) {
      next = (value as JsonSchema[]).map(draft7ValidationSchema);
    } else if (singles.has(name) || name === 'items' || name === 'additionalItems') {
      next = draft7ValidationSchema(value as JsonSchema);
    }
    Object.defineProperty(result, name, { value: next, enumerable: true });
  }
  return result;
}
