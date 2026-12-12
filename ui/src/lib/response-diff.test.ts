import { expect, it } from 'vitest';
import { changedText, compareJson, nextResponse, snapshot } from './response-diff';

it('destaca múltiplas mudanças sem dividir emojis ou omitir trechos iguais', () => {
  const left = 'Olá 🟢 Maria, pedido 21';
  const right = 'Olá 🔴 Maria, pedido 22';
  const { before, after } = changedText(left, right);
  expect(before.map((c) => c.text).join('')).toBe(left);
  expect(after.map((c) => c.text).join('')).toBe(right);
  expect(before.filter((c) => c.changed).map((c) => c.text)).toEqual(['🟢', '1']);
  expect(after.filter((c) => c.changed).map((c) => c.text)).toEqual(['🔴', '2']);
});

it('reconstrói inserções, exclusões e valores longos', () => {
  for (const [a, b] of [
    ['', 'abc'],
    ['xyz', 'x'],
    ['aa', 'aa'],
    ['a'.repeat(9000), 'b'.repeat(9000)],
  ]) {
    const { before, after } = changedText(a, b);
    expect(before.map((c) => c.text).join('')).toBe(a);
    expect(after.map((c) => c.text).join('')).toBe(b);
  }
});

function response(preview: string) {
  return {
    preview,
    truncated: false,
    headers: [],
    status: 200,
    duration_ms: 12,
    body_id: 'temporary',
  };
}

it('compara objetos por chave e arrays por posição, preservando tipos e campos ausentes', () => {
  expect(
    compareJson(response('{"a": [1,2], "b":null}'), response('{"b": null,"a":[1.0,2]}')),
  ).toEqual({ rows: [], limited: false });
  expect(compareJson(response('{"a":[1,2],"b":null}'), response('{"a":["1",2,false]}'))).toEqual({
    limited: false,
    rows: [
      { path: '/a/0', kind: 'changed', before: '1', after: '"1"' },
      { path: '/a/2', kind: 'added', after: 'false' },
      { path: '/b', kind: 'removed', before: 'null' },
    ],
  });
});

it('escapa JSON Pointer, aceita propriedades especiais e compara a raiz', () => {
  expect(compareJson(response('{}'), response('{"a/b~":1,"__proto__":2}'))).toMatchObject({
    rows: [
      { path: '/a~1b~0', kind: 'added' },
      { path: '/__proto__', kind: 'added' },
    ],
  });
  expect(compareJson(response('[]'), response('{}'))).toMatchObject({
    rows: [{ path: '', kind: 'changed', before: '[]', after: '{}' }],
  });
});

it('não compara prévias incompletas, inválidas ou profundas demais', () => {
  const valid = response('{}');
  expect(compareJson(valid, { ...valid, truncated: true })).toEqual({ error: 'truncated' });
  expect(compareJson(response('not json'), valid)).toEqual({ error: 'invalid' });
  const deep = response('['.repeat(140) + '0' + ']'.repeat(140));
  expect(compareJson(deep, deep)).toEqual({ error: 'complex' });
});

it('distingue identificadores grandes sem arredondamento', () => {
  const first = response('{"id":9007199254740992}');
  expect(compareJson(first, first)).toEqual({ rows: [], limited: false });
  expect(compareJson(first, response('{"id":9007199254740993}'))).toMatchObject({
    rows: [{ path: '/id', before: '9007199254740992', after: '9007199254740993' }],
  });
});

it('limita diferenças sem apresentar uma lista parcial como completa', () => {
  const result = compareJson(response('[]'), response(JSON.stringify(Array(1001).fill(0))));
  expect(result).toMatchObject({ limited: true });
  expect('rows' in result && result.rows.length).toBe(1000);
});

it('retém só a prévia anterior e a referência fixa sem arquivos nem cabeçalhos', () => {
  const first = nextResponse(undefined, response('1'), 'Local');
  const second = nextResponse(
    { ...first, pinned: snapshot(first), ignored: ['/date'] },
    response('2'),
    'QA',
  );
  const third = nextResponse(second, response('3'), 'QA');
  expect(third.previous).toEqual({
    preview: '2',
    environment: 'QA',
    truncated: false,
    status: 200,
    duration_ms: 12,
  });
  expect(third.pinned).toEqual(snapshot(first));
  expect(third.ignored).toEqual(['/date']);
  expect(nextResponse(undefined, response('4')).previous).toBeUndefined();
});
