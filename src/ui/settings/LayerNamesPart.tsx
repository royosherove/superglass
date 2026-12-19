import { chooseLayerNames, LAYER_NAMES_ON_LINE, layerNamesAtDefault, layerNamesShown, onLayerNamesChange, resetLayerNames, useLayerNamesShown } from './layerNameChoices'
import { LayerNamesSample } from './LayerNamesSample'
import type { SettingsPart } from './part'
import { ShownSwitch } from './ShownSwitch'

/** The part's heading in Settings, which names the switch beside it. */
const LAYER_NAMES_TITLE = 'Layer names when sheets are hidden'

/** What stands beside the heading: the switch that keeps the names of the layers on the stage while the sheets are hidden. */
function LayerNamesShown() {
  return <ShownSwitch of={LAYER_NAMES_TITLE} shown={useLayerNamesShown()} onChange={chooseLayerNames} />
}

/** Under the heading's line: a small picture of two hidden sheets, with their names as the switch stands. */
function NamesKept() {
  return <LayerNamesSample shown={useLayerNamesShown()} />
}

/** The part "Layer names when sheets are hidden" of Settings: one line, its heading and its switch, and under it a small picture of what the switch does. */
export const LAYER_NAMES_PART: SettingsPart = {
  id: 'layerNames',
  title: LAYER_NAMES_TITLE,
  Beside: LayerNamesShown,
  Body: NamesKept,
  preview: 'picture',
  closedSays: () => [{ words: LAYER_NAMES_ON_LINE[layerNamesShown()], usual: layerNamesAtDefault() }],
  atDefaults: layerNamesAtDefault,
  reset: resetLayerNames,
  onChange: onLayerNamesChange,
}
