import { useEffect, useMemo, useState } from 'react'
import { NO_SERVER, shownPath } from '../../api/connect'
import { liveWords } from '../../api/connectPrompt'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { saveToWorkspace } from '../../ui/agent/workspace'
import { connect, useConnect } from '../../ui/connect/store'
import { Button, Divider, Field, isImeKey, Row, Switch, TextField } from '../../ui/kit'
import { CopyLine } from '../../ui/kit/CopyLine'
import { download } from '../../persistence/files'
import { useCopy } from '../../ui/kit/useCopy'
import { connectLiveFeed, DEFAULT_FEED_URL, disconnectLiveFeed, emitFlowEvent, stopLiveEvents } from '../liveFeed'
import { EVENT_FILE, EVENT_FILE_SAYS, feedCommand, feedExample, feedSummary, NO_LINE_SAYS, SAVE_EVENT, socketNote } from './feedText'
import type { FeedExample } from './feedText'
import { useFeedNow } from './useFeedNow'
import './liveFeed.css'

/**
 * Live events, as one panel wherever it stands: the flow bar's popover in Basic, and the part "Live events" of
 * the dialog "Connect your own agent" in both interfaces. Where live events stand and how many came, the
 * switch that stops them, the two ways in, and an example that works on the diagram on screen.
 *
 * `popover`: it stands in a popover of its own, so it says its name and its address field takes the keyboard.
 * (No props at all is the dialog's way: a part's body there is drawn with none.)
 */
export function LiveFeedPanel({ popover = false }: { popover?: boolean } = {}) {
  const { feed, now } = useFeedNow()
  const doc = useDoc((s) => s.doc)
  const factory = useUI((s) => s.appMode === 'factory')
  const [address, setAddress] = useState(feed.url)
  const example = useMemo(() => feedExample(doc), [doc])
  const summary = feedSummary(feed, now)
  const note = socketNote(feed)
  /** The WebSocket is wanted: being reached, open, or being tried again. */
  const socketOn = feed.state !== 'off'

  const connectSocket = () => connectLiveFeed(address.trim() || DEFAULT_FEED_URL)

  return (
    <div className="livefeed">
      <div>
        {popover && <h2 className="livefeed__title">Live events</h2>}
        <p className="livefeed__text">
          Show what your system is really doing.{' '}
          {factory ? 'Events you send light the shapes and the connector they name.' : 'Events you send travel the diagram as packets, whether or not the data flow is playing.'}
        </p>
      </div>

      <div className="livefeed__status" role="status">
        <span className="livefeed__dot" data-tone={summary.tone} />
        <span>{summary.headline}</span>
        {summary.detail && <span className="livefeed__detail">{summary.detail}</span>}
      </div>
      <Switch checked={!feed.stopped} onChange={(shown) => stopLiveEvents(!shown)} label="Show live events" />

      <Divider />

      <ThroughApp example={example} />

      <Divider />

      <p className="livefeed__text">
        <strong>From a WebSocket of your own:</strong> connect this page to its address.
      </p>
      <Field label="WebSocket address" stack>
        <TextField
          {...(popover ? { 'data-autofocus': true } : {})}
          value={socketOn ? feed.url : address}
          onChange={setAddress}
          placeholder={DEFAULT_FEED_URL}
          // Not switched off while the WebSocket is on: the field would let go of the keyboard, and Escape
          // pressed after Enter would fall to the page and never close the popover.
          readOnly={socketOn}
          spellCheck={false}
          autoComplete="off"
          onKeyDown={(e) => {
            // While an input method is putting a word together, Enter accepts the word: the address is not
            // typed yet, so that press is not the one that connects.
            if (e.key !== 'Enter' || isImeKey(e.nativeEvent) || socketOn) return
            e.preventDefault()
            connectSocket()
          }}
        />
        {socketOn ? (
          <Button className="livefeed__action" onClick={disconnectLiveFeed}>
            Disconnect
          </Button>
        ) : (
          <Button className="livefeed__action" variant="primary" onClick={connectSocket}>
            Connect
          </Button>
        )}
      </Field>
      {note && (
        <p className="livefeed__note" data-tone={note.tone} role="status">
          {note.text}
        </p>
      )}

      <Divider />

      <p className="livefeed__text">Each message is one event, or a list of events. Shapes go by the name written on them.</p>
      <CopyLine text={example.json} label="Copy this message" />
      <Row justify="between">
        <span className="livefeed__hint">{exampleHint(example, factory)}</span>
        <Button className="livefeed__action" size="sm" disabled={!example.real} onClick={() => emitFlowEvent(example.event)}>
          Send it now
        </Button>
      </Row>

      <p className="livefeed__text">The same from the browser console, or from a script on this page:</p>
      <CopyLine text={example.script} label="Copy this line" />
    </div>
  )
}

/** What stands beside "Send it now": how to try it, or what else an event may say (packets are Basic's alone). */
function exampleHint(example: FeedExample, factory: boolean): string | null {
  if (!example.real) return 'Connect two shapes to try it here.'
  return factory ? null : 'Add "count" for more packets, "color" to tint them.'
}

/**
 * The first way in, through the server behind this page: nothing to connect where the diagram is the
 * workspace's; the door to the workspace where it lives in the browser; and where no server runs, that.
 */
function ThroughApp({ example }: { example: FeedExample }) {
  const known = useConnect((s) => s.known)
  const facts = useConnect((s) => s.facts)
  const id = useRemote((s) => s.documentId)
  const name = useDoc((s) => s.doc.name)
  const [saving, setSaving] = useState(false)
  // The status on the top bar keeps asking the server; where no status is drawn the panel asks as it opens.
  useEffect(() => void connect.look(false), [])

  if (!known) return null
  if (facts === null) return <p className="livefeed__text">{NO_SERVER}.</p>
  if (id === null) {
    const save = () => {
      setSaving(true)
      saveToWorkspace()
        .catch((error: unknown) => useUI.getState().toast(error instanceof Error ? error.message : String(error), 'error'))
        .finally(() => setSaving(false))
    }
    return (
      <Row justify="between">
        <span className="livefeed__text">This diagram lives only in this browser: events sent through the app cannot reach it.</span>
        <Button className="livefeed__action" size="sm" disabled={saving} onClick={save}>
          Save to the workspace
        </Button>
      </Row>
    )
  }
  const command = feedCommand(example, facts, id)
  return (
    <>
      <p className="livefeed__text">
        <strong>Through this app:</strong> an agent or a script on this computer sends events to {facts.address}. Nothing to connect.
      </p>
      {command.line === undefined ? (
        <p className="livefeed__text">{NO_LINE_SAYS}</p>
      ) : (
        <>
          <CopyLine text={command.line} shown={shownPath(command.line, facts.home)} label="Copy this command" />
          {command.said !== undefined && <p className="livefeed__text">{command.said}</p>}
          {command.fromFile && <p className="livefeed__text">{EVENT_FILE_SAYS}</p>}
        </>
      )}
      <Row justify="end">
        {command.fromFile && (
          <Button className="livefeed__action" size="sm" onClick={() => download(EVENT_FILE, `${example.json}\n`)}>
            {SAVE_EVENT}
          </Button>
        )}
        <CopyWords text={liveWords(facts, { id, name })} label="Copy what to tell your agent" />
      </Row>
    </>
  )
}

/** A button that copies words too long to show here: its name says what they are, and then how the copy went. */
function CopyWords({ text, label }: { text: string; label: string }) {
  const { copied, copy } = useCopy(text)
  return (
    <Button className="livefeed__action" size="sm" onClick={() => void copy()}>
      {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Not copied: the browser did not allow it' : label}
    </Button>
  )
}
