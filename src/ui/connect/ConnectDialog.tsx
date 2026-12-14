import { Check, Copy, HardDriveUpload, ServerOff, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AGENT_KINDS, agentReach, connectSteps, LIKE_THE_CHAT, NETWORK_WARNING, NO_SERVER, notBuilt, notTriedWith, shownPath } from '../../api/connect'
import type { AgentKind, ConnectFacts } from '../../api/connect'
import { connectPrompt, openHere } from '../../api/connectPrompt'
import type { PromptDiagram } from '../../api/connectPrompt'
import { useKeeping } from '../../persistence/status'
import { useRemote } from '../../remote/status'
import { LiveFeedPanel } from '../../sim/bar/LiveFeedPanel'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { practising } from '../agent/asking'
import { LOOKING_FOR_SERVER } from '../agent/history/words'
import { SERVE_COMMAND } from '../agent/words'
import { saveToWorkspace } from '../agent/workspace'
import { Button, Dialog, Segmented, StatusLine, TabPanel, Tabs } from '../kit'
import { CopyLine } from '../kit/CopyLine'
import { useCopy } from '../kit/useCopy'
import { connect, useConnect } from './store'
import type { ConnectPart } from './store'
import * as say from './words'
import './connect.css'

/**
 * The dialog behind the status on the top bar, Help, the Agent menu and the list of commands: whether an agent
 * of the person's own can connect, the prompt to give it, and what sets it up once. Mounted only while open.
 */

const KINDS = (Object.keys(AGENT_KINDS) as AgentKind[]).map((value) => ({ value, label: AGENT_KINDS[value].name }))

const warning = (words: string): ReactNode => (
  <StatusLine tone="danger" icon={<TriangleAlert />}>
    {words}
  </StatusLine>
)

/** No server behind the page: the Agent tab's own words, the one command that starts it, and the press that looks again. */
function NoServer() {
  const checking = useConnect((s) => s.checking)
  return (
    <>
      <h3 className="connect__head">
        <ServerOff aria-hidden="true" />
        {NO_SERVER}
      </h3>
      <p>{say.IN_THE_FOLDER}</p>
      <div className="connect__row">
        <CopyLine text={SERVE_COMMAND} label={say.COPY_COMMAND} autoFocus />
        {/* While it looks the button stays and keeps the keyboard: one that is switched off drops it to the page. */}
        <Button size="sm" aria-disabled={checking || undefined} onClick={() => void (checking || connect.look(true, true))}>
          {checking ? say.CHECKING : say.CHECK_AGAIN}
        </Button>
      </div>
      <p>{say.KEPT_IN_BROWSER}</p>
    </>
  )
}

/** The door for a diagram that lives in the browser: the Agent tab's own save, called and never copied. */
function SaveToWorkspace() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = (): void => {
    if (saving) return
    setSaving(true)
    setError(null)
    saveToWorkspace()
      // The server reads again which diagrams are open: the prompt then names this one.
      .then(() => connect.look(false, true))
      .catch((problem: unknown) => setError(problem instanceof Error ? problem.message : String(problem)))
      .finally(() => setSaving(false))
  }
  return (
    <>
      <div className="connect__row">
        <p>{say.BROWSER_ONLY}</p>
        <Button variant="primary" icon={<HardDriveUpload />} aria-disabled={saving || undefined} data-autofocus="" onClick={save}>
          {saving ? say.SAVING : say.SAVE}
        </Button>
      </div>
      {error !== null && warning(error)}
    </>
  )
}

/** The prompt in a box that scrolls, as a room may read it (folders from `~`), and the button that copies it whole. */
function Prompt({ facts, diagram, takesKeyboard }: { facts: ConnectFacts; diagram: PromptDiagram; takesKeyboard: boolean }) {
  const prompt = connectPrompt(facts, diagram)
  const shown = shownPath(prompt, facts.home)
  const box = useRef<HTMLPreElement>(null)
  const { copied, says, copy } = useCopy(prompt, box)
  return (
    <>
      <pre ref={box} className="connect__prompt" tabIndex={0} aria-label={say.THE_PROMPT}>
        {shown}
      </pre>
      <div className="connect__row">
        <p className="connect__quiet">
          {diagram === null && `${say.NEW_DIAGRAM} `}
          {shown !== prompt && say.FULL_PATH}
        </p>
        <Button variant="primary" icon={copied === 'yes' ? <Check /> : <Copy />} {...(takesKeyboard ? { 'data-autofocus': '' } : {})} onClick={() => void copy()}>
          {says ?? say.COPY_PROMPT}
        </Button>
      </div>
    </>
  )
}

/** What sets an agent up once, by its kind: each a line with its Copy. */
function Steps({ facts }: { facts: ConnectFacts }) {
  const [kind, setKind] = useState<AgentKind>('claude')
  return (
    <>
      <h3 className="connect__head">{say.SET_UP_ONCE}</h3>
      <Segmented fill aria-label={say.YOUR_AGENT} value={kind} onChange={setKind} options={KINDS} />
      {connectSteps(facts, kind).map((step) => (
        <div key={step.id} className="connect__step" data-step={step.id}>
          <h4 className="connect__step-title">
            {step.title}
            {!step.tried && <span className="connect__untried">{notTriedWith(AGENT_KINDS[kind].name)}</span>}
          </h4>
          <CopyLine text={step.line} shown={shownPath(step.line, facts.home)} label={`Copy: ${step.title.toLowerCase()}`} />
          {step.note !== undefined && <p className="connect__quiet">{shownPath(step.note, facts.home)}</p>}
        </div>
      ))}
    </>
  )
}

/** Which of its faces the part shows; the keyboard goes to the face's own button when the face changes. */
type Face = 'looking' | 'no-server' | 'browser' | 'practice' | 'workspace'

function AgentPart() {
  const facts = useConnect((s) => s.facts)
  const known = useConnect((s) => s.known)
  const at = useConnect((s) => s.at)
  const id = useRemote((s) => s.documentId)
  const title = useDoc((s) => s.doc.name.trim())
  const practice = useKeeping(practising)
  const face: Face = !known ? 'looking' : facts === null ? 'no-server' : id !== null ? 'workspace' : practice ? 'practice' : 'browser'

  const root = useRef<HTMLDivElement>(null)
  const shownFace = useRef(face)
  useEffect(() => {
    if (shownFace.current === face) return
    shownFace.current = face
    root.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [face])

  if (facts === null) {
    return (
      <div ref={root} className="connect__part" data-connect-face={face}>
        {face === 'looking' ? <StatusLine busy>{LOOKING_FOR_SERVER}</StatusLine> : <NoServer />}
      </div>
    )
  }
  const diagram = id === null ? null : { id, name: facts.open.find((open) => open.id === id)?.name ?? (title || id) }
  const unbuilt = notBuilt(facts)
  return (
    <div ref={root} className="connect__part" data-connect-face={face}>
      {unbuilt !== null && warning(shownPath(unbuilt, facts.home))}
      <p className="connect__state">{agentReach(facts, at).detail}</p>
      {facts.reach === 'network' && warning(NETWORK_WARNING)}
      <p>{LIKE_THE_CHAT}</p>
      {diagram !== null ? <p className="connect__open">{openHere(diagram)}</p> : face === 'practice' ? <p>{say.PRACTICE}</p> : <SaveToWorkspace />}
      <Prompt facts={facts} diagram={diagram} takesKeyboard={face !== 'browser'} />
      <Steps facts={facts} />
      <p className="connect__quiet">{say.TO_STOP}</p>
    </div>
  )
}

interface Part {
  value: ConnectPart
  label: string
  Body: () => ReactNode
}

/** The dialog's parts, in their order: the kit's tabs are drawn where there are two. */
const PARTS: readonly Part[] = [
  { value: 'agent', label: say.PART_AGENT, Body: AgentPart },
  { value: 'live', label: 'Live events', Body: LiveFeedPanel },
]

function OpenConnectDialog() {
  const asked = useConnect((s) => s.part)
  // A part that the list does not hold is the first.
  const part = PARTS.find((item) => item.value === asked) ?? PARTS[0]
  return (
    <Dialog open onClose={() => useUI.getState().openDialog(null)} title={say.DIALOG_TITLE} width={640} className="connect">
      {PARTS.length > 1 ? (
        <>
          <Tabs id="connect" aria-label={say.DIALOG_TITLE} value={part.value} onChange={(value) => useConnect.setState({ part: value })} tabs={PARTS.map(({ value, label }) => ({ value, label }))} />
          <TabPanel tabs="connect" value={part.value}>
            <part.Body />
          </TabPanel>
        </>
      ) : (
        <part.Body />
      )}
    </Dialog>
  )
}

export function ConnectDialog() {
  const open = useUI((s) => s.dialog === 'connect')
  return open ? <OpenConnectDialog /> : null
}
