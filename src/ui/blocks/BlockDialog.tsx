import { useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { isRefusal, planInsert } from '../../model/block'
import type { InsertAt } from '../../model/block'
import { shapeThemeOf } from '../../model/themes'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, isImeKey, Select, TextField } from '../kit'
import { insertBlock, placeInHand, refusalNamed } from './commands'
import { insertHints, namedAsDrawn } from './hints'
import { found, greyedWhy, offeredBlocks, waysOffered } from './offered'
import { INSERT_A_BLOCK, willSay } from './words'
import './blocks.css'

/**
 * The dialog of "Insert a block…": a search over the list of blocks, where the block goes when the selected
 * shape has several ways out, which story is told its steps when several could be, and one sentence of what
 * will happen. Mounted only while it is open, so every opening starts afresh.
 */
export function BlockDialog() {
  const open = useUI((s) => s.dialog === 'block')
  return open ? <OpenBlockDialog /> : null
}

function OpenBlockDialog() {
  const doc = useDoc((s) => s.doc)
  // The dialog says the names that the stage draws, and plans on the drawing itself.
  const drawn = useDocWithShapesOnStage()
  const named = useMemo(() => (drawn === doc ? doc : namedAsDrawn(doc)), [doc, drawn])
  const basic = useUI((s) => s.appMode === 'basic')
  const inHand = useUI((s) => s.scenarioId)
  // Where the selection asked for a block when the dialog opened: to change it, cancel and select again.
  const [place] = useState(placeInHand)
  const [typed, setTyped] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [way, setWay] = useState<string | null>(null)
  const [story, setStory] = useState<ID | null>(null)
  const insert = useRef<HTMLButtonElement>(null)
  const ids = useId()

  const theme = shapeThemeOf(doc)
  const blocks = useMemo(() => offeredBlocks(theme, !basic), [theme, basic])
  const after = typeof place === 'string' ? undefined : place.after
  const ways = useMemo(() => (after !== undefined ? waysOffered(named, after) : []), [named, after])
  // Null where the selection is no place for a block (the command says so and opens no dialog; a dialog opened another way says it too).
  const at = useMemo<InsertAt | null>(() => {
    if (typeof place === 'string') return null
    const joined = ways.length > 0 ? (ways.find((one) => one.value === way) ?? ways[0]).at : place
    const scenario = story ?? inHand
    return scenario !== null && joined.after !== undefined ? { ...joined, scenario } : joined
  }, [place, ways, way, story, inHand])

  const list = useMemo(() => found(blocks, typed), [blocks, typed])
  const free = useMemo(() => list.filter((one) => at !== null && greyedWhy(one, at) === null), [list, at])
  const chosen = free.find((one) => one.id === picked) ?? free[0]
  const chosenId = chosen?.id
  // Worked out when the block or the place changes, not at every key.
  const plan = useMemo(() => {
    const one = blocks.find((each) => each.id === chosenId)
    if (at === null || !one) return null
    const hints = insertHints(doc)
    const planned = planInsert(doc, doc, one.block, at, hints)
    return isRefusal(planned) && named !== doc ? refusalNamed(planned, named, one.block, at, hints) : planned
  }, [doc, named, blocks, chosenId, at])
  const ready = plan !== null && !isRefusal(plan)
  const says = typeof place === 'string' ? place : plan === null ? null : isRefusal(plan) ? plan : willSay(plan, named)
  const stories = ready && plan.stories.length > 1 ? plan.stories : []

  const close = (): void => useUI.getState().openDialog(null)
  const go = (): void => {
    if (!chosen || !ready || at === null) return
    close()
    insertBlock(chosen.block, at)
  }
  const step = (by: 1 | -1): void => {
    if (free.length === 0) return
    const index = chosen ? free.indexOf(chosen) : -1
    setPicked(free[(index + by + free.length) % free.length].id)
  }
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (isImeKey(e.nativeEvent)) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Enter' && ready) {
      // The first Enter takes the block; the keyboard goes to "Insert", where the second one inserts it.
      e.preventDefault()
      insert.current?.focus()
    }
  }

  const footer = (
    <>
      <Button onClick={close}>Cancel</Button>
      <Button ref={insert} variant="primary" shortcut="Enter" onClick={go} disabled={!ready} data-blocks-insert="">
        Insert
      </Button>
    </>
  )

  return (
    <Dialog open onClose={close} title={INSERT_A_BLOCK} width={560} footer={footer} className="blocks-dialog">
      <div className="blocks" data-blocks-dialog="">
        <TextField
          autoFocus
          value={typed}
          onChange={(text) => {
            setTyped(text)
            setPicked(null)
          }}
          onKeyDown={onSearchKey}
          placeholder="Search the blocks: review, gate, deploy…"
          role="combobox"
          aria-label="Search the blocks"
          aria-expanded
          aria-controls={`${ids}-list`}
          aria-activedescendant={chosen ? `${ids}-${chosen.id}` : undefined}
          autoComplete="off"
          spellCheck={false}
          data-blocks-search=""
        />
        {list.length === 0 ? (
          <p className="blocks__none" data-blocks-none="">
            No block answers “{typed.trim()}”. Try “review”, “gate”, “checks” or “deploy”.
          </p>
        ) : (
          <ul className="blocks__list" role="listbox" id={`${ids}-list`} aria-label="Blocks">
            {list.map((one) => {
              const why = at === null ? null : greyedWhy(one, at)
              return (
                <li
                  key={one.id}
                  id={`${ids}-${one.id}`}
                  className="blocks__row"
                  role="option"
                  aria-selected={one === chosen}
                  aria-disabled={why !== null}
                  data-block={one.id}
                  onClick={() => {
                    if (why === null) setPicked(one.id)
                  }}
                  onDoubleClick={() => {
                    if (why === null && one === chosen) go()
                  }}
                >
                  <span className="blocks__name">{one.block.name}</span>
                  <span className="blocks__about">{why ?? one.about}</span>
                </li>
              )
            })}
          </ul>
        )}

        {ways.length > 0 && (
          <div className="blocks__ask">
            <span className="blocks__label">Where</span>
            <Select aria-label="Where" value={way ?? ways[0].value} onChange={setWay} options={ways.map(({ value, label }) => ({ value, label }))} />
          </div>
        )}
        {stories.length > 0 && (
          <div className="blocks__ask">
            <span className="blocks__label">In the story</span>
            <Select
              aria-label="In the story"
              value={story ?? (ready ? (plan.told[0]?.scenario ?? stories[0]) : null)}
              onChange={setStory}
              options={stories.map((id) => ({ value: id, label: doc.factory?.scenarios.find((one) => one.id === id)?.name ?? id }))}
            />
          </div>
        )}

        {says !== null && (
          <p className="blocks__says" aria-live="polite" data-blocks-says="">
            {says}
          </p>
        )}
        <p className="blocks__keys">↑ and ↓ choose a block. Enter takes it, Enter again inserts it. Esc closes.</p>
      </div>
    </Dialog>
  )
}
