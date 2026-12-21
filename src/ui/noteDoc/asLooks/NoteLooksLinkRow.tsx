import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ADDRESS_TO_TYPE } from '../../explain/words'
import { Button, isImeKey, TextField } from '../../kit'
import { LINK_ROW, linkTo, REMOVE_LINK, SET_LINK } from '../noteDocWords'
import { FIELD_HOLDS } from './noteLooksLinkAddress'

export interface NoteLooksLinkRowProps {
  /** The words in hand, line by line: the row names them, since the page cannot show them selected while the field has the keyboard. */
  words: readonly string[]
  /** The address that those words wear, as the note holds it; null where they wear none. */
  address: string | null
  /** Enter in the field or a press on its button: the text of the field as it stands. Leaving the field lays nothing. */
  onLay: (text: string) => void
  onTakeOff: () => void
  /** Esc: the row goes and nothing is laid. */
  onClose: () => void
}

/**
 * The row of an address under the buttons of a note's look: one field and its button, and the button that takes
 * the link off where the words in hand wear one. It opens with the keyboard in the field and the address
 * selected, to be typed over. The address is a value of the field and of nothing else in the page.
 */
export function NoteLooksLinkRow({ words, address, onLay, onTakeOff, onClose }: NoteLooksLinkRowProps) {
  const [text, setText] = useState(address ?? ADDRESS_TO_TYPE)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])

  /** Esc in the field or on a button of the row closes the row alone: the dialog around it leaves a key that was taken. */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented || isImeKey(event.nativeEvent)) return
    event.preventDefault()
    onClose()
  }
  // Enter with Ctrl or Cmd stays the dialog's Done.
  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || isImeKey(event.nativeEvent)) return onKeyDown(event)
    event.preventDefault()
    onLay(text)
  }

  return (
    <div className="note-looks__link" role="group" aria-label={LINK_ROW} data-testid="note-looks-link" onKeyDown={onKeyDown}>
      <label className="note-looks__link-words" htmlFor={id}>
        {linkTo(words)}
      </label>
      <TextField id={id} ref={field} size="sm" className="note-looks__link-field" value={text} onChange={setText} onKeyDown={onFieldKey} maxLength={FIELD_HOLDS} spellCheck={false} autoComplete="off" inputMode="url" />
      <Button size="sm" onClick={() => onLay(text)}>
        {SET_LINK}
      </Button>
      {address !== null && (
        <Button size="sm" onClick={onTakeOff}>
          {REMOVE_LINK}
        </Button>
      )}
    </div>
  )
}
