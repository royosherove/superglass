/**
 * The app's own reader of YAML: a counted part of the language, read within bounds, and the sentences of what
 * it refuses. Pure: whoever has a text hands it over.
 */
export { YAML_LIMITS } from './limits'
export type { YamlLimits } from './limits'
export { readYaml } from './read'
export type { YamlEntry, YamlFault, YamlForm, YamlList, YamlMap, YamlRead, YamlRefused, YamlText, YamlValue } from './read'
export { yamlRefusedSaid } from './words'
