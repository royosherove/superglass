import type { YamlMap, YamlValue } from '../yaml'

/** How a value of a factory folder's file is read: by its key, as keys with their values, or as a word. */

export const valueOf = (map: YamlMap | null | undefined, key: string): YamlValue | undefined => map?.entries.find((entry) => entry.key === key)?.value

export const mapOf = (value: YamlValue | undefined): YamlMap | undefined => (value?.kind === 'map' ? value : undefined)

/** A value as a word: a text that is not empty. */
export const wordOf = (value: YamlValue | undefined): string | undefined => (value?.kind === 'text' && value.text !== '' ? value.text : undefined)
