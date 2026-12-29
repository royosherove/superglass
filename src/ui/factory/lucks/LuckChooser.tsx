import { useEffect, useRef, useState } from 'react'
import { factoryGraph, openScenario, useRun } from '../../../factory'
import { namerOf, sayOrder, saySample, sayStanding } from '../../../factory/lucks'
import { luckChoices } from '../../../factory/lucks/choose'
import type { LuckChoice } from '../../../factory/lucks/choose'
import { cx, MenuButton, Tooltip } from '../../kit'
import type { MenuItem } from '../../kit'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { runOr } from '../useShellCommand'
import { LUCK_COMMANDS } from './commands'
import { showLuck, tallyToChoose, useTallyToChoose } from './show'
import './lucks.css'

export interface LuckChooserProps {
  /** The trigger's words: the luck on the stage ("Run 1") at the end of the count's sentence, or "Choose a run". */
  label: string
  /** `text`: a piece of the sentence that can be pressed, with the menu's caret. `button`: a small button of its own. */
  look: 'text' | 'button'
}

/** What a press on a row does: its command where there is one, so that the palette, the row and a script do one thing. */
function choose(row: LuckChoice): void {
  const { which } = row
  if (which === 'next') runOr('run.again', () => useRun.getState().rerun({ reseed: true }))
  else if (typeof which === 'number') showLuck(which)
  else runOr(LUCK_COMMANDS[which], () => showLuck(which))
}

/**
 * The rows of the chooser as things stand at the moment it opens: its head is the standing of the luck on the
 * stage; then the worst, the typical one and the best, each with what that luck came to; one luck of each other
 * group the count's sentence names; the next and the scenario's own; the luck on the stage ticked. Its foot says
 * by what the lucks are in order, and that forty are a sample.
 */
function chooserItems(): MenuItem[] {
  const tally = tallyToChoose()
  if (tally === null) return []
  const stage = useRun.getState().run?.seed ?? null
  const rows = luckChoices(tally, stage, openScenario().clock.seed, namerOf(graphAsDrawn(factoryGraph())))
  const items: MenuItem[] = []
  if (stage !== null) items.push({ type: 'label', label: sayStanding(tally, stage) })
  for (const row of rows) {
    if (row.id === 'next') items.push({ type: 'separator' })
    items.push({ id: row.id, label: row.label, ...(row.note !== null ? { note: row.note } : {}), checked: row.onStage, onSelect: () => choose(row) })
  }
  items.push({ type: 'separator' }, { type: 'label', label: sayOrder() }, { type: 'label', label: saySample() })
  return items
}

/**
 * The way to another of the forty runs (the owner's feature "lucks"): the kit's menu behind a trigger that
 * names the luck on the stage, or says "Choose a run". The tooltip of the trigger in the sentence is the standing
 * of the luck on the stage; the button "Choose a run" has none, since the standing stands in words directly above
 * it. Arrows, Enter and Esc as every menu. Nothing at all while no count is in, and where every luck gives the
 * same run.
 */
export function LuckChooser({ label, look }: LuckChooserProps) {
  const tally = useTallyToChoose()
  const stage = useRun((s) => s.run?.seed ?? null)
  const holder = useRef<HTMLSpanElement>(null)
  /**
   * The menu is open. The tooltip hangs on the element round the kit's trigger (the trigger forwards none), and
   * the open menu is a child of it to React: without this the tooltip would come up over the trigger whenever the
   * pointer came into the open menu. A tooltip stays away while its control's own menu is open (docs/ui-kit.md).
   */
  const [menuOpen, setMenuOpen] = useState(false)
  const drawn = tally !== null
  // The trigger went with its count while its menu was open: the next one starts with its menu closed.
  if (!drawn && menuOpen) setMenuOpen(false)
  useEffect(() => {
    const span = holder.current
    if (!span || typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(() => setMenuOpen(span.querySelector('button[aria-expanded="true"]') !== null))
    observer.observe(span, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] })
    return () => observer.disconnect()
  }, [drawn])
  if (tally === null) return null
  return (
    <Tooltip content={look === 'button' || stage === null || menuOpen ? '' : sayStanding(tally, stage)}>
      <span ref={holder} className={cx('lucks-chooser', `lucks-chooser--${look}`)} data-part="lucks-chooser">
        <MenuButton size="sm" label={label} items={chooserItems} startAtChecked className={look === 'text' ? 'lucks-choose' : 'lucks-choose-button'} />
      </span>
    </Tooltip>
  )
}
