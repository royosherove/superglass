import { useEffect, useLayoutEffect } from 'react'
import { KINDS } from '../../model/defaults'
import { kindsFor, whyNot, zonesHere } from '../../model/putIn'
import type { KindRow } from '../../model/putIn'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { ContextMenu } from '../kit'
import type { MenuItem } from '../kit'
import { ShapeIcon } from '../rail/ShapeIcon'
import { Picture } from '../suggest/Picture'
import { stageOnScreen } from '../whatIs/onStage'
import { putIn } from './make'
import { MEASURES } from './reach'
import { closePutInMenu, openPutInMenu, usePutIn } from './store'
import type { PutInMenuAt } from './store'
import { headOf, hereGrows, hereLabel, MENU_LABEL, MORE, whyStands } from './words'

/** How large the small picture of a row is, in pixels: the size of the pictures in the menu of what goes with a shape. */
const PICTURE = 18

/** The small picture of a surrounding kind: a concept's as the rail draws it, the plain "Zone" as its outline. */
function KindPicture({ concept, theme }: { concept: string | null; theme: string }) {
  if (concept !== null) return <Picture concept={concept} theme={theme} />
  return (
    <span className="offers__picture">
      <ShapeIcon kind="zone" fill={KINDS.zone.style.fill} size={PICTURE} />
    </span>
  )
}

/** A kind as a row: its picture, its name and the catalogue's one sentence; greyed, with the zone it names, where the selection stands in one already. */
function kindRow({ kind, has }: KindRow, count: number, theme: string): MenuItem {
  return {
    id: kind.concept ?? 'zone',
    label: kind.label,
    icon: <KindPicture concept={kind.concept} theme={theme} />,
    description: has ? whyStands(has, count) : kind.hint,
    disabled: has !== null,
    onSelect: () => putIn({ concept: kind.concept }),
  }
}

/** A zone that is here as a row: a pick makes it grow round the selection. */
function hereRow(zone: NodeItem, count: number, theme: string): MenuItem {
  return {
    id: `here:${zone.id}`,
    label: hereLabel(zone, count),
    icon: <KindPicture concept={zone.concept ?? null} theme={theme} />,
    description: hereGrows(count),
    onSelect: () => putIn({ zone: zone.id }),
  }
}

/** The menu's rows for what is selected: its head, the zones that are here, the kinds that fit best, and the rest behind one row. */
function rowsFor(doc: ArchDocument, ids: readonly ID[]): MenuItem[] {
  const theme = shapeThemeOf(doc)
  const shapes = ids.flatMap((id) => doc.nodes[id] ?? [])
  const count = shapes.length
  const here = zonesHere(doc, ids, MEASURES).map((zone) => hereRow(zone, count, theme))
  const kinds = kindsFor(doc, ids)
  return [
    { type: 'label', label: headOf(shapes) },
    ...here,
    ...(here.length > 0 ? [{ type: 'separator' } as const] : []),
    ...kinds.first.map((row) => kindRow(row, count, theme)),
    { id: 'more', label: MORE, submenu: kinds.more.map((row) => kindRow(row, count, theme)) },
  ]
}

/**
 * The kit lights no row of a menu that opens at a point; this one is opened by a key as often as by a press and
 * is walked by keys, so its first usable row is lit as the key ArrowDown lights it: the menu has the keyboard
 * by now, and is sent that key. (As the menu of what goes with a shape does, ../suggest/OffersMenu.tsx.)
 */
function lightFirstRow(): void {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true }))
}

/**
 * A menu that opens at a point goes ABOVE the point where the window has too little room under it (the kit's
 * rule), and would then stand over the app's top bar. So the menu opens no lower than where the stage holds it
 * whole: its height is read once it is drawn, before it is painted, and it is opened anew there.
 */
function keepInStage(at: PutInMenuAt): void {
  const drawn = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find((one) => one.getAttribute('aria-label') === MENU_LABEL)
  const stage = stageOnScreen()
  if (!drawn || !stage) return
  const y = Math.max(stage.top, Math.min(at.y, stage.top + stage.height - drawn.offsetHeight))
  if (y !== at.y) openPutInMenu({ ...at, y })
}

/**
 * The menu of "Put in…": the surrounding kinds that fit what is selected, the likeliest first, each with its
 * one sentence; before them the zones that stand beside the selection. Arrows, letters, Enter and Escape are
 * the kit's; Escape changes nothing.
 */
export function PutInMenu() {
  const at = usePutIn((s) => s.menu)
  const doc = useDoc((s) => s.doc)
  // Its rows name shapes as the stage draws them (./words.ts): drawn anew when a phase or a step gives one another name.
  useDocWithShapesOnStage()
  const ids = useUI((s) => s.selection.nodeIds)
  const open = at !== null && whyNot(doc, ids) === null

  useEffect(() => {
    if (open) lightFirstRow()
  }, [open, at])
  // A menu for a selection that can no longer be put in a zone is closed in the store too: the next one opens as new.
  useEffect(() => {
    if (at && !open) closePutInMenu()
  }, [at, open])
  useLayoutEffect(() => {
    if (open) keepInStage(at)
  }, [open, at])
  if (!open) return null

  return <ContextMenu items={rowsFor(doc, ids)} position={at} onClose={closePutInMenu} label={MENU_LABEL} />
}
