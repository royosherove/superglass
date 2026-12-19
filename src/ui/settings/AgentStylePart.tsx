import { useEffect, useRef, useState } from 'react'
import { formatCount } from '../../factory/words'
import { agentApi } from '../../remote/agent'
import type { AgentStyleGuide } from '../../remote/agent'
import { mayAskServer } from '../agent/agent'
import { Button, TextArea } from '../kit'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, PUT_BACK_OWN, STYLE_WHOSE } from './agentStyleWords'
import { askedPart } from './openAt'
import type { SettingsPart } from './part'

/** Said while the server is asked. */
const READING = 'Reading the style guide…'

/** Said on a page of plain hosting, which asks for no server (a request would only put an error in the console). */
const NO_SERVER_HERE = 'The style guide is kept by the app’s server, and this page has none behind it.'

/** Whose text the field shows and where its file lies, or what the agent is told of a file that cannot be told whole. */
function styleSays(held: AgentStyleGuide): string {
  const most = formatCount(held.most)
  if (held.problem === 'cut') return `The file ${held.file} is longer than ${most} letters: the agent is told these first ${most}, and a change made here keeps these alone.`
  if (held.problem === 'not-text') return `${held.file} is not a plain text file, so the agent is told the app’s own text. A change made here takes its place.`
  return held.own ? `This is the app’s own text. Change it, and yours is kept as the file ${held.file}.` : `Yours, kept as the file ${held.file}.`
}

/** Who hears that the server refused a keep: the dialog, which then has the part's rows in sight (./part.ts). */
const hearsRefusal = new Set<() => void>()

/** A failure in the server's own sentence. */
function sentenceOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The part "Agent's style guide" of Settings (what the agent is told can be changed here, and as a file on
 * disk as well): a field of several lines with what the chat's agent is
 * told about drawing. The text is the server's, a file of the workspace: it is read when the part is drawn and
 * kept when the field is left (a part of Settings has no "Save") or the dialog closes under a change. The rows
 * stand behind the part's heading and stay in the page while it is closed: the field keeps what was typed, and
 * the heading closed over the field is the field left. Where the server refuses a keep the heading opens again:
 * a text that was not kept is never left behind a closed heading.
 */
function AgentStylePart() {
  /** What the server holds, once it has answered. */
  const [held, setHeld] = useState<AgentStyleGuide | null>(null)
  const [draft, setDraft] = useState('')
  /** Why the server's text is not here, or why a change was not kept. */
  const [failed, setFailed] = useState<string | null>(null)
  /** The typed text that is not kept yet and the text the server holds, for the moment the part goes with the dialog. */
  const unkept = useRef<string | null>(null)
  const kept = useRef<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  const take = (style: AgentStyleGuide): void => {
    kept.current = style.text
    unkept.current = null
    setHeld(style)
    setDraft(style.text)
    setFailed(null)
  }
  /** Has the server make the style guide this text (null: the app's own) and shows what it then holds. */
  const set = (text: string | null): void => {
    agentApi.setStyle(text).then(take, (error: unknown) => {
      setFailed(`Not kept. ${sentenceOf(error)}`)
      // The press that left the field may have closed the heading over it: the sentence and the text are shown.
      hearsRefusal.forEach((tell) => tell())
    })
  }

  useEffect(() => {
    if (!mayAskServer()) return
    let here = true
    agentApi.style().then(
      (style) => here && take(style),
      (error: unknown) => here && setFailed(`The style guide is kept by the app’s server. ${sentenceOf(error)}`),
    )
    return () => {
      here = false
      // The dialog closed under a change (Esc leaves no field): it is kept as leaving the field would have kept it.
      if (unkept.current !== null && unkept.current !== kept.current) void agentApi.setStyle(unkept.current).catch(() => undefined)
    }
  }, [])

  // Settings was asked to open at this part (./openAt.ts) while its text was still on its way: the keyboard goes to the field as it comes.
  const there = held !== null
  useEffect(() => {
    if (!there || askedPart() !== AGENT_STYLE_PART_ID) return
    field.current?.closest('section')?.scrollIntoView({ block: 'start' })
    field.current?.focus({ preventScroll: true })
  }, [there])

  if (held === null) return <p className="settings__flag-whose">{failed ?? (mayAskServer() ? READING : NO_SERVER_HERE)}</p>
  const atOwn = held.own && held.problem === undefined && draft === held.text
  return (
    <>
      <p className="settings__flag-whose">{STYLE_WHOSE}</p>
      <TextArea
        ref={field}
        aria-label={AGENT_STYLE_TITLE}
        rows={6}
        maxRows={9}
        maxLength={held.most}
        value={draft}
        onChange={(text) => {
          unkept.current = text
          setDraft(text)
        }}
        onCommit={(text) => {
          if (text !== held.text) set(text)
        }}
      />
      <p className="settings__flag-whose" role="status">
        {failed ?? styleSays(held)}
      </p>
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={atOwn || undefined} onClick={() => !atOwn && set(null)}>
        {PUT_BACK_OWN}
      </Button>
    </>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * "Reset to defaults" brings back choices, each one press to make again, and never takes a person's text away.
 * The rows stand behind the heading, which says its own words alone: a person's text is in the field and nowhere
 * else, and the tab shows whole without a field of six lines.
 */
export const AGENT_STYLE_PART: SettingsPart = {
  id: AGENT_STYLE_PART_ID,
  title: AGENT_STYLE_TITLE,
  folds: true,
  onMustShow: (reader) => {
    hearsRefusal.add(reader)
    return () => void hearsRefusal.delete(reader)
  },
  Body: AgentStylePart,
  atDefaults: () => true,
  reset: () => undefined,
  onChange: () => () => undefined,
}
