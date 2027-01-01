// TODO/after-merge: rename_full addPathToReplacer addGetPathToReplacer
export { addPathToReplacer }
export type { Iterable }
export type { Path }

// https://stackoverflow.com/questions/61681176/json-stringify-replacer-how-to-get-full-path/63957172#63957172
// https://github.com/brillout/json-serializer/pull/27

type Path = (string | number)[]
type PathObject = { parent: PathObject | undefined; key: string; isArrayItem: boolean }
type Iterable = Record<string, unknown>
type Replacer = (this: Iterable, key: string, valueAfterNativeJsonStringify: unknown, getPath: () => Path) => unknown
/**
 * The `replacer()` callback of `JSON.stringify()` doesn't provide the path of the object property that is being stringified.
 *
 * `addPathToReplacer(replacer)` adds `getPath()` to the `replacer()` callback as last parameter.
 */
function addPathToReplacer(replacer: Replacer) {
  const pathObjects = new WeakMap<Iterable, PathObject>()
  return replacerForJsonStringify
  function replacerForJsonStringify(this: Iterable, key: string, valueAfterNativeJsonStringify: unknown) {
    const pathObject = { parent: pathObjects.get(this), key, isArrayItem: Array.isArray(this) }
    if (isIterable(valueAfterNativeJsonStringify)) pathObjects.set(valueAfterNativeJsonStringify, pathObject)
    return replacer.call(this, key, valueAfterNativeJsonStringify, () => getPath(pathObject))
  }
}
function getPath(pathObject: PathObject): Path {
  const path: Path = []
  for (let at: PathObject | undefined = pathObject; at; at = at.parent) {
    if (at.key === '') continue
    if (at.isArrayItem) path.push(parseInt(at.key, 10))
    else path.push(at.key)
  }
  return path.reverse()
}
function isIterable(value: unknown): value is Iterable {
  return value === Object(value)
}
