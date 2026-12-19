/** An object of a stranger's JSON: nothing is known of its keys. */
export type Stranger = Readonly<Record<string, unknown>>

/** Whether a value is an object that is no list. */
export const isObject = (value: unknown): value is Stranger => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The value under an OWN key of an object. What every object inherits is never read, so a key that is named as one of those gives nothing. */
export const own = (object: unknown, key: string): unknown => (isObject(object) && Object.hasOwn(object, key) ? object[key] : undefined)

/** The value at the end of a path of own keys. */
export const under = (object: unknown, ...keys: string[]): unknown => keys.reduce<unknown>(own, object)

/** A number of a file, or NaN where the value is none. A number too large to hold is read as an infinite one. */
export const numberOf = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN)

/** A text of a file, or the empty text where the value is none. */
export const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** A list of a file, or the empty list where the value is none. */
export const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

/** The keys that Gliffy writes of an object of a stage. */
const OF_GLIFFY: ReadonlySet<string> = new Set(['x', 'y', 'width', 'height', 'rotation', 'id', 'uid', 'order', 'lockAspectRatio', 'lockShape', 'graphic', 'children', 'constraints', 'linkMap', 'hidden', 'layerId'])

/** Whether an object says something under a key that is none of Gliffy's: a detail of the file's own, of which no word is read. */
export const saysMore = (object: Stranger): boolean => Object.keys(object).some((key) => !OF_GLIFFY.has(key))
