import { Tabs } from '../kit'
import { questionKeys } from './keys'
import { useGallery } from './store'
import type { GalleryTab } from './store'
import { TAB_NAMES, TABS_LABEL } from './words'

const TABS: Array<{ value: GalleryTab; label: string }> = [
  { value: 'examples', label: TAB_NAMES.examples },
  { value: 'patterns', label: TAB_NAMES.patterns },
]

/** The strip at the head of the Examples dialog's body: Examples, Patterns. One Tab stop; Left and Right change the tab. */
export function GalleryTabs() {
  const tab = useGallery((s) => s.tab)
  const show = useGallery((s) => s.show)
  const asking = useGallery((s) => s.asked !== null)
  return (
    <div className="pt-tabs" {...(asking ? questionKeys : undefined)}>
      <Tabs aria-label={TABS_LABEL} value={tab} tabs={TABS} onChange={show} />
    </div>
  )
}
