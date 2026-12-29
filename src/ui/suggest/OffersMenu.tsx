import { useEffect, useLayoutEffect } from 'react'
import { offersFor, opensList } from '../../model/goesWith'
import type { ListOffer, Offer } from '../../model/goesWith'
import { shapeIn } from '../../model/neighbours'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { ContextMenu } from '../kit'
import type { MenuItem } from '../kit'
import { stageOnScreen } from '../whatIs/onStage'
import { Picture } from './Picture'
import { switchOffers } from './commands'
import { closeOffersMenu, openOffersMenu, useOffers } from './store'
import type { OffersMenuAt } from './store'
import { takeOffer, takeRow } from './take'
import { listLabel, MENU_LABEL, rowAdds, STOP_OFFERING, whyHas, whyNoTrigger } from './words'

/** The choices of a row's list as rows of a menu: a choice that cannot be taken is greyed and says why. */
function listRows(offer: ListOffer, host: NodeItem, theme: string): MenuItem[] {
  return offer.choices.map((choice) => ({
    id: choice.concept,
    label: choice.says,
    icon: <Picture concept={choice.concept} theme={theme} />,
    disabled: choice.has !== null,
    description: choice.has ? whyNoTrigger(choice.has, host) : undefined,
    onSelect: () => takeOffer(host.id, choice.concept, offer.row.way),
  }))
}

/** A row of the table as a row of the menu: one the shape has already is greyed and names the shape that counts, and how. */
function menuRow(offer: Offer, host: NodeItem, theme: string): MenuItem {
  const { row } = offer
  if (opensList(offer)) return { id: row.id, label: row.says, icon: <Picture concept={offer.row.picture} theme={theme} />, submenu: listRows(offer, host, theme) }
  return {
    id: row.id,
    label: row.says,
    icon: <Picture concept={offer.row.concept} theme={theme} />,
    note: offer.has ? undefined : (row.adds ?? rowAdds(offer.row.concept, row.way)),
    disabled: offer.has !== null,
    description: offer.has ? whyHas(offer.has) : undefined,
    onSelect: () => takeRow(host.id, offer.row),
  }
}

/**
 * The kit lights no row of a menu that opens at a point; one opened by a key is walked by keys, so its first
 * usable row is lit as the key ArrowDown lights it: the menu has the keyboard by now, and is sent that key.
 */
function lightFirstRow(): void {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true }))
}

/**
 * What ends the list that the offer "More…" opened: the row that turns the offers off. "These" are the offers
 * that stand beside the shape, so the row stands in no list that was opened another way.
 */
const STOP_ROWS: MenuItem[] = [{ type: 'separator' }, { id: 'stop-offering', label: STOP_OFFERING, onSelect: () => switchOffers(false) }]

/**
 * The rows of the open menu and its name: the list of one row where an offer opened that list, else every row
 * of the shape, and after them `STOP_ROWS` where the offer "More…" opened it.
 */
function menuOf(doc: ArchDocument, host: NodeItem, { listOf, besideOffers }: OffersMenuAt): { items: MenuItem[]; label: string } {
  const theme = shapeThemeOf(doc)
  const offers = offersFor(doc, host)
  const list = offers.filter(opensList).find((offer) => offer.row.id === listOf)
  if (list) return { items: listRows(list, host, theme), label: listLabel(host) }
  const rows = offers.map((offer) => menuRow(offer, host, theme))
  return { items: besideOffers ? [...rows, ...STOP_ROWS] : rows, label: MENU_LABEL }
}

/**
 * A menu that opens at a point goes ABOVE the point where the window has too little room under it (the kit's
 * rule): at an offer low on the stage the list of what starts an agent then stood over the app's top bar. So a
 * menu of the offers opens no lower than where the stage holds it whole: its height is read once it is drawn,
 * before it is painted, and it is opened anew there.
 */
function keepInStage(menu: OffersMenuAt, label: string): void {
  const drawn = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find((one) => one.getAttribute('aria-label') === label)
  const stage = stageOnScreen()
  if (!drawn || !stage) return
  const y = Math.max(stage.top, Math.min(menu.at.y, stage.top + stage.height - drawn.offsetHeight))
  if (y !== menu.at.y) openOffersMenu({ ...menu, at: { ...menu.at, y } })
}

/**
 * The menu "Add what goes with this shape…": every row of what the shape runs as, opened at the shape by the
 * command and its key, by "More…" and by the menus' rows; and, for the offer that opens a list, that list alone
 * at the offer. Arrows, letters, Enter and Escape are the kit's.
 */
export function OffersMenu() {
  const menu = useOffers((s) => s.menu)
  const doc = useDoc((s) => s.doc)
  // Its rows name shapes as the stage draws them (./words.ts): drawn anew when a phase or a step gives one another name.
  useDocWithShapesOnStage()
  const host = menu ? shapeIn(doc.nodes, menu.nodeId) : undefined
  const open = menu !== null && host !== undefined
  const byKey = open && menu.byKey
  const shown = open ? menuOf(doc, host, menu) : null
  const label = shown?.label

  useEffect(() => {
    if (byKey) lightFirstRow()
  }, [byKey, menu])
  // A menu for a shape that is gone is closed in the store too: the next one opens as new.
  useEffect(() => {
    if (menu && !host) closeOffersMenu()
  }, [menu, host])
  useLayoutEffect(() => {
    if (menu && label !== undefined) keepInStage(menu, label)
  }, [menu, label])
  if (!open || !shown) return null

  return <ContextMenu items={shown.items} position={menu.at} onClose={closeOffersMenu} label={shown.label} />
}
