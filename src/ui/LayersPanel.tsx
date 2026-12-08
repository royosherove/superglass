import { IconButton, Section } from './kit'
import { AddLayerAboveIcon, AddLayerBelowIcon } from './layers/icons'
import { LayerList } from './layers/LayerList'
import { addLayer } from './layers/layerOps'
import { LayersFooter } from './layers/LayersFooter'
import { chordOf, useRegistryVersion } from './rail/run'
import './layers/layers.css'

/**
 * The layers panel, at the top of the side column: add layers above and below, pick the one to work on,
 * rename, recolour, hide, lock and reorder them, bring some of them into focus, and set how the stack is shown.
 * It takes the height it needs up to roughly half of the column; beyond that the list scrolls.
 *
 * `headed`: a head over the panel says "Layers" already (the sheet of the simple UI). The panel then draws no
 * title row of its own, which would say the word a second time directly under it, and its two buttons end the
 * first row of the list; the title stays in the page as the panel's name for speech (./layers/layers.css).
 */
export function LayersPanel({ headed = false }: { headed?: boolean }) {
  // Shortcuts in the tooltips come from the registry: follow it when commands are registered late.
  useRegistryVersion()
  const add = (
    <>
      <IconButton
        size="sm"
        icon={<AddLayerAboveIcon />}
        label="Add layer above"
        shortcut={chordOf('layer.addAbove')}
        data-layers="add-above"
        onClick={() => addLayer('above')}
      />
      <IconButton
        size="sm"
        icon={<AddLayerBelowIcon />}
        label="Add layer below"
        shortcut={chordOf('layer.addBelow')}
        data-layers="add-below"
        onClick={() => addLayer('below')}
      />
    </>
  )
  return (
    <Section
      className={headed ? 'layers layers--headed' : 'layers'}
      title="Layers"
      // The title of a panel, beside the properties panel's: the settings of the 3D view come under it.
      level={2}
      actions={headed ? undefined : add}
    >
      <LayerList rowEnd={headed ? add : undefined} />
      <LayersFooter />
    </Section>
  )
}
