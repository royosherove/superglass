import type { ExamplesTab } from '../../samples/browser/catalog'
import { Tabs } from '../kit'
import './patterns.css'
import { questionKeys } from './keys'
import { PATTERNS, useGallery } from './store'
import { PATTERNS_TAB, TABS_LABEL } from './words'

/**
 * The strip at the head of the Examples dialog's body: the examples' tabs ("Start here", then one for each kind
 * of example) and Patterns at its right end. One Tab stop; Left and Right change the tab and go round.
 */
export function GalleryTabs({ examples }: { examples: readonly ExamplesTab[] }) {
  const tab = useGallery((s) => s.tab)
  const show = useGallery((s) => s.show)
  const asking = useGallery((s) => s.asked !== null)
  const tabs = [...examples.map(({ id, name }) => ({ value: id, label: name })), { value: PATTERNS, label: PATTERNS_TAB }]
  return (
    <div className="pt-tabs" {...(asking ? questionKeys : undefined)}>
      <Tabs aria-label={TABS_LABEL} value={tab} tabs={tabs} onChange={show} />
    </div>
  )
}
