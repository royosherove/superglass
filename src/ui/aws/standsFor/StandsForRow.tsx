import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { NAMED, ROW, STANDS_FOR_FACT, standsForKept, standsForLines, standsForShown, whyNotBound } from '../../../aws'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { setFact } from '../../factory/build/panel/shapeRows'
import { Field, TextField } from '../../kit'
import { rowAnswered, useRowAsked } from './ask'
import './standsFor.css'

/**
 * The row "Stands for" (docs/live-aws.md, "The binding"): what in an AWS account ONE shape is. It takes a pasted
 * ARN or one of the short forms, says in words what it read, and refuses what is none. By keys: Enter keeps,
 * Escape gives back, Backspace in the empty field takes the binding off. An account is shown by its last four
 * digits; the fact keeps it as pasted.
 *
 * `shape`: the one shape, or null where several are selected (the row is then greyed).
 */
export function StandsForRow({ shape }: { shape: ID | null }) {
  // A row is of one shape: what was typed for another is not carried over.
  return <Row key={shape ?? ''} shape={shape} />
}

function Row({ shape }: { shape: ID | null }) {
  const doc = useDoc((s) => s.doc)
  const node = shape === null ? undefined : doc.nodes[shape]
  const stored = node?.factory?.facts?.[STANDS_FOR_FACT] ?? ''
  const shown = standsForShown(stored)
  /** What is being typed: null while the field shows the fact. */
  const [draft, setDraft] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [inHand, setInHand] = useState(false)
  /** Escape gave the fact back: the field's leaving must not keep what was typed. */
  const givenBack = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const asked = useRowAsked()
  useEffect(() => {
    if (shape === null || asked !== shape) return
    input.current?.focus()
    input.current?.select()
    rowAnswered()
  }, [asked, shape])

  if (shape === null || !node) {
    return (
      <Field label={STANDS_FOR_FACT} stack hint={ROW.several} className="aws-stands-for">
        <TextField disabled value="" onChange={() => {}} />
      </Field>
    )
  }
  const full = whyNotBound(node)

  const keep = (typed: string) => {
    if (givenBack.current) return
    const kept = standsForKept(typed, stored)
    if ('refused' in kept) return setRefused(kept.refused)
    setDraft(null)
    setRefused(null)
    if (kept.fact !== stored) setFact([shape], STANDS_FOR_FACT, kept.fact)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      givenBack.current = true
      setDraft(null)
      setRefused(null)
    } else if (event.key === 'Backspace' && (draft ?? shown) === '' && stored !== '') {
      event.preventDefault()
      keep('')
    }
  }

  const lines = refused === null ? standsForLines(doc, shape) : []
  const hint = (
    <>
      {refused !== null && <span className="bf-note--bad" role="alert">{refused}</span>}
      {lines.map((line, at) => (
        <span key={at} className={line.warns ? 'bf-note--bad' : undefined} data-stands-for-says="">
          {line.text}
        </span>
      ))}
      {full !== null && <span>{full}</span>}
      {lines.length === 0 && full === null && refused === null && <span>{`${ROW.what} ${ROW.forms(NAMED)}`}</span>}
      {inHand && <span>{ROW.keys}</span>}
    </>
  )
  return (
    <Field label={STANDS_FOR_FACT} stack hint={hint} className="aws-stands-for">
      <TextField
        ref={input}
        value={draft ?? shown}
        invalid={refused !== null}
        disabled={full !== null}
        placeholder="arn:aws:… or stack:…"
        spellCheck={false}
        onChange={(text) => {
          setDraft(text)
          setRefused(null)
        }}
        onCommit={keep}
        onKeyDown={onKeyDown}
        onFocus={() => {
          givenBack.current = false
          setInHand(true)
        }}
        onBlur={() => setInHand(false)}
      />
    </Field>
  )
}
