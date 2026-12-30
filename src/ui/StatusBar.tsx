import { useRef } from 'react'
import { asideSaid } from '../api/view'
import { LET_LAYER_DOWN } from '../commands/defs/layerRaise'
import { LiveFact } from '../sim/bar/LiveFact'
import { AwsChip } from './aws/bar/AwsChip'
import { useUI } from '../store/uiStore'
import { useFitted, WORDINGS } from './chrome/cornerFit'
import { fitPair } from './chrome/pairFit'
import { ShellSwitch } from './chrome/ShellSwitch'
import { asideLabel, countsLabel, DIMMED_SAYS, focusLabel, layerLabel, PLAYHEAD_SAYS, raisedLabel, raisedSays } from './chrome/statusText'
import { TextSizePair } from './chrome/TextSizePair'
import { useCommand } from './chrome/useCommand'
import { openListFromButton, usePaletteChord } from './chrome/usePaletteChord'
import { asideByPerson, useAsideNames, useCounts, useFocusCount, usePlayhead, useRaised, useStatusHint } from './chrome/useStatus'
import { Button, Kbd, Tooltip } from './kit'
import { useLandingLayer } from './layers/landingLayer'
import { useListStands } from './layersHidden/stands'
import { ModeStatus } from './modes/ModeStatus'
import './chrome/chrome.css'

/**
 * The status bar. Left: what the pointer and the modifier keys do right now (and, inside a shape's diagram
 * with nothing else going on, where you are and how to get back); in the AI factory interface, when none of
 * that has something to say, what the open view says can be done next (`useStatusHint`). Right: in the AI factory interface, while a
 * run is on the stage, how far it has played; then where new shapes go, how many layers are in focus, which
 * layers are raised for as long as one is, how much
 * there is (or how much is selected, or shown), and where to find every command (in AI factory: and every shape,
 * which is how a factory is built from the keyboard). That last one, the corner, never costs the sentence at
 * the left a word: it shows only as much of itself as leaves the sentence whole (./chrome/cornerFit.ts). After it
 * stands the switch between the classic UI and the simple one (UI-v2), which names where a press goes, and directly
 * after that the pair "A− A+", which changes the size of the interface text in one press. It is the last
 * thing of the bar so that its right edge is the bar's at every size: the button a person presses grows under a
 * pointer at rest and does not move away from it. It goes before the corner loses a word (./chrome/pairFit.ts).
 * (Where the diagram is kept, and whether it is safe, is beside its name in the top bar. What happens on the
 * stage is read out through the status region beside the toasts, `StageStatus`, which is still on the page when
 * this bar is hidden with the rest of the interface.)
 */
export function StatusBar() {
  const hint = useStatusHint()
  const counts = useCounts()
  const layer = useLandingLayer()
  const focused = useFocusCount()
  const aside = useAsideNames()
  const asidePerson = useUI(asideByPerson)
  // While the list "Layers hidden here" stands on the stage it says those layers, and the bar does not say them a second time.
  const listed = useListStands()
  const raised = useRaised()
  const letDown = useCommand(LET_LAYER_DOWN)
  const playhead = usePlayhead()
  const palette = useCommand('help.palette')
  const focus = useCommand('layer.focus')
  const play = useCommand('run.toggle')
  const paletteKey = usePaletteChord()
  const chord = palette.registered ? paletteKey : undefined
  const factory = useUI((s) => s.appMode === 'factory')
  const bar = useRef<HTMLDivElement>(null)
  // One watch of the bar: the pair's rule fits the corner too.
  useFitted(bar, fitPair)

  return (
    <div className="chrome-status" ref={bar}>
      <p className="chrome-status__hint">{hint}</p>
      <div className="chrome-status__facts">
        <LiveFact />
        <AwsChip />
        {playhead !== null && (
          <Tooltip content={PLAYHEAD_SAYS} shortcut={play.chord}>
            <span className="chrome-status__fact chrome-status__playhead">{playhead}</span>
          </Tooltip>
        )}
        {layer && (
          <Tooltip content="The active layer. New shapes are added to it.">
            <span className="chrome-status__fact chrome-status__layer">
              <span className="chrome-status__chip" style={{ background: layer.color }} aria-hidden="true" />
              <span className="chrome-status__layer-name">{layerLabel(layer)}</span>
            </span>
          </Tooltip>
        )}
        {focused > 0 && (
          <Tooltip content={DIMMED_SAYS} shortcut={focus.chord}>
            <span className="chrome-status__fact chrome-status__focus">{focusLabel(focused)}</span>
          </Tooltip>
        )}
        {aside.length > 0 && !listed && (
          <Tooltip content={asideSaid(aside, asidePerson)}>
            <span className="chrome-status__fact chrome-status__aside">{asideLabel(aside.length)}</span>
          </Tooltip>
        )}
        {raised.length > 0 && (
          <Tooltip content={raisedSays(raised)} shortcut={letDown.chord}>
            <span className="chrome-status__fact chrome-status__raised">{raisedLabel(raised)}</span>
          </Tooltip>
        )}
        <span className="chrome-status__fact chrome-status__counts">{countsLabel(counts)}</span>
        {chord && <Corner chord={chord} enabled={palette.enabled} factory={factory} />}
        <ShellSwitch />
        <TextSizePair />
        <ModeStatus />
      </div>
    </div>
  )
}

/**
 * The corner: the key of the list of commands in a long wording and, in AI factory, a short one, of which the
 * bar shows the longest that leaves its sentence whole (./chrome/cornerFit.ts). The short one leaves out what
 * else the list holds, so its tooltip is the long one.
 */
function Corner({ chord, enabled, factory }: { chord: string; enabled: boolean; factory: boolean }) {
  const long = (
    <>
      Press <Kbd chord={chord} /> for commands{factory ? ' and shapes' : ''}
    </>
  )
  return (
    <Button
      variant="ghost"
      size="sm"
      className="chrome-status__palette"
      disabled={!enabled}
      // The list is a door to shapes: Enter after a pick must reach the stage, not this button.
      onClick={openListFromButton}
    >
      <span className={WORDINGS.long}>{long}</span>
      {factory && (
        <Tooltip content={long}>
          <span className={WORDINGS.short}>
            <Kbd chord={chord} /> commands
          </span>
        </Tooltip>
      )}
    </Button>
  )
}
