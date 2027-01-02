import { parse } from '../src/parse'
import { stringify } from '../src/stringify'
import { describe, it } from 'vitest'
import assert from 'assert'

describe('types', () => {
  it('undefined', () => {
    assert(parse(stringify(undefined)) === undefined)
    assert(parse(stringify({ prop: undefined })).prop === undefined)
    assert('prop' in parse(stringify({ prop: undefined })))
  })
  it('Date', () => {
    const now = new Date()
    assert(parse(stringify(now)).getTime() === now.getTime())
    assert(parse(stringify({ now })).now.getTime() === now.getTime())
  })
  it('NaN', () => {
    assert(isNaN(parse(stringify(NaN))))
    assert(isNaN(parse(stringify({ is: { nan: NaN } })).is.nan))
  })
  it('Infinity', () => {
    assert(parse(stringify(Infinity)) === Infinity)
    assert(parse(stringify({ sideProp: 42, is: { inf: Infinity } })).is.inf === Infinity)
  })
  it('Negative Infinity', () => {
    assert(parse(stringify(-Infinity)) === -Infinity)
    assert(parse(stringify({ sideProp: 42, is: { inf: -Infinity } })).is.inf === -Infinity)
  })
  it('RegExp', () => {
    const regex = /^\d+$/
    const regex_copy = parse(stringify(regex))
    assert(regex.test('42') === true)
    assert(regex_copy.test('42') === true)
    assert(regex.test('a') === false)
    assert(regex_copy.test('a') === false)
  })
  it('Set', () => {
    const s1 = new Set([42, '7', 42])
    const s2 = parse(stringify(s1))
    const s1_values = Array.from(s1.values())
    const s2_values = Array.from(s2.values())
    assert(s1_values[0] === s2_values[0])
    assert(s1_values[1] === s2_values[1])
    assert(s1_values.length === s2_values.length)
    assert(s1.has(42) === true)
    assert(s2.has(42) === true)
    assert(s1.has('7') === true)
    assert(s2.has('7') === true)
  })
  it('Uint8Array', () => {
    for (const bytes of [new Uint8Array([0, 128, 255]), new Uint8Array(), new Uint8Array(200000).fill(0xc3)]) {
      const copy = parse(stringify(bytes))
      assert(copy instanceof Uint8Array)
      assert.deepStrictEqual(copy, bytes)
    }
    // Every base64url character and padding length, through both the native and the fallback conversion
    const all = new Uint8Array(256).map((_, i) => i)
    for (let n = 0; n <= 6; n++) {
      for (const native of [true, false]) {
        const { toBase64 } = Uint8Array.prototype
        const { fromBase64 } = Uint8Array
        if (!native) {
          delete Uint8Array.prototype.toBase64
          delete Uint8Array.fromBase64
        }
        try {
          const bytes = all.subarray(0, 250 + n)
          const serialized = stringify(bytes)
          assert(!serialized.includes('/') && !serialized.includes('='))
          assert.deepStrictEqual(parse(serialized), bytes.slice())
        } finally {
          if (toBase64) Uint8Array.prototype.toBase64 = toBase64
          if (fromBase64) Uint8Array.fromBase64 = fromBase64
        }
      }
    }
    const copy = parse(stringify({ bytes: new Uint8Array([60, 47, 115]) }))
    assert.deepStrictEqual(copy.bytes, new Uint8Array([60, 47, 115]))
  })
  it('Map', () => {
    const m1 = new Map([[{ a: undefined }, [null, undefined, 42]]])
    const m2 = parse(stringify(m1))
    const m1_entries = Array.from(m1.entries())
    const m2_entries = Array.from(m2.entries())
    assert(m1_entries[0][0].a === undefined)
    assert(m2_entries[0][0].a === undefined)
    assert(m1_entries[0][1][2] === 42)
    assert(m2_entries[0][1][2] === 42)
    assert(m1_entries.length === m2_entries.length)
  })
  it('BigInt', () => {
    assert(parse(stringify(BigInt('42'))) === BigInt('42'))
  })
  it('URL', () => {
    for (const href of [
      'https://user:pw@example.org:8080/a%20b?q=1&q=2#</script>',
      'mailto:a@example.org',
      'data:,!a',
    ]) {
      const url = new URL(href)
      const copy = parse(stringify(url))
      assert(copy instanceof URL)
      assert(copy.href === url.href)
      const nested = parse(stringify({ urls: new Map([[url, [url]]]) })).urls
      const [[key, [val]]] = Array.from(nested.entries())
      assert(key instanceof URL && key.href === url.href)
      assert(val instanceof URL && val.href === url.href)
    }
    assert(stringify(new URL('https://example.org/a'), { htmlScriptSafe: false }) === '"!URL:https://example.org/a"')
    // Strings aren't mistaken for a `URL`
    for (const str of ['https://example.org/', '!URL:https://example.org/']) {
      assert(parse(stringify(str)) === str)
    }
  })
  it('URLSearchParams', () => {
    for (const entries of [
      [],
      // Repeated keys, in order
      [
        ['tag', 'a'],
        ['q', 'b'],
        ['tag', 'c'],
      ],
      // Special characters
      [
        ['?a&b=c', '1+1 = 2 & 50%'],
        ['', ''],
        ['é', '</script>'],
      ],
    ]) {
      const copy = parse(stringify({ params: new URLSearchParams(entries) })).params
      assert(copy instanceof URLSearchParams)
      assert.deepStrictEqual(Array.from(copy), entries)
    }
    assert(stringify(new URLSearchParams('?a=1&b=2')) === '"!URLSearchParams:a=1&b=2"')
    // Strings aren't mistaken for a `URLSearchParams`
    assert(parse(stringify('!URLSearchParams:a=1')) === '!URLSearchParams:a=1')
  })
})
