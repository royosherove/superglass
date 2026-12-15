import { Html } from '@react-three/drei'
import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { IconButton } from '../../../ui/kit'
import { soloedLayerId } from '../../../ui/layers/layerMath'
import { chordOf, useRegistryVersion } from '../../../ui/rail/run'
import { askTagMenu, EYE_ATTRIBUTE, eyeCommand, eyeLabel, toggleFromTag } from '../../../ui/layers/tagMenu'
import '../../../ui/layers/layers.css'
import { interaction } from '../../interaction'
import { pageIsFilm } from '../cubeShown'
import { layersAboveCut } from '../../layerDive'
import { useEyeHost } from './eyeHost'
import { cutLayerOf } from './layerCut'
import { TAB } from './tabSlide'

/**
 * The eye at the end of a layer's name tab: one click hides the layer, one more shows it, so a layer can be
 * hidden from the stage itself and its name tab stays there to show it again. It is the
 * eye of the layer's row in the pane, standing on the stage: the same deed by the same function, and on the
 * layer that is shown alone the way back to the others, as there. One thing is the tag's own: a layer that is
 * hidden here while it is in hand hands the work to the layer beneath it (ui/layers/tagMenu.ts, `toggleFromTag`).
 *
 * It shows where it is of use and not on every tab at once: while the pointer is on the tab (and for a moment
 * after, so that the pointer can reach it), on the tab of the layer in hand, and always on the tab of a hidden
 * layer, where it is the way back and the mark that says "hidden". A button like any other: Enter and Space
 * press it, and it answers for its layer's menu itself, as a row of a list does: a press of the other button on
 * it, and the menu's key while it has the keyboard (ui/layers/tagMenu.ts, `askTagMenu`).
 *
 * HTML over the canvas, as the pin of the cut is (TabPin.tsx): a tab lies flat and is a sliver from most
 * viewpoints. In the page it stands after the stage's bars and cards, where Tab comes to it after them
 * (eyeHost.ts). The editor's own: a picture, a clip and a presented stage have none.
 */

/** The eye stays this long after the pointer has left the tab: the way from the name to the eye crosses bare stage. */
export const LINGER_MS = 700

/**
 * The eye's side, in pixels: under the distance between the names of a stack as a diagram of eight layers opens
 * (22 px and more), so that no eye lies on the eye of the next layer.
 */
const SIDE = 20

/**
 * How far past the end of the plate the middle of the eye stands, in the tab's own units along its own line: the
 * names of a stack run aslant, and an eye beside the end of its plate rather than on its line would lie on the
 * end of a longer name above or beneath it.
 */
const PAST_END = TAB.height * 0.75

/** Where the pin of the cut stands at this tab, the eye stands this far further, in pixels: the pin's width and its gap (TabPin.tsx). */
const PAST_PIN = 32

export interface TabEyeProps {
  layerId: ID
  /** Where the plate ends, in the tab's own frame. */
  at: [number, number, number]
  /** The pointer is on the tab. */
  pointed: boolean
}

/**
 * True while the pointer is on the tab, on the eye, or left the tab less than `LINGER_MS` ago. `onStage` says
 * whether the eye can be on the stage at all: one that leaves it with the pointer on it hears of no leaving.
 */
function useNear(pointed: boolean, onStage: boolean): { near: boolean; onEye: (over: boolean) => void } {
  /** The pointer has been off the tab for `LINGER_MS`. Taken back as it comes onto the tab, in that very render. */
  const [gone, setGone] = useState(!pointed)
  if (pointed && gone) setGone(false)
  const [over, setOver] = useState(false)
  if (!onStage && over) setOver(false)
  useEffect(() => {
    if (pointed) return
    const timer = window.setTimeout(() => setGone(true), LINGER_MS)
    return () => window.clearTimeout(timer)
  }, [pointed])
  return { near: pointed || !gone || over, onEye: setOver }
}

export function TabEye({ layerId, at, pointed }: TabEyeProps) {
  useRegistryVersion()
  const stack = useDoc((s) => s.doc.layers)
  const layer = stack.find((l) => l.id === layerId)
  /** The focus on this layer has left it on its own: its eye is then the way back to the others, as in the pane. */
  const alone = useUI((s) => soloedLayerId(stack, s.soloRestore) === layerId)
  const inHand = useUI((s) => s.activeLayerId === layerId)
  const spatial = useUI((s) => s.viewMode === '3d')
  const bare = useUI((s) => s.exporting || s.presenting || pageIsFilm(s))
  const cutAt = useUI((s) => cutLayerOf(s, { layers: stack }))
  const hiddenHere = useUI((s) => s.asideLayerIds.includes(layerId))
  // A layer the cut has taken off the stage has no tab, hidden or not; nor has a layer that is hidden in this window.
  const onStage = spatial && !bare && !hiddenHere && !layersAboveCut({ layers: stack }, cutAt).includes(layerId)
  const { near, onEye } = useNear(pointed, onStage)
  const host = useEyeHost()
  if (!layer || !onStage) return null
  if (layer.visible && !inHand && !near) return null
  const [alongTab, acrossTab, above] = at
  const pastPin = cutAt === layerId ? PAST_PIN : 0
  return (
    <Html position={[alongTab + PAST_END, acrossTab, above]} portal={host} style={{ transform: `translate3d(calc(-50% + ${pastPin}px), -50%, 0)` }}>
      <IconButton
        size="sm"
        // The look of the pin beside a tab: a small button on a plate of its own, so that it reads over any diagram.
        className="layers__pin--stage"
        style={{ width: SIDE, height: SIDE }}
        icon={layer.visible ? <Eye /> : <EyeOff />}
        label={eyeLabel(layer, alone)}
        // The key works on the layer in hand, so only its eye can honestly show it.
        shortcut={inHand ? chordOf(eyeCommand(alone)) : undefined}
        {...{ [EYE_ATTRIBUTE]: layerId }}
        // The press is the eye's own. Unclaimed, the stage behind it would take it for a press on empty space
        // and let go of the selection: the shape someone hid the layer above to work on.
        onPointerDown={(e) => interaction.claimPointer(e.nativeEvent)}
        onPointerEnter={() => onEye(true)}
        onPointerLeave={() => onEye(false)}
        onClick={() => toggleFromTag(layerId)}
        // The eye is part of its tag: asked for a menu, by the other button or by the menu's key, it opens the layer's.
        onContextMenu={(e) => {
          e.preventDefault()
          askTagMenu(layerId, { x: e.clientX, y: e.clientY })
        }}
      />
    </Html>
  )
}
