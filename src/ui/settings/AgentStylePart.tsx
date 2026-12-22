import { useEffect, useRef, useState } from 'react'
import { useUI } from '../../store/uiStore'
import { formatCount } from '../../factory/words'
import type { AgentStyleGuide } from '../../remote/agent'
import { mayAskServer } from '../agent/agent'
import { KEEP_MINE, KEEP_THERE } from '../explain/words'
import { Button, TextArea, Tooltip } from '../kit'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, KEEP_THERE_WAITS, PUT_BACK_OWN, STYLE_WHOSE } from './agentStyleWords'
import { askedPart, openSettingsAt } from './openAt'
import type { SettingsPart } from './part'
import {
  chooseMine,
  chooseThere,
  choiceStands,
  closedOverRefusal,
  closingSendsAgain,
  draftRefused,
  forgetStyle,
  keepInBound,
  keepStyle,
  keepStyleDraft,
  keepThereRests,
  onStyleRefused,
  ownAskedOverDraft,
  readStyle,
  sendAgainOverWhatStood,
  styleOutOfSight,
  styleSeen,
  styleTyped,
  useStyleHeld,
} from './styleDraftHeld'

/** Said while the server is asked what the style guide is: where the part's field will stand, and in the dialog's foot while a closing asks (./closingKept.ts). */
export const READING_STYLE = 'Reading the style guide…'

/** Said on a page of plain hosting, which asks for no server (a request would only put an error in the console). */
const NO_SERVER_HERE = 'The style guide is kept by the app’s server, and this page has none behind it.'

/** Whose text the field shows and where its file lies, or what the agent is told of a file that cannot be told whole. */
function styleSays(held: AgentStyleGuide): string {
  const most = formatCount(held.most)
  if (held.problem === 'cut') return `The file ${held.file} is longer than ${most} letters: the agent is told these first ${most}, and a change made here keeps these alone.`
  if (held.problem === 'not-text') return `${held.file} is not a plain text file, so the agent is told the app’s own text. A change made here takes its place.`
  return held.own ? `This is the app’s own text. Change it, and yours is kept as the file ${held.file}.` : `Yours, kept as the file ${held.file}.`
}

/** A failure in the server's own sentence. */
function sentenceOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** How many of the part stand in the page: one that React takes out and lays again in the same breath has not gone. */
let standing = 0

/**
 * The part has gone from the page with Settings. A change that the server has not been asked to keep is sent as
 * leaving the field sends it, and where the server refuses it while no Settings stands, Settings comes back at
 * the part with the text. Over a text that was refused already Settings stays closed: the text is held. Where
 * a closing by a door would send it once more (./styleDraftHeld.ts `closingSendsAgain`), the part asks as a door
 * does (`sendAgainOverWhatStood`): a door that asked in this opening has the answer already, and no second
 * asking goes out. Settings opened again before the answer: that opening sees to the text. While the app's own
 * text, asked back over the typed one, is on its way (`ownAskedOverDraft`), nothing is sent: the typed text is
 * not sent behind the press that put it away, and it stays held where the server refuses that keep.
 */
function goneWithSettings(): void {
  const held = useStyleHeld.getState()
  styleOutOfSight()
  if (held.draft === null) return held.onItsWay ? undefined : forgetStyle()
  if (ownAskedOverDraft(held)) return
  if (!draftRefused(held)) {
    return void keepStyle(held.draft).then((kept) => {
      if (!kept && useUI.getState().dialog !== 'settings') openSettingsAt(AGENT_STYLE_PART_ID)
    })
  }
  if (!closingSendsAgain(held)) return closedOverRefusal()
  void sendAgainOverWhatStood().then(() => standing === 0 && closedOverRefusal())
}

/**
 * The part "Agent's style guide" of Settings (what the agent is told can be changed here, and as a file on
 * disk as well): a field of several lines with what the chat's agent is
 * told about drawing. The text is the server's, a file of the workspace: it is read when the part is drawn and
 * kept when the field is left (a part of Settings has no "Save") or Settings closes under a change. The rows
 * stand behind the part's heading and stay in the page while it is closed: the field keeps what was typed, and
 * the heading closed over the field is the field left. Where the server refuses a keep the heading opens again:
 * a text that was not kept is never left behind a closed heading. What the server holds and what a person
 * typed live beside the part (./styleDraftHeld.ts): a text that is not kept is in the field, marked as a field
 * that does not take its words, for as long as the page lives.
 */
function AgentStylePart() {
  const { server: held, draft, refusal, onItsWay, out } = useStyleHeld()
  /** Why the server's text is not here. */
  const [unread, setUnread] = useState<string | null>(null)
  /** The server has said what it holds since the part was drawn. */
  const [read, setRead] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!mayAskServer()) return
    let here = true
    standing++
    readStyle().then(
      () => here && setRead(true),
      (error: unknown) => here && setUnread(`The style guide is kept by the app’s server. ${sentenceOf(error)}`),
    )
    return () => {
      here = false
      standing--
      queueMicrotask(() => standing === 0 && goneWithSettings())
    }
  }, [])

  // Settings was asked to open at this part (./openAt.ts) while its text was still on its way: the keyboard goes to the field as it comes.
  const there = held !== null
  useEffect(() => {
    if (!there || askedPart() !== AGENT_STYLE_PART_ID) return
    field.current?.closest('section')?.scrollIntoView({ block: 'start' })
    // Once the dialog has laid the keyboard where it opens: the text may be here before the dialog is.
    queueMicrotask(() => field.current?.focus({ preventScroll: true }))
  }, [there])

  // The text that an earlier closing left unkept is in sight once its tab shows and the server has said what
  // it holds, which the line under the field then tells: the heading stays open over the text, and the rows
  // are brought up where the tab is longer than its room. Asked after every drawing, since the tab is changed
  // above the part.
  const marked = draftRefused({ draft, refusal })
  const closedOver = marked && refusal?.closedOver === true
  useEffect(() => {
    if (!closedOver || !read || !field.current || field.current.closest('[hidden]') || useStyleHeld.getState().seen) return
    field.current.closest('section')?.scrollIntoView({ block: 'nearest' })
    styleSeen()
  })

  if (held === null) return <p className="settings__flag-whose">{unread ?? (mayAskServer() ? READING_STYLE : NO_SERVER_HERE)}</p>
  const atOwn = held.own && held.problem === undefined && draft === null
  const resting = keepInBound({ onItsWay })
  const thereRests = keepThereRests({ draft, onItsWay, out })
  return (
    <>
      <p className="settings__flag-whose">{STYLE_WHOSE}</p>
      <TextArea
        ref={field}
        aria-label={AGENT_STYLE_TITLE}
        rows={6}
        maxRows={9}
        maxLength={held.most}
        value={draft ?? held.text}
        invalid={marked}
        onChange={styleTyped}
        onCommit={(text) => {
          // A text that the server refused is sent again once it is changed, never by the field left as it is;
          // nor is the text over which the app's own was asked back, while that keep is out.
          if (text !== held.text && text !== refusal?.text && !ownAskedOverDraft(useStyleHeld.getState())) void keepStyle(text)
        }}
      />
      {/* A refusal is read as text, not as a note under the field. */}
      <p className={refusal ? 'settings__flag-whose settings__flag-not-kept' : 'settings__flag-whose'} role="status">
        {refusal?.says ?? styleSays(held)}
      </p>
      {/* The choice is over what the server holds now: it comes once the server has said so since Settings opened. */}
      {read && choiceStands({ draft, refusal }) && (
        <span className="settings__answers settings__flag-reset">
          {/* While an answer is on its way the two rest, greyed as the button under them: the field then holds what the server answers. A press asks the holder whether it rests. */}
          <Button size="sm" aria-disabled={resting || undefined} onClick={chooseMine}>
            {KEEP_MINE}
          </Button>
          {/* Greyed, it says why: to the pointer that rests on it, to the keyboard that comes to it, and so to a screen reader. Beside the button, where the words cover no line of the part. */}
          <Tooltip content={thereRests ? KEEP_THERE_WAITS : null} side="right">
            <Button size="sm" aria-disabled={thereRests || undefined} onClick={chooseThere}>
              {KEEP_THERE}
            </Button>
          </Tooltip>
        </span>
      )}
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={atOwn || undefined} onClick={() => !atOwn && void keepStyle(null)}>
        {PUT_BACK_OWN}
      </Button>
    </>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * "Reset this tab to defaults" brings back choices, each one press to make again, and never takes a person's text away.
 * The rows stand behind the heading, which says its own words alone: a person's text is in the field and nowhere
 * else, and the tab shows whole without a field of six lines.
 */
export const AGENT_STYLE_PART: SettingsPart = {
  id: AGENT_STYLE_PART_ID,
  title: AGENT_STYLE_TITLE,
  folds: true,
  mustShow: () => draftRefused(useStyleHeld.getState()),
  onMustShow: onStyleRefused,
  keepsAtClosing: keepStyleDraft,
  Body: AgentStylePart,
  atDefaults: () => true,
  reset: () => undefined,
  onChange: () => () => undefined,
}
