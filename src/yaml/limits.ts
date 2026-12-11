/**
 * How much of a YAML text is read. A text may come from somebody else, so everything has a bound: a text that is
 * past one is refused, never read in part.
 */
export interface YamlLimits {
  /** Units of the text. */
  letters: number
  lines: number
  /** Mappings and lists inside one another. */
  depth: number
  /** Mappings, lists and texts together. */
  values: number
}

export const YAML_LIMITS: YamlLimits = {
  letters: 256 * 1024,
  lines: 20_000,
  depth: 32,
  values: 100_000,
}
