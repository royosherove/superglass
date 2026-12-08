import { Expand, Focus, Presentation, Shrink } from 'lucide-react'
import { useRef, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { useUI } from '../../store/uiStore'
import { CommandButton, CommandIconButton } from '../chrome/CommandButton'
import { useCommand } from '../chrome/useCommand'
import { Toolbar } from '../kit'
import { useModeButtonsFit } from './fit'
import { useScenarioName } from './scenarioName'
import { useSaysWhetherItGaveWay, useStagePairGaveWay } from './stagePair'
import { BUILD_ONLY_WORD, LEAVE_FULL_SCREEN, MODES, PRESENT_DRAWING_TIP, presentTip, STAGE_MODES } from './words'
import type { ModeWords } from './words'
import './modes.css'

/*
 * WHICH BUTTON OF A MODE STANDS WHERE IS SAID IN THIS FILE AND NOWHERE ELSE ("Present" and "Full screen"
 * stand in every view and in both interfaces, and at the bottom of the stage they stand beside the controls
 * of the zoom and the grid).
 *
 * AT THE BOTTOM RIGHT OF THE STAGE, beside the bar of the grid, the fit and the zoom (`StageModeButtons`): "Full
 * screen" and "Present", in both interfaces, wherever the stage has room for them beside its other bars
 * (./modes.css says where: beside the whole bar of a run only from a stage of 1560 px). The stage's own controls
 * are one place, the same wherever a person is.
 * IN THE TOP BAR (`ModeButtons`): "Present" with its word, in both interfaces (a person who is about to show a
 * room looks at the top right first, and looks for the word), and "Distraction-free", which is AI
 * factory's. "Full screen" is a control of what the window shows, and that bar is short of room: it stands there
 * ONLY WHERE THE STAGE'S PAIR HAS GIVEN WAY, in AI factory, whose top bar had it before the pair came
 * (never fewer than before, never two). The style sheet's rule says where the pair gives way, the pair
 * says what that rule left of it, and this bar reads it (./stagePair.ts): no second measure of the stage.
 *
 * Each button reads its mode's name from the one table (`MODES`), and the two places read what a button shows
 * from the two hooks below, so that neither writes a tooltip or a pressed state of its own.
 */

/** What a mode's button shows now: its picture, what a press does (its tooltip) and whether the mode is on. */
interface ModeFace {
  icon: ReactNode
  tip: string
  on?: boolean
}

/**
 * "Full screen": lit and saying "Leave full screen" for as long as the page has the whole screen. Its picture is
 * not the frame with four corners: in the stage's bar that one is "Zoom to fit" (src/ui/ViewBar.tsx).
 */
function useFullScreenFace(): ModeFace {
  const wholeScreen = useSyncExternalStore(onScreenChanged, onScreen, () => false)
  return { icon: wholeScreen ? <Shrink /> : <Expand />, tip: wholeScreen ? LEAVE_FULL_SCREEN : MODES.fullScreen.title, on: wholeScreen }
}

/** "Present": its tooltip names what a press will present, the scenario in AI factory and the drawing in Basic. */
function usePresentFace(): ModeFace {
  const factory = useUI((s) => s.appMode === 'factory')
  const scenario = useScenarioName()
  return { icon: <Presentation />, tip: factory ? presentTip(scenario) : PRESENT_DRAWING_TIP }
}

interface ModeButtonProps {
  mode: ModeWords
  face: ModeFace
  /** The word on the button, where it is not the mode's name. */
  word?: string
}

/**
 * One mode's button in the top bar: its picture and its word, marked as the bar marks the words of its actions
 * (`chrome-top__word`). The word gives way when the bar runs short of room (./fit.ts measures where), so the
 * button also carries its name. Nothing is drawn for a command that is not registered: a greyed button for a
 * mode that does not exist would be a dead end.
 */
function ModeButton({ mode, face, word = mode.title }: ModeButtonProps) {
  const { registered } = useCommand(mode.command)
  if (!registered) return null
  return (
    <CommandButton
      command={mode.command}
      label={face.tip}
      aria-label={word}
      icon={face.icon}
      pressed={face.on}
      className="chrome-top__action modes-button"
      tooltipSide="bottom"
    >
      <span className="chrome-top__word">{word}</span>
    </CommandButton>
  )
}

/**
 * The modes' buttons in the top bar: "Present" (the owner did not find it as a picture low on the stage) and, in
 * AI factory, "Distraction-free", which takes this bar away with most of the windows (the status bar then says
 * how to bring them back: ./ModeStatus.tsx), and before them "Full screen" where the stage's pair has given way,
 * lit and saying "Leave full screen" for as long as the page has the whole screen, as on the stage. They stand
 * LEFT of the interface switch (src/ui/TopBar.tsx): right of the switch the bar is the same in both interfaces,
 * and the switch that was pressed stays under the pointer.
 *
 * How much of each the bar has room for is measured (./fit.ts). "PRESENT" KEEPS ITS WORD from a window of
 * 1280 px, whatever the drawing is called: the other gives way for it, then calm words beside the name, then
 * the name itself is cut. So it is for the picture of "Full screen" where it stands here, and for no other
 * button. The element around them is no box of its own (./modes.css); it is where the fit finds the bar.
 */
export function ModeButtons() {
  const factory = useUI((s) => s.appMode === 'factory')
  const present = usePresentFace()
  const fullScreen = useFullScreenFace()
  const fullScreenHere = useStagePairGaveWay() && factory
  const holder = useRef<HTMLDivElement>(null)
  // "Full screen" says another word while it is on, which is another width: fitted again when it changes.
  useModeButtonsFit(holder, `${factory ? 'all' : MODES.present.command} ${fullScreenHere ? fullScreen.tip : ''}`)
  return (
    <div className="modes-buttons" ref={holder}>
      {fullScreenHere && <ModeButton mode={MODES.fullScreen} face={fullScreen} word={fullScreen.tip} />}
      <ModeButton mode={MODES.present} face={present} />
      {factory && <ModeButton mode={MODES.buildOnly} face={{ icon: <Focus />, tip: MODES.buildOnly.title }} word={BUILD_ONLY_WORD} />}
    </div>
  )
}

/** One mode's button in the stage's bar: a picture with its tooltip and its key, as every button of that bar is. */
function StageModeButton({ mode, face }: { mode: ModeWords; face: ModeFace }) {
  const { registered } = useCommand(mode.command)
  if (!registered) return null
  return <CommandIconButton command={mode.command} icon={face.icon} label={face.tip} pressed={face.on} />
}

/**
 * The modes' buttons at the bottom right of the stage: "Full screen" first, "Present" last, in both
 * interfaces, a bar of their own on the row of the bar that holds the grid, the fit and the zoom and
 * straight beside it (src/ui/ViewBar.tsx). A BAR OF THEIR OWN, so that the view's two bars keep the width that
 * everything beside them is laid out for. While presenting no bar is on the stage; on the whole screen the
 * first says "Leave full screen". WHERE THE STAGE HAS NO ROOM FOR THEM BESIDE THE BAR OF A RUN THEY GIVE WAY
 * (./modes.css says where, and why it is these two): each has another home, the View menu and the top bar,
 * which is told here that they did (./stagePair.ts) and has "Full screen" from then on.
 */
export function StageModeButtons() {
  const fullScreen = useFullScreenFace()
  const present = usePresentFace()
  const bar = useRef<HTMLDivElement>(null)
  useSaysWhetherItGaveWay(bar)
  return (
    <Toolbar ref={bar} className="chrome-viewbar__bar modes-stage-buttons" aria-label={STAGE_MODES}>
      <StageModeButton mode={MODES.fullScreen} face={fullScreen} />
      <StageModeButton mode={MODES.present} face={present} />
    </Toolbar>
  )
}
