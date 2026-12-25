/**
 * The app's own reader of YAML: a counted part of the language, read within bounds, and the sentences of what
 * it refuses. Pure: whoever has a text hands it over.
 */
export { YAML_LIMITS } from './limits'
export type { YamlLimits } from './limits'
export { patchYaml } from './patch'
export type { YamlChange, YamlPatched, YamlPatchRefused, YamlStep } from './patch'
export { printYaml } from './printYaml'
export type { YamlBare, YamlItem, YamlKeys, YamlPrintable, YamlPrinted, YamlPrintRefused } from './printYaml'
export { readYaml } from './read'
export type { YamlEntry, YamlFault, YamlForm, YamlList, YamlMap, YamlRead, YamlRefused, YamlText, YamlValue } from './read'
export { yamlRefusedSaid } from './words'
