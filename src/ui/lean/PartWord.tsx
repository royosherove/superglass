import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { ConnectorPartBody } from '../inspector/ConnectorPartBody'
import type { ConnectorPartId, ConnectorSelection } from '../inspector/connectorParts'
import { PartBody } from '../inspector/PartBody'
import type { PartId } from '../inspector/partNames'
import type { PartSelection } from '../inspector/shapeParts'
import { Button, Popover } from '../kit'
import { tabbables } from '../kit/focus'
import type { OpenPart } from './openPart'

/*
 * A WORD OF THE TOOL LINE THAT OPENS ONE PART OF WHAT A SHAPE HAS, in a panel above the word. What a shape has is
 * one list of parts (../inspector/shapeParts.tsx), which the page Properties and the dialog of a shape's options
 * draw; this panel is one more view of it. It mounts the part by the one way a view mounts a part
 * (../inspector/PartBody.tsx) and holds no field, no name and no rule of its own: every letter inside it is the
 * part's, and a field that is added to the part is in the panel too. OR ONE PART OF WHAT A CONNECTOR HAS, by the
 * same rule: the list of a connector's parts (../inspector/connectorParts.tsx), mounted by that list's one way
 * (../inspector/ConnectorPartBody.tsx).
 *
 * The panel is the kit's. It stays while one field after another is set; a press on the drawing closes it, and
 * so does Esc, which gives the keyboard back to the drawing (to the word, where the word was reached by the
 * keyboard). Which panel is open is kept by the holder of the words (./openPart.ts): one at the most, and for
 * what was pressed as it was opened alone.
 */

/** What the word opens: a part of the list of what a shape has, for the shapes that the list is asked of; or a part of the list of what a connector has, for the connectors that it is asked of. */
type Opens = { part: PartId; selection: PartSelection } | { part: ConnectorPartId; connectors: ConnectorSelection }

type PartWordProps = Opens & {
  /** The word on the button, which names the panel too. */
  word: string
  /** What the word says at a rest of the pointer, where it has more to say than its own name: handed none, it says nothing there. */
  says?: string
  /** Which panel is open above the line: the holder's, shared by its words. */
  panels: OpenPart
  /** Where the keyboard goes as the panel opens: into the first place of the part that matches. Where the part has no such place, or none is named, its first control takes the keyboard. */
  first?: string
}

/** The control of the part that takes the keyboard. */
function firstControl(part: HTMLElement, first: string | undefined): HTMLElement | undefined {
  const place = first === undefined ? null : part.querySelector<HTMLElement>(first)
  return (place === null ? undefined : tabbables(place)[0]) ?? tabbables(part)[0]
}

/**
 * The open panel's body, round the part as its list mounts it. The keyboard goes into it once: as it opens
 * where the part's fields are in the page, else as they come (the fields of a run are their view's, and are not
 * in the page before that view has brought them).
 */
function Part({ first, children }: Pick<PartWordProps, 'first'> & { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const fields = body.current
    if (fields === null) return
    const takesKeyboard = (): boolean => {
      const control = firstControl(fields, first)
      control?.focus({ preventScroll: true })
      return control !== undefined
    }
    if (takesKeyboard()) return
    const watch = new MutationObserver(() => {
      if (takesKeyboard()) watch.disconnect()
    })
    watch.observe(fields, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [first])
  // `insp-parts`: the class by which the sheet of the page Properties knows a view of the parts that is not the page, as the dialog of a shape's options wears it.
  return (
    <div ref={body} className="lean-part__body insp-parts">
      {children}
    </div>
  )
}

export function PartWord(props: PartWordProps) {
  const { word, says, part, panels, first } = props
  return (
    <Popover
      open={panels.part === part}
      onOpenChange={(open) => (open ? panels.open(part) : panels.close(part))}
      side="top"
      align="end"
      label={word}
      className="lean-part"
      trigger={
        <Button className="lean-pressed__button lean-pressed__opens" title={says}>
          {word}
        </Button>
      }
    >
      <Part first={first}>{'connectors' in props ? <ConnectorPartBody part={props.part} selection={props.connectors} /> : <PartBody part={props.part} selection={props.selection} />}</Part>
    </Popover>
  )
}
