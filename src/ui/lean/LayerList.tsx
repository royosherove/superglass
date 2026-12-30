import { Check, ChevronUp } from 'lucide-react'
import { useMemo, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { keyWord, liveChord, onCommandsChanged, runCommand } from '../../commands/registry'
import { ADD_A_LAYER_ABOVE, HIDE, LAYER, LAYER_ALONE, LAYER_IN_HAND_SAYS, LAYER_LIST, layerListKeys, LOCK, lockSays, SHOW, UNLOCK } from '../../factory/words/leanLines'
import type { Layer } from '../../model/types'
import { bringLayerBack } from '../../remote/viewReach'
import { cutIn, nameOf } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useCommand } from '../chrome/useCommand'
import { Button, Popover, Tooltip } from '../kit'
import { useLandingLayer } from '../layers/landingLayer'
import { soloedLayerId } from '../layers/layerMath'
import { activateLayer, toggleLayerLocked } from '../layers/layerOps'
import { eyeLabel, toggleFromTag } from '../layers/tagMenu'
import { BRING_BACK, bringBackSays } from '../layersHidden/words'
import { labelInParts, layerRows } from './layerRows'
import type { LayerRow } from './layerRows'

/*
 * THE LAYER'S BUTTON of the simple UI's (UI-v2's) foot line, and the list of layers it opens UPWARD: the one
 * road to a layer by words, so the button never leaves the line (./lineFit.ts: its name goes to its least, and
 * last of all it reads its word alone). The list is the kit's panel on a kit button: every layer by its name,
 * the top one first, the one in hand ticked and under the keyboard as the list opens; a press on a name takes
 * that layer in hand; a row's two small buttons hide or show and lock or unlock its layer, in words; a layer
 * that stands beside another says on a line of its own which layer it shares a floor with; the last
 * rows are two commands of the house, each with the key the registry prints for it. The rows are the model's
 * (./layerRows.ts); every deed is the layers pane's own, the layer's name tag's or a command's.
 */

/** The commands of the list's last rows. */
const ADD_ABOVE = 'layer.addAbove'
const RENAME = 'layer.rename'

/** Where the arrows walk: the names of the list, from the top layer down. */
const NAMES = '.lean-layers__name'

/**
 * Up and Down step from name to name and stop at the first and the last; from a row under the names Up goes
 * back to the last name. Inside the list the two keys are the list's: the stage, which would move a shape by
 * them, hears neither.
 */
function walk(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const names = [...e.currentTarget.querySelectorAll<HTMLElement>(NAMES)]
  const at = names.findIndex((name) => name === document.activeElement)
  const step = e.key === 'ArrowDown' ? 1 : -1
  if (at >= 0) names[Math.min(names.length - 1, Math.max(0, at + step))].focus()
  else if (step < 0) names.at(-1)?.focus()
}

/** One of the list's last rows: a command of the house under the row's words (its own title where none is given), with the key the registry prints for it; grey while the command cannot run. */
function LastRow({ command, says, close }: { command: string; says?: string; close: () => void }) {
  const state = useCommand(command)
  const key = (): string | undefined => liveChord(command)
  const chord = useSyncExternalStore(onCommandsChanged, key, key)
  return (
    <Tooltip content={state.title ?? null}>
      <Button
        size="sm"
        data-command={command}
        shortcut={chord}
        disabled={!state.enabled}
        onClick={() => {
          runCommand(command)
          close()
        }}
      >
        {says ?? state.title}
      </Button>
    </Tooltip>
  )
}

/**
 * A row's two small buttons, in words. The first is the layer's eye BY THE NAME TAG'S OWN FUNCTION, so that a
 * layer hidden while it is in hand hands the work to the layer beneath and the app says so; on the layer that
 * is shown alone it reads the layers pane's own words, and the same function brings the others back. On a
 * layer that is hidden in this window it brings that layer back and leaves the eye as it is. The second is the
 * pane's lock. The list stays open: the next layer is one press away.
 */
function EyeAndLock({ row, layer }: { row: LayerRow; layer: Layer }) {
  const first = row.hiddenHere
    ? { tip: bringBackSays(row.name), says: BRING_BACK, press: () => bringLayerBack(row.id) }
    : { tip: row.alone ? null : eyeLabel(layer, false), says: row.alone ? eyeLabel(layer, true) : row.hidden ? SHOW : HIDE, press: () => toggleFromTag(row.id) }
  return (
    <>
      <Tooltip content={first.tip}>
        <Button size="sm" className="lean-layers__eye" onClick={first.press}>
          {first.says}
        </Button>
      </Tooltip>
      <Tooltip content={lockSays(nameOf(layer.name), row.locked)}>
        <Button size="sm" className="lean-layers__lock" onClick={() => toggleLayerLocked(row.id)}>
          {row.locked ? UNLOCK : LOCK}
        </Button>
      </Tooltip>
    </>
  )
}

/** What every row holds on its one line: the layer's name as a button that takes it in hand and closes the list, what is so of it in the quiet ink, and its two small buttons. */
function RowLine({ row, layer, close }: { row: LayerRow; layer: Layer; close: () => void }) {
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="lean-layers__name"
        autoFocus={row.inHand}
        aria-current={row.inHand ? 'true' : undefined}
        onClick={() => {
          activateLayer(row.id)
          close()
        }}
      >
        <span className="lean-layers__name-parts">
          <span className="lean-layers__tick" aria-hidden="true">
            {row.inHand && <Check />}
          </span>
          <span className="chrome-status__chip" style={{ background: row.color }} aria-hidden="true" />
          {row.name}
        </span>
      </Button>
      <span className="lean-layers__says">{row.says}</span>
      <EyeAndLock row={row} layer={layer} />
    </>
  )
}

function Rows({ close }: { close: () => void }) {
  const layers = useDoc((s) => s.doc.layers)
  const nodes = useDoc((s) => s.doc.nodes)
  const inHand = useUI((s) => s.activeLayerId)
  const aside = useUI((s) => s.asideLayerIds)
  const layerCutId = useUI((s) => s.layerCutId)
  const layerCutHeldId = useUI((s) => s.layerCutHeldId)
  const soloRestore = useUI((s) => s.soloRestore)
  const rows = useMemo(() => {
    const aboveCut = cutIn({ layerCutId, layerCutHeldId }, { layers })?.above ?? []
    return layerRows({ layers, nodes, inHand, notShown: new Set([...aside, ...aboveCut]), hiddenHere: aside, alone: soloedLayerId(layers, soloRestore) })
  }, [layers, nodes, inHand, aside, layerCutId, layerCutHeldId, soloRestore])
  const byId = useMemo(() => new Map(layers.map((layer) => [layer.id, layer])), [layers])
  return (
    <div className="lean-layers__rows" data-status-hint={layerListKeys(keyWord('Enter'))} onKeyDown={walk}>
      <ul>
        {rows.map((row) => {
          const line = <RowLine row={row} layer={byId.get(row.id)!} close={close} />
          return row.floor ? (
            <li key={row.id} className="lean-layers__row lean-layers__row--beside">
              <div className="lean-layers__line">{line}</div>
              <div className="lean-layers__floor">{row.floor}</div>
            </li>
          ) : (
            <li key={row.id} className="lean-layers__row">
              {line}
            </li>
          )
        })}
      </ul>
      <div className="lean-layers__last">
        <LastRow command={ADD_ABOVE} says={ADD_A_LAYER_ABOVE} close={close} />
        <LastRow command={RENAME} close={close} />
      </div>
    </div>
  )
}

export function LayerList() {
  const layer = useLandingLayer()
  if (!layer) return null
  const { head, rest, state } = labelInParts(layer)
  const label = `${LAYER} ${head}${rest}${state}`
  return (
    <Popover
      side="top"
      label={LAYER_LIST}
      className="lean-layers"
      trigger={
        <Button size="sm" className="lean-foot__button lean-foot__layer" data-testid="lean-layer" aria-label={label} title={`${label}. ${LAYER_IN_HAND_SAYS}`}>
          <span className="lean-foot__layer-parts">
            <span className="chrome-status__chip" style={{ background: layer.color }} aria-hidden="true" />
            {/* The colon is a part of its own: the line's last form reads the word alone. */}
            <span className="lean-foot__layer-word">
              {LAYER_ALONE}
              <span className="lean-foot__layer-colon">{LAYER.slice(LAYER_ALONE.length)}</span>
            </span>
            <span className="lean-foot__layer-name">
              <span className="lean-foot__layer-head" data-cut={rest === '' ? undefined : ''}>
                {head}
              </span>
              {rest !== '' && <span className="lean-foot__layer-rest">{rest}</span>}
              {state}
            </span>
            <ChevronUp className="lean-foot__layer-mark" aria-hidden="true" />
          </span>
        </Button>
      }
    >
      {({ close }) => <Rows close={close} />}
    </Popover>
  )
}
