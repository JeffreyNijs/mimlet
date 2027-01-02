import { createHash } from 'node:crypto';
import type { Type } from 'avsc';
import type avro from 'avsc';
import { record, union } from './values.js';

// A tagged path distinguishes native type edges from individual default-value positions.
// JSON's string escaping preserves map keys and qualified union names without delimiters.
type Step =
  | readonly ['field', string]
  | readonly ['union-type', string]
  | readonly ['array-type']
  | readonly ['map-type']
  | readonly ['default']
  | readonly ['union-value', string]
  | readonly ['array-item', number]
  | readonly ['map-value', string];
type NumericDefault = readonly [string, 'int' | 'float' | 'double', '+0' | '-0'];
const domain = 'avro-sha256-numeric-defaults-v1';

/** Preserve legacy hashes unless a reachable native numeric default exposes signed zero. */
export function avroFingerprint(source: unknown, root: Type): string {
  const legacy = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  const slots: NumericDefault[] = [];
  const seen = new Set<Type>();
  const path: Step[] = [];
  const at = (step: Step, visit: () => void): void => {
    path.push(step);
    visit();
    path.pop();
  };
  const visitValue = (type: Type, value: unknown): void => {
    const kind = type.typeName;
    if (kind === 'int' || kind === 'float' || kind === 'double') {
      if (typeof value === 'number' && value === 0) {
        slots.push([JSON.stringify(path), kind, Object.is(value, -0) ? '-0' : '+0']);
      }
      return;
    }
    if (record(type)) {
      const data = value as Record<string, unknown>;
      for (const field of type.fields) {
        if (Object.hasOwn(data, field.name)) {
          at(['field', field.name], () => visitValue(field.type, data[field.name]));
        }
      }
      return;
    }
    if (union(type)) {
      if (value !== null) {
        const data = value as Record<string, unknown>;
        const branch = type.types.find(
          (member) => member.branchName !== undefined && Object.hasOwn(data, member.branchName)
        );
        if (branch?.branchName !== undefined) {
          const name = branch.branchName;
          at(['union-value', name], () => visitValue(branch, data[name]));
        }
      }
      return;
    }
    if (kind === 'array') {
      const itemType = (type as avro.types.ArrayType).itemsType as Type;
      (value as unknown[]).forEach((item, index) => {
        at(['array-item', index], () => visitValue(itemType, item));
      });
    } else if (kind === 'map') {
      const valueType = (type as avro.types.MapType).valuesType as Type;
      const data = value as Record<string, unknown>;
      for (const key of Object.keys(data).sort()) {
        at(['map-value', key], () => visitValue(valueType, data[key]));
      }
    }
    // bigint longs, bytes/fixed buffers and other native primitives cannot expose numeric signed zero.
  };
  const visitType = (type: Type): void => {
    if (seen.has(type)) {
      return;
    }
    seen.add(type);
    if (record(type)) {
      for (const field of type.fields) {
        at(['field', field.name], () => {
          const value: unknown = field.defaultValue();
          if (value !== undefined) {
            at(['default'], () => visitValue(field.type, value));
          }
          visitType(field.type);
        });
      }
    } else if (union(type)) {
      for (const branch of type.types) {
        at(['union-type', branch.branchName ?? branch.typeName], () => visitType(branch));
      }
    } else if (type.typeName === 'array') {
      at(['array-type'], () => visitType((type as avro.types.ArrayType).itemsType as Type));
    } else if (type.typeName === 'map') {
      at(['map-type'], () => visitType((type as avro.types.MapType).valuesType as Type));
    }
  };
  visitType(root);
  if (!slots.length) {
    return legacy;
  }
  // Sort escaped paths by code units, not locale or the traversal order of native map values.
  slots.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Invalidate both signs from the old JSON.stringify domain; a historical zero hash is ambiguous.
  return `${domain}:${createHash('sha256')
    .update(JSON.stringify([domain, legacy, slots]))
    .digest('hex')}`;
}
