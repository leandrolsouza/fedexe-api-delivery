import { expect, it } from 'vitest';
import { pointerAt, responseFields, sensitiveField } from './response-fields';
import { jsonPointer } from './response-tests';

it('resolves keys, repeated values and array positions in raw and formatted JSON', () => {
  const data = {
    items: [{ id: 42 }, { id: 42, 'a/b~': 'hello', active: false, price: -12.5 }],
    nested: [[true, null]],
  };
  for (const text of [JSON.stringify(data), JSON.stringify(data, null, 2)]) {
    expect(pointerAt(text, text.lastIndexOf('"id"') + 1)).toBe('/items/1/id');
    expect(pointerAt(text, text.lastIndexOf('42'))).toBe('/items/1/id');
    expect(pointerAt(text, text.indexOf('hello'))).toBe('/items/1/a~1b~0');
    expect(pointerAt(text, text.indexOf('false'))).toBe('/items/1/active');
    expect(pointerAt(text, text.indexOf('12.5'))).toBe('/items/1/price');
    expect(pointerAt(text, text.indexOf('null'))).toBe('/nested/0/1');
    for (const field of responseFields(text))
      expect(jsonPointer(data, field.path)).toEqual(field.value);
  }
});

it('keeps JSON types, root scalars, empty strings and special property names', () => {
  expect(responseFields('null')).toMatchObject([{ path: '', value: null }]);
  expect(responseFields('{"":false,"__proto__":0,"a/b":""}')).toMatchObject([
    { path: '/', value: false },
    { path: '/__proto__', value: 0 },
    { path: '/a~1b', value: '' },
  ]);
  expect(responseFields('{"incomplete":')).toEqual([]);
  expect(responseFields('[9007199254740993,1e999,4]')).toMatchObject([{ path: '/2', value: 4 }]);
});

it('protects nested credentials and suggests usable names for array entries', () => {
  const fields = responseFields(
    '{"access_token":"abc","credentials":{"code":"123"},"user ids":[123]}',
  );
  expect(fields).toMatchObject([
    { sensitive: true },
    { sensitive: true },
    { sensitive: false, name: 'user_ids_0' },
  ]);
  expect(sensitiveField('apiKey')).toBe(true);
  expect(sensitiveField('client_secret')).toBe(true);
});
