export { stringify }
export { isJsonSerializerError }
export type { Replacer }

import { types } from './types.js'
import { isReactElement } from './utils/isReactElement.js'
import { isCallable } from './utils/isCallable.js'
import { isObject } from './utils/isObject.js'
import { addGetPathToReplacer, type Iterable, type Path } from './utils/addGetPathToReplacer.js'

type Replacer = (
  this: Iterable,
  key: string,
  value: unknown,
  serializer: (value: unknown) => string,
) => { replacement: unknown; resolved?: boolean } | undefined

function stringify(
  value: unknown,
  {
    forbidReactElements,
    space,
    valueName,
    sortObjectKeys,
    replacer: replacerUserProvided,
    htmlScriptSafe = true,
  }: {
    forbidReactElements?: boolean
    space?: number
    valueName?: string
    sortObjectKeys?: boolean
    // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify#replacer
    // Used by Vike: https://github.com/vikejs/vike/blob/b4ba6b70e6bdc2e1f460c0d2e4c3faae5d0a733c/vike/node/plugin/plugins/importUserCode/v1-design/getConfigValuesSerialized.ts#L78
    replacer?: Replacer
    /**
     * Make the JSON safe to embed inside an HTML `<script>` — MUST ALSO BE USED for `<script type="application/json">`.
     *
     * Escape:
     * - `<` so that a value containing `</script>` can't break out of the `<script>` tag (XSS safety)
     * - `/` to prevent Google from crawling URLs inside JSON inlined in HTML
     *
     * See also:
     * - https://github.com/brillout/json-serializer/pull/19
     * - https://github.com/vikejs/vike/pull/2603
     *
     * @default true
     */
    htmlScriptSafe?:
      | boolean
      | {
          /**
           * Escape `<` so that a value containing `</script>` can't break out of the `<script>` tag (XSS safety).
           *
           * https://github.com/brillout/json-serializer/pull/19
           *
           * @default true
           */
          escapeScripts?: boolean
          /**
           * Escape `/` so that Google doesn't crawl URLs inside JSON inlined in HTML.
           *
           * https://github.com/vikejs/vike/pull/2603
           *
           * @default true
           */
          escapeURLs?: boolean
        }
  } = {},
): string {
  // The only error `JSON.stringify()` can throw is `TypeError "cyclic object value"`.
  // - https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify#exceptions
  // - This means we have total of 3 possible errors while serializing:
  //    - Cyclic references
  //    - Functions
  //    - React elements
  const serializer = (val: unknown) => JSON.stringify(val, addGetPathToReplacer(replacer), space)

  let serialized = serializer(value)
  // No `parse()` counterpart is needed: `\u003c` and `\/` are standard JSON escapes that `JSON.parse()` decodes back to `<` and `/`, so the round-trip stays transparent (only the serialized string changes).
  if (htmlScriptSafe) {
    // Escape `<` (XSS safety): https://github.com/brillout/json-serializer/pull/19
    if (htmlScriptSafe === true || htmlScriptSafe.escapeScripts !== false) {
      serialized = serialized.replaceAll('<', '\\u003c')
    }
    // Escape `/` (anti-crawl): https://github.com/vikejs/vike/pull/2603
    if (htmlScriptSafe === true || htmlScriptSafe.escapeURLs !== false) {
      serialized = serialized.replaceAll('/', '\\/')
    }
  }

  return serialized

  function replacer(this: Iterable, key: string, valueAfterNativeJsonStringify: unknown, getPath: () => Path) {
    const valueOriginal = this[key]
    let value = valueOriginal

    {
      const ret = replacerUserProvided?.call(this, key, valueOriginal, serializer)
      if (ret) {
        value = ret.replacement
        if (ret.resolved !== false) return value
      }
    }

    value = serializeBuiltInType(value, serializer)

    if (value === valueOriginal && valueAfterNativeJsonStringify !== valueOriginal) {
      // `valueOriginal` has a `toJSON()` method: use its result, like `JSON.stringify()` does
      // - Except when the original value is already handled
      value = valueAfterNativeJsonStringify
      // Allow `toJSON()` to return a supported built-in type, e.g. `toJSON() { return new Date() }`
      value = serializeBuiltInType(value, serializer)
    }

    if (forbidReactElements && isReactElement(value)) {
      throw genErr({
        value,
        valueType: 'React element',
        path: getPath(),
        rootValueName: valueName,
      })
    }

    if (isCallable(value)) {
      const functionName = value.name
      const path = getPath()
      throw genErr({
        value,
        valueType: 'function',
        path,
        rootValueName: valueName,
        problematicValueName: path.length === 0 ? functionName : undefined,
      })
    }

    if (sortObjectKeys && isObject(value)) {
      const copy: Record<string, unknown> = {}
      Object.keys(value)
        .sort()
        .forEach((key) => {
          copy[key] = (value as Record<string, unknown>)[key]
        })
      value = copy
    }

    return value
  }
}

function serializeBuiltInType(value: unknown, serializer: (value: unknown) => string): unknown {
  for (const { is, serialize } of types.slice().reverse()) {
    if (is(value) as any) return serialize(value, serializer)
  }
  return value
}

function genErr({
  value,
  valueType,
  path,
  rootValueName,
  problematicValueName,
}: {
  value: unknown
  valueType: ValueType
  path: Path
  rootValueName?: string
  problematicValueName?: string
}) {
  const subjectName = getSubjectName({ path, rootValueName, problematicValueName })
  const messageCore = `cannot serialize ${subjectName} because it's a ${valueType}` as const
  const err = new Error(`[@brillout/json-serializer](https://github.com/brillout/json-serializer) ${messageCore}.`)
  const pathString = getPathString(path, true)
  const errAddendum: ErrAddendum & { [stamp]: true } = {
    [stamp]: true,
    messageCore,
    value,
    path,
    pathString,
    subjectName,
  }
  Object.assign(err, errAddendum)
  return err
}
type ErrAddendum = {
  messageCore:
    | `cannot serialize ${string} because it's a function`
    | `cannot serialize ${string} because it's a React element`
  value: unknown
  path: Path
  pathString: string
  subjectName: string
}
const stamp = '_isJsonSerializerError'
function isJsonSerializerError(thing: unknown): thing is Error & ErrAddendum {
  return isObject(thing) && thing[stamp] === true
}
type ValueType = 'React element' | 'function'
function getSubjectName({
  path,
  rootValueName,
  problematicValueName,
}: {
  path: Path
  rootValueName?: string
  problematicValueName?: string
}) {
  const pathString = getPathString(path, !rootValueName)
  let subjectName: string
  if (!pathString) {
    subjectName = rootValueName || problematicValueName || 'value'
  } else {
    if (problematicValueName) {
      subjectName = problematicValueName + ' at '
    } else {
      subjectName = ''
    }
    subjectName = subjectName + (rootValueName || '') + pathString
  }
  return subjectName
}

function getPathString(path: Path, canBeFirstKey: boolean): string {
  const pathString = path
    .map((key, i) => {
      if (typeof key === 'number') {
        return `[${key}]`
      }
      if (i === 0 && canBeFirstKey && isKeyDotNotationCompatible(key)) {
        return key
      }
      return getPropAccessNotation(key)
    })
    .join('')
  return pathString
}
function getPropAccessNotation(key: unknown): `.${string}` | `[${string}]` {
  return typeof key === 'string' && isKeyDotNotationCompatible(key) ? `.${key}` : `[${JSON.stringify(key)}]`
}
function isKeyDotNotationCompatible(key: string): boolean {
  return /^[a-z0-9\$_]+$/i.test(key)
}
