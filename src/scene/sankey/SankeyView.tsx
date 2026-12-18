import { sankeysOf } from '../../model/sankey'
import { useDoc } from '../../store/docStore'
import { BandPicked } from './BandPicked'
import { SankeyBandsView } from './SankeyBandsView'
import { SankeyLabels } from './SankeyLabels'

/**
 * The one mount of the Sankeys of the open drawing on the stage: for each Sankey its bands (./SankeyBandsView.tsx)
 * and the words beside its bars (./SankeyLabels.tsx), and once for all of them the marks of the selected bands
 * (./BandPicked.tsx). Its bars are shapes and are drawn as shapes. A drawing with no Sankey mounts nothing.
 */
export function SankeyView() {
  const doc = useDoc((s) => s.doc)
  const sankeys = sankeysOf(doc)
  if (sankeys.length === 0) return null
  return (
    <group name="sankeys">
      {sankeys.map((sankey) => (
        <SankeyBandsView key={sankey.id} id={sankey.id} />
      ))}
      {sankeys.map((sankey) => (
        <SankeyLabels key={sankey.id} id={sankey.id} />
      ))}
      <BandPicked />
    </group>
  )
}
