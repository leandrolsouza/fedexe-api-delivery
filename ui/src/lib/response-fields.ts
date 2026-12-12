import { javascriptLanguage } from '@codemirror/lang-javascript';

export const jsonExpression = javascriptLanguage.configure({ top: 'SingleExpression' });

function segment(key: string) {
  return '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
}

// Resolve a click using the displayed document, including duplicate values and escaped keys.
export function pointerAt(text: string, position: number) {
  let node = jsonExpression.parser.parse(text).resolveInner(position, 1);
  const parts: string[] = [];
  while (node.parent) {
    const parent = node.parent;
    if (node.type.isError) return undefined;
    if (parent.name === 'Property') {
      const key = parent.firstChild;
      if (!key || key.name !== 'String') return undefined;
      parts.unshift(segment(JSON.parse(text.slice(key.from, key.to))));
    }
    if (parent.name === 'ArrayExpression') {
      if (['[', ']', ','].includes(node.name)) return undefined;
      let index = 0;
      for (let sibling = node.prevSibling; sibling; sibling = sibling.prevSibling)
        if (sibling.name === ',') index++;
      parts.unshift('/' + index);
    }
    node = parent;
  }
  return parts.join('');
}

export type ResponseField = {
  path: string;
  name: string;
  value: string | number | boolean | null;
  sensitive: boolean;
};

export function sensitiveField(name: string) {
  return /token|password|passwd|secret|authorization|cookie|api[-_]?key|private[-_]?key|credential/i.test(
    name,
  );
}

export function responseFields(text: string): ResponseField[] {
  const fields: ResponseField[] = [];
  let size = 0;
  function visit(value: unknown, path: string, name: string, sensitive: boolean, depth: number) {
    size += path.length;
    if (depth > 128 || size > 4_000_000) throw new RangeError();
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      typeof value === 'number'
    ) {
      // A rounded number would produce a misleading assertion or variable.
      if (
        typeof value === 'number' &&
        (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      )
        return;
      fields.push({
        path,
        name: name.replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_') || 'value',
        value,
        sensitive,
      });
    } else if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        visit(
          child,
          path + segment(key),
          Array.isArray(value) ? name + '_' + key : key,
          sensitive || sensitiveField(key),
          depth + 1,
        );
      }
    }
  }
  try {
    visit(JSON.parse(text), '', 'value', false, 0);
    return fields;
  } catch {
    return [];
  }
}
