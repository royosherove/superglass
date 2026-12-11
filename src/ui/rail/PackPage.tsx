import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { PackFacts } from '../../model/packFacts'
import { plural } from '../chrome/statusText'
import { Button, isImeKey } from '../kit'
import { stepIndex } from './library'
import { pickRowId } from './pick'
import type { PickEntry } from './pick'
import { PickList } from './PickList'
import type { PickListProps } from './PickList'
import { useCutEdges } from './useCutEdges'

export interface PackPageProps extends Pick<PickListProps, 'onPress' | 'onCarry' | 'onPick'> {
  /** What the pack's own files say of it. */
  facts: Pick<PackFacts, 'name' | 'about' | 'use' | 'together'>
  /** Its shapes in the catalogue's order, each as the Library draws it. */
  shapes: readonly PickEntry[]
  /** Id of the shape the place tool is armed with, or null. */
  armed: string | null
  /** A key asked for the page: the keys go on at its rows. */
  takesKeys: boolean
  /** Brings the shapes back. */
  onBack: () => void
  /** A character was typed on the page: it goes on in the search field. */
  onType: (character: string) => void
}

/**
 * A pack's page: what the pack is, when to use it, how its shapes go together and what each shape means. It
 * stands in the Library in place of the shapes. Every word is the pack's own and is laid as text; a row takes
 * its shape in hand as a row of the list does.
 */
export function PackPage({ facts, shapes, armed, takesKeys, onPress, onCarry, onPick, onBack, onType }: PackPageProps) {
  const id = useId()
  const rowsId = `${id}-rows`
  const body = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  /** The lit row. None until the pointer or a key is on one; a page that a key asked for opens on its first. */
  const [active, setActive] = useState(takesKeys ? 0 : -1)
  const [keyboard, setKeyboard] = useState(takesKeys)
  const goesOn = useCutEdges(body, true, shapes.length)

  useEffect(() => {
    // Without rolling: the page opens at its head, and the rows that take the keys stand under what the pack says.
    if (takesKeys) rows.current?.focus({ preventScroll: true })
  }, [takesKeys])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') {
      // Esc goes back to the shapes; the Library around the page stays open until the next one.
      e.preventDefault()
      e.stopPropagation()
      onBack()
    } else if (e.key.length === 1 && e.key !== ' ') {
      // Space presses the button it is on. Any other character is a word begun: the search field has it.
      e.preventDefault()
      onType(e.key)
    }
  }

  /** With the keyboard on the rows: Up and Down walk them, Enter takes the lit shape in hand. */
  const onRowsKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const lit = shapes[active]
    if (step !== 0) {
      const next = stepIndex(shapes.length, active, step)
      // On its first row the page stands at its head again, as it opened: what the pack says is over that row.
      if (next === 0 && body.current) body.current.scrollTop = 0
      setActive(next)
      setKeyboard(true)
    } else if (e.key === 'Enter' && lit) {
      // With Shift, what Enter arms stays armed, as in the list of shapes.
      onPick(lit, e.shiftKey)
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div className="rail-pack" role="group" aria-labelledby={`${id}-name`} data-pack-page="" onKeyDown={onKeyDown}>
      <h3 id={`${id}-name`} className="rail-pack__name">
        {facts.name}
      </h3>
      <div ref={body} className="rail-pack__body" data-more-above={goesOn.above || undefined} data-more-below={goesOn.below || undefined} onScroll={goesOn.measure}>
        <p id={`${id}-about`}>{facts.about}</p>
        {facts.use && (
          <>
            <h4>When to use it</h4>
            <p>{facts.use}</p>
          </>
        )}
        {facts.together && (
          <>
            <h4>How the shapes go together</h4>
            <p>{facts.together}</p>
          </>
        )}
        <h4 id={`${id}-count`}>{plural(shapes.length, 'shape')}</h4>
        <PickList
          ref={rows}
          id={rowsId}
          tabIndex={0}
          aria-labelledby={`${id}-name ${id}-count`}
          aria-describedby={`${id}-about`}
          aria-activedescendant={active >= 0 ? pickRowId(rowsId, active) : undefined}
          sections={[{ rows: shapes.map((entry, index) => ({ entry, index })) }]}
          active={active}
          keyboard={keyboard}
          armedId={armed}
          onHover={(at) => {
            setActive(at)
            setKeyboard(false)
          }}
          onPress={onPress}
          onCarry={onCarry}
          onPick={onPick}
          onKeyDown={onRowsKeyDown}
          // The lit row wears the keyboard's mark while the rows have the keys, and only then: it is the one
          // sign of where they are (the list has no ring), so the keys that come here light the first row.
          onFocus={() => {
            setActive((lit) => Math.max(0, lit))
            setKeyboard(true)
          }}
          onBlur={() => setKeyboard(false)}
        />
      </div>
      <div className="rail-pack__foot">
        <Button size="sm" shortcut="Escape" onClick={onBack}>
          Back to all shapes
        </Button>
      </div>
    </div>
  )
}
