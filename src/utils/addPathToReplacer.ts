export { addPathToReplacer }
export type { Iterable }
export type { Path }

// https://stackoverflow.com/questions/61681176/json-stringify-replacer-how-to-get-full-path/63957172#63957172

type Path = (string | number)[]
type Iterable = Record<string, unknown>
type Replacer = (this: Iterable, key: string, valueAfterNativeJsonStringify: unknown, getPath: () => Path) => unknown
type Place = { parent: Place | undefined; key: string; isArrayItem: boolean }
/**
 * The `replacer()` callback of `JSON.stringify()` doesn't provide the path of the object property that is being stringified.
 *
 * `addPathToReplacer(replacer)` adds `getPath()` to the `replacer()` callback as last parameter: building the path for each value is slow for deeply nested values.
 */
function addPathToReplacer(replacer: Replacer) {
  const places = new WeakMap<Iterable, Place>()
  return replacerForJsonStringify
  function replacerForJsonStringify(this: Iterable, key: string, valueAfterNativeJsonStringify: unknown) {
    const place = { parent: places.get(this), key, isArrayItem: Array.isArray(this) }
    if (isIterable(valueAfterNativeJsonStringify)) places.set(valueAfterNativeJsonStringify, place)
    return replacer.call(this, key, valueAfterNativeJsonStringify, () => getPath(place))
  }
}
function getPath(place: Place): Path {
  const path: Path = []
  for (let at: Place | undefined = place; at; at = at.parent) {
    if (at.key === '') continue
    if (at.isArrayItem) path.push(parseInt(at.key, 10))
    else path.push(at.key)
  }
  return path.reverse()
}
function isIterable(value: unknown): value is Iterable {
  return value === Object(value)
}
