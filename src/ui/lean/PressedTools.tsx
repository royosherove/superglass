import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { commandUnavailable } from '../../commands/meta'
import { liveChord, onCommandsChanged, runCommand } from '../../commands/registry'
import { LINE_LOOK_HOLDS, LOOK_HOLDS, MORE, WHAT_IT_DOES, WHAT_IT_IS } from '../../factory/words/leanLines'
import { asSentence } from '../../model/shapeWords'
import type { EdgeItem, NodeItem } from '../../model/types'
import { showProperties } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { useSelectedEdges, useSelectedNodes } from '../../store/selectors'
import { shapeOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { placeOf } from '../chrome/leanPlace'
import { BREAKPOINT } from '../breakpoints/ids'
import { useCommand } from '../chrome/useCommand'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import type { ConnectorSelection } from '../inspector/connectorParts'
import { PART, PART_TITLE } from '../inspector/partNames'
import type { PartSelection } from '../inspector/shapeParts'
import { Button, MenuButton, Tooltip } from '../kit'
import { wordsStand } from '../shapeColours/door'
import { FOLDED_TOOLS } from '../stageRoom/FoldedTools'
import { connectorName } from '../whatIs/facts'
import { count, shapeName } from '../wrap/words'
import { pressedMoreList } from './moreRows'
import { useOpenPart } from './openPart'
import { PartWord } from './PartWord'
import { pressedConnectors, pressedParts, pressedWords } from './pressed'
import type { PressedWord } from './pressed'
import { saysOf } from './saysOf'

/*
 * THE WORDS OF WHAT IS PRESSED, at the right end of the simple UI's (UI-v2's) tool line (./ToolLine.tsx): the
 * bar of tools stands over what is pressed as in the classic UI, and the simple UI holds the first words of
 * what is pressed here beside it, in one holder that a screen reader names as it names the bar's folded
 * button. Which words stand in which place is ./pressed.ts's.
 *
 * Two words open, in a panel above them, one part of what the pressed shape has, as the page Properties shows
 * it (./PartWord.tsx). “What it does”: what the shape does in a run, the part that the page titles “In a run”,
 * the keyboard in “At once”; at a rest of the pointer it says nothing: the word is the one name of its panel.
 * “Look”: the shape's colours, the size and weight of its name and how see-through it is, under the page's own
 * title of that part, the keyboard in its first field; at a rest it says what the panel holds. Over slots a
 * third word stands between them, “What it needs”: the part of that title, the keyboard in its first control; at
 * a rest it says nothing. One panel is open at the most: opening one closes the other.
 *
 * Over several shapes “Put in…” leads, the button of its command, and no “Rename” stands: a name opens for one
 * shape. The two words open their part for all the pressed shapes: a choice takes for each of them. Shapes that
 * are pressed with connectors have the buttons alone: no part is of both kinds.
 *
 * Over pressed connectors the two words open parts of what a connector has, as that page shows them. “What it
 * is”: what the connector is in a run, the part that the page titles “In a run”, whose first row the page names
 * “This is”; at a rest it says nothing. “Look”: the look of the line, under the page's title of that part; at a
 * rest it says what the panel holds. No “Rename” stands there: a connector's label opens by its key and by a
 * double press.
 *
 * They stand for as long as something is pressed, through a drag, a typed name and another tool in the hand:
 * the line does not flip while a person works. Under a dialog of the interface's store and while a diagram is
 * on its way they rest: the holder is `inert`, so no press of the pointer, no key and no screen reader reaches a
 * word, and it is drawn grey (./lean.css).
 *
 * While they stand over shapes, “Background and text colours…” opens the panel of “Look” for the pressed shapes,
 * and where the line holds no such word (where a run is read, and with connectors beside the shapes) the page
 * Properties: they lay a door of their own, which leads the door of the chip on the bar for as long as they
 * stand (../shapeColours/door.ts), so that command opens one thing while the bar comes and goes. Over connectors
 * alone no door is laid: the bar over a connector has no such chip, and the command rests there in both
 * interfaces.
 */

/** The commands of the four words that are buttons. */
const COMMAND_OF = { putIn: 'shape.putIn', rename: 'edit.text', delete: 'edit.delete', breakpoint: BREAKPOINT } as const satisfies Partial<Record<PressedWord, string>>
/** The row “At once” of the rows of a run, by the name that the Build view gives a row: its run property, then the kind of its field. */
const AT_ONCE = '[data-build-row^="workers:"]'
const isCommand = (word: PressedWord): word is keyof typeof COMMAND_OF => word in COMMAND_OF
/** The words that open a part of what is pressed. */
type OpensPart = Exclude<PressedWord, 'more' | keyof typeof COMMAND_OF>
const opensPart = (word: PressedWord): word is OpensPart => word !== 'more' && !isCommand(word)

/**
 * What a word that opens a part hands to ./PartWord.tsx: the part and what is pressed, as the part's list is
 * asked; the word on the button; what it says at a rest (nothing where none is named); and where the keyboard
 * goes as the panel opens (into the part's first control where no place is named). “Look” stands under the page
 * Properties' own title of the part: over a shape it opens the shape's colours, over connectors their line.
 */
function partOf(word: OpensPart, shapes: PartSelection, connectors: ConnectorSelection) {
  switch (word) {
    case 'does':
      return { part: PART.run, word: WHAT_IT_DOES, first: AT_ONCE, selection: shapes }
    case 'needs':
      return { part: PART.needs, word: PART_TITLE.needs, selection: shapes }
    case 'is':
      return { part: CONNECTOR_PART.run, word: WHAT_IT_IS, connectors }
    case 'look':
      return connectors.ids.length > 0 ? { part: CONNECTOR_PART.line, word: PART_TITLE.colours, says: LINE_LOOK_HOLDS, connectors } : { part: PART.colours, word: PART_TITLE.colours, says: LOOK_HOLDS, selection: shapes }
  }
}

/**
 * What the head of “More” calls what is pressed: one shape by its name; one connector as its card names it, by
 * the first line of its own words or by the two shapes it joins; several things by their numbers, the shapes
 * before the connectors. A name is the one that the stage draws: the list is made at the press that opens it.
 */
function pressedName(shapes: readonly NodeItem[], connectors: readonly EdgeItem[]): string {
  const { doc } = useDoc.getState()
  if (shapes.length === 1 && connectors.length === 0) return shapeName(shapeOnStage(doc, shapes[0]))
  const named = shapes.length === 0 && connectors.length === 1 ? connectorName(withShapesOnStage(doc), connectors[0]) : ''
  if (named) return named
  const counted = [shapes.length > 0 ? count(shapes.length, 'shape') : '', connectors.length > 0 ? count(connectors.length, 'connector') : '']
  return counted.filter((one) => one !== '').join(' and ')
}

/**
 * A word that is the button of its command and nothing else: the command's own title on it, its tip, its key,
 * its grey and its reason. The key is the one that the registry shows for the command: of its keys that work
 * now, the first on no function key. Where the command cannot run and says why (“Put in…” over shapes of two layers), the
 * word is greyed for a person and not disabled for the browser, as “Play” is (./ToolLine.tsx): the pointer and
 * the keyboard still reach it, its tip ends in the reason, and a press says the reason and runs nothing. A
 * press of the pointer leaves the keyboard on the drawing.
 */
function CommandWord({ command }: { command: string }) {
  const { title, enabled } = useCommand(command)
  const chord = useSyncExternalStore(onCommandsChanged, () => liveChord(command))
  const says = saysOf(command, title)
  const reason = enabled ? undefined : commandUnavailable(command)
  const why = reason ? asSentence(reason) : undefined
  return (
    <Tooltip content={why ? `${says} ${why}` : says} shortcut={chord}>
      <Button
        className="lean-pressed__button"
        aria-disabled={why !== undefined || undefined}
        data-command={command}
        disabled={!enabled && why === undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (why ? useUI.getState().toast(why) : void runCommand(command))}
      >
        {title}
      </Button>
    </Tooltip>
  )
}

export function PressedTools() {
  const place = useUI(placeOf)
  const selection = useUI((s) => s.selection)
  const rests = useUI((s) => s.dialog !== null || s.diagramTransition !== null)
  const shapes = useSelectedNodes()
  const lines = useSelectedEdges()
  const ofShapes = shapes.length > 0
  const pressed = useMemo(() => pressedParts(place, shapes), [place, shapes])
  const connectors = useMemo(() => pressedConnectors(place, lines), [place, lines])
  const words = pressedWords(place, selection)
  const panels = useOpenPart(ofShapes ? pressed : connectors, words.filter(opensPart).map((word) => partOf(word, pressed, connectors).part))
  const openPanel = panels.open
  const looks = words.includes('look')
  useEffect(() => (ofShapes ? wordsStand(looks ? () => openPanel(PART.colours) : showProperties) : undefined), [ofShapes, looks, openPanel])
  if (words.length === 0 || (!ofShapes && lines.length === 0)) return null
  return (
    <div className="lean-pressed" data-testid="lean-pressed" role="group" aria-label={FOLDED_TOOLS} inert={rests}>
      {words.map((word) =>
        word === 'more' ? (
          <MenuButton key={word} label={MORE} items={() => pressedMoreList(pressedName(shapes, lines))} side="top" align="end" className="lean-pressed__button lean-pressed__more" />
        ) : isCommand(word) ? (
          <CommandWord key={word} command={COMMAND_OF[word]} />
        ) : (
          <PartWord key={word} {...partOf(word, pressed, connectors)} panels={panels} />
        ),
      )}
    </div>
  )
}
