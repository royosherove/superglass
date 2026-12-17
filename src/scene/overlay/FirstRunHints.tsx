import { useSyncExternalStore } from 'react'
import { canonicalChord, getCommand, liveChord, onCommandsChanged } from '../../commands/registry'
import { isDark } from '../../model/colors'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { listKeyAdds } from '../../ui/chrome/hints'
import { saidInUse } from '../../ui/chrome/leanPlace'
import { useFootLineStands, useToolLineStands } from '../../ui/chrome/leanStands'
import { Kbd } from '../../ui/kit'
import { diagramPlace, quoteName } from './diagramPlace'

/**
 * What to do with an empty diagram, said once, in the middle of the stage, and gone with the first shape.
 * It never takes pointer events: the stage underneath is where the first shape is about to be drawn.
 *
 * An empty stage means one of two things. A new document: say how to start drawing. The inside of a shape,
 * which starts out empty the first time the shape is exploded: say where this is and how to get back out,
 * because a stage that has suddenly gone blank looks like the diagram has been lost.
 *
 * How to start drawing is said in the Basic interface only. In AI factory the card on the stage is the
 * invitation ("Start a factory", docs/design/ai-factory-spec.md, 8.7), and two invitations in two sets of
 * words would stand on one empty stage. Where this is, inside a shape, is said in both: no card says that.
 */

function isEmpty(nodes: Record<string, NodeItem>): boolean {
  for (const _ in nodes) return false
  return true
}

/**
 * The key to print for a command. The sentences are written around one key each; that key is shown as long as
 * the command really has it, otherwise the command's first key, so the hint can never name a dead key.
 */
function keyOf(commandId: string, expected: string): string {
  const keys = getCommand(commandId)?.keys ?? []
  if (keys.length === 0 || keys.some((k) => canonicalChord(k) === canonicalChord(expected))) return expected
  return keys[0]
}

/**
 * The key that leaves the inside of a shape. Esc does, whenever there is nothing else for it to cancel, and on
 * an empty diagram there never is. Should Esc ever be taken away, the command's own key is shown instead.
 */
function backKey(): string {
  const escapes = (getCommand('tool.cancel')?.keys ?? []).some((k) => canonicalChord(k) === 'Escape')
  return escapes ? 'Escape' : (liveChord('diagram.close') ?? 'Escape')
}

/** The last clause of the first line: where the simple UI's tool line stands, the interface in use names that line's first button in its place. */
const FROM_THE_LEFT = 'or drag a shape in from the left'

/**
 * The head of the first line where typing adds a shape, or null where the two keys are taught. The interface in
 * use is asked what the key of the list of commands does: where a typed letter starts the name of a shape it
 * answers that typing adds one and names no key, and R would open that list there, not arm a box.
 */
function typingAdds(): string | null {
  const listKey = liveChord('help.palette')
  if (!listKey) return null
  const said = saidInUse(listKeyAdds(listKey))
  return said.split(' ').includes(listKey) ? null : said
}

/** The same for the hint, read again whenever the registry tells of what the keys do: a choice of what a typed letter does, the switch of single-key shortcuts. */
const useTypingAdds = (): string | null => useSyncExternalStore(onCommandsChanged, typingAdds, () => null)

export function FirstRunHints({ hidden = false }: { hidden?: boolean }) {
  const empty = useDoc((s) => isEmpty(s.doc.nodes))
  const background = useDoc((s) => s.doc.settings.background)
  // Both null at the root. Picked one by one: each is a plain string, so nothing re-renders until one changes.
  const shape = useDoc((s) => diagramPlace(s.doc)?.shape ?? null)
  const parent = useDoc((s) => diagramPlace(s.doc)?.parent ?? null)
  const showUI = useUI((s) => s.showUI)
  const factory = useUI((s) => s.appMode === 'factory')
  const flat = useUI((s) => s.viewMode === '2d')
  // An armed shape means the first hint has been taken up; get out of the way of where it will be dropped.
  const placing = useUI((s) => s.placing !== null)
  // Drawn again as the simple UI's lines come and go: the first line's last clause is theirs to turn.
  useFootLineStands()
  useToolLineStands()
  const typed = useTypingAdds()

  if (!empty || !showUI || placing || hidden) return null

  // The words sit on the diagram's own background, which may be light under a dark interface or the other
  // way round, so they take the theme that reads on that background rather than the app's.
  const theme = isDark(background) ? 'dark' : 'light'

  if (shape !== null && parent !== null) {
    return (
      <div className="so-hints" data-theme={theme} data-testid="inside-diagram-hints">
        <p className="so-hints__title">This is the inside of {shape ? quoteName(shape, 40) : 'a shape'}</p>
        <ul className="so-hints__list">
          <li>Add shapes here to show what it is made of</li>
          <li>
            Press <Kbd chord={backKey()} /> to go back{parent ? ` to ${quoteName(parent, 40)}` : ''}
          </li>
        </ul>
      </div>
    )
  }

  if (factory) return null

  return (
    <div className="so-hints" data-theme={theme} data-testid="first-run-hints">
      <p className="so-hints__title">This diagram is empty</p>
      <ul className="so-hints__list">
        {/* R only arms the box (a click drops it where the pointer is); from the keyboard it is Enter that drops it,
            mid-stage, ready to be named. Both keys are named here because this hint is gone once R is pressed. */}
        <li>
          {typed ?? (
            <>
              Press <Kbd chord={keyOf('insert.roundedBox', 'R')} />, then <Kbd chord={keyOf('edit.drop', 'Enter')} />, to add a box and type
              its name
            </>
          )}
          , {saidInUse(FROM_THE_LEFT)}
        </li>
        <li>Double-click anywhere to add a box and start typing</li>
        <li>Drag from a dot on a shape to connect it to another</li>
        <li>Drop an SVG picture here to make a shape of it</li>
        {flat ? (
          <li>
            Press <Kbd chord={keyOf('view.3d', '3')} /> to walk around it in 3D
          </li>
        ) : (
          <li>
            Press <Kbd chord={keyOf('view.2d', '2')} /> to lay it flat again
          </li>
        )}
        <li>
          Press <Kbd chord={keyOf('help.palette', '/')} /> to find every command
        </li>
      </ul>
    </div>
  )
}
