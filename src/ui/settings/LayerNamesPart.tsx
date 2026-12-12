import { chooseLayerNames, layerNamesAtDefault, onLayerNamesChange, resetLayerNames, useLayerNamesShown } from './layerNameChoices'
import type { SettingsPart } from './part'
import { ShownSwitch } from './ShownSwitch'

/** The part's heading in Settings, which names the switch beside it. */
const LAYER_NAMES_TITLE = 'Layer names when sheets are hidden'

/** What stands beside the heading: the switch that keeps the names of the layers on the stage while the sheets are hidden. */
function LayerNamesShown() {
  return <ShownSwitch of={LAYER_NAMES_TITLE} shown={useLayerNamesShown()} onChange={chooseLayerNames} />
}

/** Nothing stands under the heading's line: the switch is the whole of the part. */
function NoRows() {
  return null
}

/** The part "Layer names when sheets are hidden" of Settings: one line, its heading and its switch. */
export const LAYER_NAMES_PART: SettingsPart = {
  id: 'layerNames',
  title: LAYER_NAMES_TITLE,
  Beside: LayerNamesShown,
  Body: NoRows,
  atDefaults: layerNamesAtDefault,
  reset: resetLayerNames,
  onChange: onLayerNamesChange,
}
