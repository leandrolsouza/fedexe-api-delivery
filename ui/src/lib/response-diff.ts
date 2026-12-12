import type { HttpResponse } from './models';

export type Snapshot = Pick<HttpResponse, 'preview' | 'truncated' | 'status' | 'duration_ms'> & {
  environment?: string;
};

export type EditorResponse = HttpResponse & {
  environment?: string;
  previous?: Snapshot;
  pinned?: Snapshot;
  ignored: string[];
};

// Never retain the native file handle, headers or a chain of older responses.
export function snapshot({
  preview,
  truncated,
  status,
  duration_ms,
  environment,
}: EditorResponse): Snapshot {
  return { preview, truncated, status, duration_ms, environment };
}

export function nextResponse(
  current: EditorResponse | undefined,
  response: HttpResponse,
  environment?: string,
): EditorResponse {
  return {
    ...response,
    environment,
    previous: current && snapshot(current),
    pinned: current?.pinned,
    ignored: current?.ignored ?? [],
  };
}

export type Difference = {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before?: string;
  after?: string;
};

// Work in Unicode code points. Bound the LCS matrix for very long strings.
export function changedText(left: string, right: string) {
  const a = Array.from(left),
    b = Array.from(right);
  let start = 0,
    end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const m = a.length - start - end,
    n = b.length - start - end;
  const prefix = a.slice(0, start).join('');
  const suffix = a.slice(a.length - end).join('');
  const before = [{ text: prefix, changed: false }],
    after = [{ text: prefix, changed: false }];
  function append(chunks: typeof before, text: string, changed: boolean) {
    if (chunks.at(-1)!.changed !== changed) chunks.push({ text: '', changed });
    chunks.at(-1)!.text += text;
  }
  if (!n || !m || m * n > 65536) {
    append(before, a.slice(start, a.length - end).join(''), true);
    append(after, b.slice(start, b.length - end).join(''), true);
  } else {
    const table = new Uint32Array((m + 1) * (n + 1));
    const at = (i: number, j: number) => i * (n + 1) + j;
    for (let i = m - 1; i >= 0; i--)
      for (let j = n - 1; j >= 0; j--)
        table[at(i, j)] =
          a[start + i] === b[start + j]
            ? 1 + table[at(i + 1, j + 1)]
            : Math.max(table[at(i + 1, j)], table[at(i, j + 1)]);
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (i < m && j < n && a[start + i] === b[start + j]) {
        append(before, a[start + i++], false);
        append(after, b[start + j++], false);
      } else if (j === n || (i < m && table[at(i + 1, j)] >= table[at(i, j + 1)])) {
        append(before, a[start + i++], true);
      } else append(after, b[start + j++], true);
    }
  }
  append(before, suffix, false);
  append(after, suffix, false);
  return { before, after };
}

type Result =
  { rows: Difference[]; limited: boolean } | { error: 'invalid' | 'truncated' | 'complex' };

// Preserve large API identifiers instead of rounding them to the same JS number.
const json = JSON as JSON & {
  rawJSON?: (source: string) => object;
  isRawJSON?: (value: unknown) => boolean;
};

function parse(text: string): unknown {
  return JSON.parse(text, (_key: string, value: unknown, context?: { source?: string }) => {
    if (
      typeof value !== 'number' ||
      (Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)))
    )
      return value;
    if (!context?.source || !json.rawJSON) throw new RangeError();
    return json.rawJSON(context.source);
  });
}

function container(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !json.isRawJSON?.(value);
}

export function compareJson(base: Snapshot, current: Snapshot): Result {
  if (base.truncated || current.truncated) return { error: 'truncated' };
  const rows: Difference[] = [];
  let limited = false;
  let pathSize = 0;
  function visit(before: unknown, after: unknown, path: string, depth: number) {
    if (before === after || limited) return;
    if (depth > 128) throw new RangeError();
    if (container(before) && container(after) && Array.isArray(before) === Array.isArray(after)) {
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const child = path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
        pathSize += child.length;
        if (pathSize > 4_000_000) throw new RangeError();
        visit(
          Object.hasOwn(before, key) ? before[key] : undefined,
          Object.hasOwn(after, key) ? after[key] : undefined,
          child,
          depth + 1,
        );
        if (limited) break;
      }
      return;
    }
    if (rows.length >= 1000) {
      limited = true;
      return;
    }
    const left = JSON.stringify(before);
    const right = JSON.stringify(after);
    if (left === right) return;
    rows.push({
      path,
      kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
      before: left,
      after: right,
    });
  }
  try {
    visit(parse(base.preview), parse(current.preview), '', 0);
    return { rows, limited };
  } catch (error) {
    return { error: error instanceof SyntaxError ? 'invalid' : 'complex' };
  }
}
