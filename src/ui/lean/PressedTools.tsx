import { useEffect, useMemo } from 'react'
import { LOOK_HOLDS, MORE, WHAT_IT_DOES } from '../../factory/words/leanLines'
import { showProperties } from '../../scene/overlay/showProperties'
import { useSelectedNodes } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { CommandButton } from '../chrome/CommandButton'
import { placeOf } from '../chrome/leanPlace'
import { useCommand } from '../chrome/useCommand'
import { PART, PART_TITLE } from '../inspector/partNames'
import type { PartId } from '../inspector/partNames'
import { MenuButton } from '../kit'
import { chipStands } from '../shapeColours/door'
import { FOLDED_TOOLS } from '../stageRoom/FoldedTools'
import { shapeName } from '../wrap/words'
import { pressedMoreList } from './moreRows'
import { useOpenPart } from './openPart'
import { PartWord } from './PartWord'
import { pressedParts, pressedWords } from './pressed'
import type { PressedWord } from './pressed'
import { saysOf } from './saysOf'

/*
 * THE WORDS OF WHAT IS PRESSED, at the right end of the simple UI's (UI-v2's) tool line (./ToolLine.tsx): where
 * the classic UI lays a bar of tools over a pressed shape, the simple UI lays nothing on the drawing and holds
 * the shape's first words here, in one holder that a screen reader names as it names the bar's folded button.
 * Which words stand in which place is ./pressed.ts's.
 *
 * Two words open, in a panel above them, one part of what the pressed shape has, as the page Properties shows
 * it (./PartWord.tsx). “What it does”: what the shape does in a run, the part that the page titles “In a run”,
 * the keyboard in “At once”; at a rest of the pointer it says nothing: the word is the one name of its panel.
 * “Look”: the shape's colours, the size and weight of its name and how see-through it is, under the page's own
 * title of that part, the keyboard in its first field; at a rest it says what the panel holds. One panel is
 * open at the most: opening one closes the other.
 *
 * They stand for as long as the shape is pressed, through a drag, a typed name and another tool in the hand:
 * the line does not flip while a person works. Under a dialog of the interface's store and while a diagram is
 * on its way they rest: the holder is `inert`, so no press of the pointer, no key and no screen reader reaches a
 * word, and it is drawn grey (./lean.css).
 *
 * While they stand, “Background and text colours…” opens the panel of “Look” for the pressed shape, and where
 * the line holds no such word (where a run is read) the page Properties: they lay the door that the chip of the
 * classic bar lays there (../shapeColours/door.ts), so that command never rests for a bar that this interface
 * does not draw.
 */

/** The commands of the two words that are buttons. */
const COMMAND_OF = { rename: 'edit.text', delete: 'edit.delete' } as const satisfies Partial<Record<PressedWord, string>>
/** The row “At once” of the rows of a run, by the name that the Build view gives a row: its run property, then the kind of its field. */
const AT_ONCE = '[data-build-row^="workers:"]'
/** The two words that open a part of what the shape has: the part, the word on the button, what it says at a rest (nothing where none is named), and where the keyboard goes as the panel opens (into the part's first control where no place is named). */
const PART_OF = {
  does: { part: PART.run, word: WHAT_IT_DOES, first: AT_ONCE },
  look: { part: PART.colours, word: PART_TITLE.colours, says: LOOK_HOLDS },
} as const satisfies Partial<Record<PressedWord, { part: PartId; word: string; says?: string; first?: string }>>
const opensPart = (word: PressedWord): word is keyof typeof PART_OF => word in PART_OF

/** A word that is the button of its command and nothing else: the command's own title on it, its tip, its grey and its reason. A press of the pointer leaves the keyboard on the drawing. */
function CommandWord({ command }: { command: string }) {
  const { title } = useCommand(command)
  return (
    <CommandButton command={command} label={saysOf(command, title)} keepFocus className="lean-pressed__button">
      {title}
    </CommandButton>
  )
}

export function PressedTools() {
  const place = useUI(placeOf)
  const selection = useUI((s) => s.selection)
  const rests = useUI((s) => s.dialog !== null || s.diagramTransition !== null)
  const shapes = useSelectedNodes()
  const [shape] = shapes
  const pressed = useMemo(() => pressedParts(place, shapes), [place, shapes])
  const words = pressedWords(place, selection)
  const panels = useOpenPart(pressed, words.filter(opensPart).map((word) => PART_OF[word].part))
  const openPanel = panels.open
  const looks = words.includes('look')
  useEffect(() => chipStands(looks ? () => openPanel(PART_OF.look.part) : showProperties), [looks, openPanel])
  if (words.length === 0 || shape === undefined) return null
  return (
    <div className="lean-pressed" data-testid="lean-pressed" role="group" aria-label={FOLDED_TOOLS} inert={rests}>
      {words.map((word) =>
        word === 'more' ? (
          <MenuButton key={word} label={MORE} items={() => pressedMoreList(shapeName(shape))} side="top" align="end" className="lean-pressed__button lean-pressed__more" />
        ) : opensPart(word) ? (
          <PartWord key={word} {...PART_OF[word]} selection={pressed} panels={panels} />
        ) : (
          <CommandWord key={word} command={COMMAND_OF[word]} />
        ),
      )}
    </div>
  )
}
