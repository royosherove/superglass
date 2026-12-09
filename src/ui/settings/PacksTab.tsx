import { useId } from 'react'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { SHIPPED_PACKS } from '../../model/defaults'
import { Fold } from './Fold'
import { COMES_WITH, folderSays, ICON_SETS, shapesInPacks, shapesSay } from './packsWords'
import { PACKS_TAB } from './tabs'
import { TAB_PACKS } from './words'

/** The packs that come with the app and hold a shape: a pack that brings an icon set alone holds none. */
const PACKS_OF_SHAPES = SHIPPED_PACKS.filter((pack) => pack.shapes.length > 0)

interface RowProps {
  name: string
  /** What it holds, in a list whose rows differ in that. */
  holds?: string
  /** Its folder's name. */
  folder: string
}

/** A row of words, not a control: what a thing is called, what it holds, and the folder it lies in. */
function Row({ name, holds, folder }: RowProps) {
  return (
    <li className="settings-packs__row">
      <span className="settings-packs__name">{name}</span>
      {holds && <span className="settings-packs__holds">{holds}</span>}
      <code className="settings-packs__folder">{folder}</code>
    </li>
  )
}

/**
 * What comes with the app, read from the lists that are compiled into the page: the icon sets in the order the
 * chooser of icon sets offers them, and behind a fold the packs of shapes, each with how many it holds.
 */
function ComesWith() {
  const sets = useId()
  const shapes = PACKS_OF_SHAPES.reduce((sum, pack) => sum + pack.shapes.length, 0)
  return (
    <div className="settings-packs__block">
      <h3 className="settings-packs__head">{COMES_WITH}</h3>
      <h4 id={sets} className="settings-packs__group">
        {ICON_SETS}
      </h4>
      <ul className="settings-packs__rows" aria-labelledby={sets}>
        {SHIPPED_SETS.map((set) => (
          <Row key={set.id} name={set.name} folder={folderSays(set.id)} />
        ))}
      </ul>
      <Fold says={shapesInPacks(shapes, PACKS_OF_SHAPES.length)}>
        <ul className="settings-packs__rows">
          {PACKS_OF_SHAPES.map((pack) => (
            <Row key={pack.id} name={pack.name} holds={shapesSay(pack.shapes.length)} folder={folderSays(pack.id)} />
          ))}
        </ul>
      </Fold>
    </div>
  )
}

/**
 * The tab "Icon packs" of Settings: which icon sets and packs of shapes the app has, by name and folder. It
 * holds no setting, so it is no part of the list (./parts.ts) and the dialog's foot has nothing of it to reset.
 */
export function PacksTab() {
  return (
    <section className="settings-packs" aria-label={TAB_PACKS} data-settings-part={PACKS_TAB}>
      <ComesWith />
    </section>
  )
}
