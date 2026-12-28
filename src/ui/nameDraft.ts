import { useLayoutEffect, useRef, useState } from 'react'

/**
 * The words in the field of a name, for every field that stands in the name's place while it is typed.
 *
 * Until something is typed they are the name as the drawing has it, followed while the field is open and whole
 * selected, so that the first letter takes its place; `typed` is null, and the field writes nothing however it is
 * left. From the first letter on they are what was typed, also where that is the name the field opened with.
 * The field takes the keyboard as it appears (`input` is its ref).
 */
export function useNameDraft(name: string) {
  const [typed, setTyped] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const followed = typed === null ? name : null

  useLayoutEffect(() => input.current?.focus(), [])
  useLayoutEffect(() => {
    if (followed !== null) input.current?.select()
  }, [followed])

  return { input, value: typed ?? name, onChange: setTyped, typed }
}
