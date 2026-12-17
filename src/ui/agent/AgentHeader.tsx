import { Copy, Ellipsis, FolderOpen, History, Paperclip, ScrollText, SlidersHorizontal, SquarePen, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { TAB_REQUEST } from '../../api/describeRepo'
import { runCommand } from '../../commands/registry'
import { openDiagramName } from '../../model/diagrams'
import type { AgentOption } from '../../remote/agent'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, IconButton, isImeKey, MenuButton, Select, StatusLine, TextField, Tooltip } from '../kit'
import { AGENT_STYLE_PART_ID, STYLE_GUIDE_ROW } from '../settings/agentStyleWords'
import { CONNECTIONS_PART_ID } from '../settings/connectionsWords'
import { openSettingsAt } from '../settings/openAt'
import { FieldContext } from '../kit/fieldContext'
import { chooseAgentSetting, focusAgentChat, goToAgentFolder, noChoiceWords } from './actions'
import { folderFromDialog, sayDialogIsOpen } from './folderDialog'
import { agent, useAgent } from './agent'
import { copyConversation } from './copy'
import { openChatHistory } from './history/open'
import { CHAT_HISTORY_ROW, COPY, HISTORY, HISTORY_DOES, historyGreyed, NEW_CHAT, newChatDoes, NOTHING_TO_CLEAR, whatIsLeft } from './history/words'
import { useLiveChord } from '../chrome/useCommand'
import { folderText, noteIsAway } from './folderMemory'
import { linesLeft } from './linesLeft'
import { agentPick, PICK_WORDS, settingPick } from './picks'
import { RecentFolderList } from './RecentFolderList'
import { offeredFolders, recentFolders, recentRowId } from './recentFolders'
import type { RecentFolders } from './recentFolders'
import { FolderNote, HeadNote } from './States'
import { canAnswer, effortInUse, folderInUse, folderRefused, harnessInUse, modelInUse, refusalWaits } from './store'
import { putInMessageBox } from './suggestions'
import { useTabIsLow } from './tabLow'
import { aboutTutorial } from './aboutTutorial'
import { WebRow } from './WebRow'
import { ADD_FILES_ROW, answeredBy, AS_SET_UP, cannotAnswerWords, CHOOSE_A_FOLDER, DESCRIBE_REPO, describeRepoDoes, FOLDER, FOLDER_DESCRIPTION, FOLDER_FIELD, FOLDER_ROW, folderSetWords, SET_IT_UP, SET_IT_UP_DOES } from './words'
import './settings.css'

export interface AgentHeaderProps {
  /** What the chat is about: the workspace diagram's id, or the key of the tutorial's chat. */
  diagram: string
  /** The title of the tutorial the chat is about, in the place of a diagram; null for a diagram's chat. */
  tutorial?: string | null
  /** True when the chat has something in it (New chat has something to clear). */
  started: boolean
}

/** No list: an agent that offers no choice, or no agent at all. */
const NO_OPTIONS: AgentOption[] = []

/** No rows under the folder's field: the list of recent folders is away. */
const NO_FOLDERS: RecentFolders = []

interface SettingProps {
  which: 'model' | 'effort'
  /** The word in front of the select, and the select's name. */
  word: string
  /** The name of the agent in use, or null when the server offers none. */
  agentName: string | null
  /** True when the agent in use can answer as things stand: one that cannot is not said to answer. */
  answers: boolean
  /** The agent's list of this kind; empty where it offers no choice. */
  list: readonly AgentOption[]
  /** The option in use, or null for "as it is set up". */
  chosen: AgentOption | null
  onChoose: (id: string | null) => void
}

/**
 * A select with a description: the words of the element `describedBy` are said after the select's own, to a
 * screen reader. (The kit's select takes its description from the field it stands in; this is that field.)
 */
function Described({ by, children }: { by: string; children: ReactNode }) {
  return <FieldContext.Provider value={{ labelId: by, hintId: by }}>{children}</FieldContext.Provider>
}

/**
 * The model, or the effort: its word and its select. The place is there for every agent, and it is one select
 * the whole time: where the agent in use has no such list it is switched off and says "Its own". Why there is
 * nothing to choose is the select's description (a screen reader says it with the select) and what a resting
 * pointer is told; where there is a choice the pointer is told the whole name of what is chosen (a long one is
 * cut in the select). The description is there for every agent, empty where there is nothing to say, so that it
 * neither comes nor goes with a choice; it is an element that is not drawn at all (a description is read from
 * one all the same), so that what it says changes no pixel of the header.
 */
function Setting({ which, word, agentName, answers, list, chosen, onChoose }: SettingProps) {
  const whyId = useId()
  const pick = settingPick(which, agentName, list, chosen, onChoose)
  const offered = !pick.disabled
  const why = offered || agentName === null ? '' : noChoiceWords(agentName, which, answers)
  const says = offered ? (chosen?.name ?? `${AS_SET_UP}: the ${which} ${agentName} is set up with`) : why || undefined
  return (
    <div className="agent__pick" data-agent-setting={which} title={says}>
      <span className="agent__pick-name" aria-hidden="true">
        {word}
      </span>
      <Described by={whyId}>
        <Select aria-label={word} {...pick} />
      </Described>
      <span id={whyId} hidden data-agent-why="">
        {why}
      </span>
    </div>
  )
}

/**
 * A value as it stood when a pointer went down, for as long as that pointer is down. What would change the
 * header's height waits for the release, so that nothing moves under a pointer between its press and its
 * release: a press can bring such a change itself, since it takes the keyboard from the folder's field, which
 * hands its text over then, and a button that moved under the pointer would not be clicked. The value is let go
 * one task after the release, when the click the press made has been given. A press whose release never reaches
 * the page (it opened the browser's own menu, as a right click in the field does on a Mac) is over when that
 * menu opens, or when the pointer is next seen with no button down: a note that is due is not kept back by it.
 * `canChange`: where the value never changes (no folder can be set) no press is listened for, and nothing is drawn at one.
 */
function useHeldWhilePressed<Value>(value: Value, canChange: boolean): Value {
  const [pressed, setPressed] = useState(false)
  const [held, setHeld] = useState(value)
  if (!pressed && held !== value) setHeld(value)
  useEffect(() => {
    if (!canChange) return
    let lettingGo: ReturnType<typeof setTimeout> | null = null
    let down = false
    const press = (): void => {
      if (lettingGo !== null) clearTimeout(lettingGo)
      lettingGo = null
      down = true
      setPressed(true)
    }
    const release = (): void => {
      if (!down) return
      down = false
      lettingGo = setTimeout(() => {
        lettingGo = null
        setPressed(false)
      }, 0)
    }
    const seenUp = (event: PointerEvent): void => {
      if (event.buttons === 0) release()
    }
    // Heard on the window as the event sets out, before whatever is pressed, and before the keyboard moves.
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('contextmenu', release, true)
    window.addEventListener('pointermove', seenUp, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('contextmenu', release, true)
      window.removeEventListener('pointermove', seenUp, true)
      if (lettingGo !== null) clearTimeout(lettingGo)
      setPressed(false)
    }
  }, [canChange])
  return pressed ? held : value
}

/**
 * The folder the agent works in, for the diagram the chat is about: its word, one text field and the folder
 * button, in a row of its own as wide as the header. The field is empty until a folder is chosen. A person types
 * or pastes a path; the text becomes the diagram's folder as every field of the kit hands its text over (Enter,
 * leaving the field), and Enter also hands the keyboard to the message box. Nothing here says of a path that it
 * is there: the server checks it when a message is sent. The row is the same element for every agent and one
 * line high whatever it holds; what it is for is its description (an element that is not drawn) and what a
 * resting pointer is told.
 *
 * While the field has the keyboard, the folders chosen before hang under it (./RecentFolderList.tsx), the newest
 * first: a press takes one, and so do the arrow keys with Enter. The list pushes nothing, and Esc puts it away.
 *
 * The folder button opens the folder dialog of the computer the server runs on (./folderDialog.ts): the folder
 * chosen there is handed over as Enter hands a typed path over. Where no dialog comes, the keyboard goes to the
 * field, and so that list opens.
 *
 * "Describe repo", at the row's right end, writes a request into the message box and sends nothing: a new diagram
 * of the architecture of what the folder holds (src/api/describeRepo.ts). With no path in the field it asks that
 * dialog for the folder first.
 */
function FolderRow({ folder, refused }: { folder: string | null; refused: boolean }) {
  const whyId = useId()
  const listId = useId()
  const [text, setText] = useState(folder ?? '')
  // The folder as the field last showed it: another diagram's, or one set from elsewhere, is shown in its place.
  const [shown, setShown] = useState(folder)
  if (shown !== folder) {
    setShown(folder)
    setText(folder ?? '')
  }
  // The folders chosen before, as the browser kept them when the field took the keyboard. Null while the list is
  // away: the field has no keyboard, or Esc put the list away.
  const [recent, setRecent] = useState<RecentFolders | null>(null)
  // The row the arrow keys stand on, counted from the top: none until an arrow is pressed, and none after a letter.
  const [onRow, setOnRow] = useState<number | null>(null)
  const rows = recent === null ? NO_FOLDERS : offeredFolders(recent, folder, text)
  const chosenRow = onRow !== null && onRow < rows.length ? onRow : null
  // True while the computer's own folder dialog stands open for this row: a second press opens no second one.
  const [choosing, setChoosing] = useState(false)
  const putListAway = (): void => {
    setRecent(null)
    setOnRow(null)
  }
  const handOver = (written: string): void => {
    setText(folderText(written))
    agent.chooseFolder(written)
  }
  /** Hands a text over as Enter does: it is the diagram's folder, the list goes, and the keyboard is the message box's. */
  const take = (written: string): void => {
    handOver(written)
    putListAway()
    queueMicrotask(() => focusAgentChat(true))
  }
  /** The folder button's press: what is chosen in the computer's own folder dialog is taken as Enter takes a typed path. True where a folder was taken. */
  const chooseInDialog = async (): Promise<boolean> => {
    if (choosing) {
      sayDialogIsOpen()
      return false
    }
    setChoosing(true)
    const chosen = await folderFromDialog()
    setChoosing(false)
    if (chosen === null) return false
    take(chosen)
    return true
  }
  // "Describe repo" goes by the path the field holds, handed over or not.
  const named = folderText(text) !== ''
  /**
   * The press of "Describe repo": the request stands in the message box after what the person wrote there, and
   * nothing is sent. A path that the field holds and has not handed over is handed over first: a press takes the
   * keyboard from the field in most browsers, not in all. With no path the folder dialog is asked for one, and
   * the request is written only where a folder was taken.
   */
  const describeRepo = async (): Promise<void> => {
    if (folderText(text) !== (folder ?? '')) handOver(text)
    if (named || (await chooseInDialog())) putInMessageBox(TAB_REQUEST, { keep: true })
  }
  /** An arrow key goes one row on, round the list, and brings a list back that Esc put away. False where there is no row to go to. */
  const goRow = (by: 1 | -1): boolean => {
    const kept = recent ?? recentFolders()
    const count = offeredFolders(kept, folder, text).length
    if (count === 0) return false
    setRecent(kept)
    setOnRow(chosenRow === null ? (by === 1 ? 0 : count - 1) : (chosenRow + by + count) % count)
    return true
  }
  return (
    <div className="agent__folder" data-agent-setting="folder" title={folder === null ? FOLDER_DESCRIPTION : folderSetWords(folder, refused)}>
      <span className="agent__pick-name" aria-hidden="true">
        {FOLDER}
      </span>
      <div className="agent__folder-field">
        <Described by={whyId}>
          <TextField
            aria-label={FOLDER_FIELD}
            aria-haspopup="listbox"
            aria-controls={rows.length > 0 ? listId : undefined}
            aria-activedescendant={chosenRow !== null ? recentRowId(listId, chosenRow) : undefined}
            spellCheck={false}
            autoComplete="off"
            value={text}
            onChange={(written) => {
              setText(written)
              setOnRow(null)
            }}
            onCommit={handOver}
            onFocus={() => setRecent(recentFolders())}
            onBlur={putListAway}
            onKeyDown={(e) => {
              if (isImeKey(e.nativeEvent)) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                // With no row to go to, an arrow is the field's own key.
                if (goRow(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault()
              } else if (e.key === 'Escape' && rows.length > 0) {
                // Esc puts the list away and does no more: the field keeps the keyboard and its text.
                e.preventDefault()
                e.stopPropagation()
                putListAway()
              } else if (e.key === 'Enter') {
                // Enter hands over the row the arrows stand on, or else the text, and the keyboard to the message
                // box. The key is taken whole here: let go on, its line break would land in the message box, which
                // has the keyboard by then.
                e.preventDefault()
                take(chosenRow !== null ? rows[chosenRow] : e.currentTarget.value)
              }
            }}
          />
        </Described>
        <IconButton icon={<FolderOpen />} label={CHOOSE_A_FOLDER} data-agent-choose-folder="" aria-busy={choosing} onClick={() => void chooseInDialog()} />
        {/* The empty title: the row's own title, what a resting pointer is told about the folder, is not said on this button over its tip. */}
        <Tooltip content={describeRepoDoes(named)}>
          <Button title="" data-agent-describe-repo="" onClick={() => void describeRepo()}>
            {DESCRIBE_REPO}
          </Button>
        </Tooltip>
        {rows.length > 0 && <RecentFolderList id={listId} rows={rows} onRow={chosenRow} onTake={take} />}
      </div>
      <span id={whyId} hidden data-agent-why="">
        {FOLDER_DESCRIPTION}
      </span>
    </div>
  )
}

/**
 * The press of the button that ends the words of an agent that cannot answer yet: Settings opens at Connections,
 * where the commands to run are. Settings hands the keyboard back to the button as it closes; where the button
 * is gone by then (the agent answers now) the keyboard would be left on the page, so the message box takes it,
 * unless something else has it.
 */
function useWayToConnections(stands: boolean): () => void {
  const led = useRef(false)
  const settingsOpen = useUI((s) => s.dialog === 'settings')
  useEffect(() => {
    if (settingsOpen || !led.current) return
    led.current = false
    if (!stands && document.activeElement === document.body) focusAgentChat(true)
  }, [settingsOpen, stands])
  return () => {
    led.current = true
    openSettingsAt(CONNECTIONS_PART_ID)
  }
}

/**
 * Above the conversation: what answers (the agent, its model and its effort), in three selects and in words; the
 * folder the agent works in, where the server starts it in one; New chat and History, each a button with its
 * word, and the chat's menu; and which diagram the agent is working on, or which tutorial the chat is about. A
 * greyed button says why to a resting pointer.
 *
 * Choosing moves nothing. The three selects are there for every agent, each one line high whatever name it
 * shows; the words under them are one line, which ends with a button where commands are left to run before the
 * agent can answer (it opens them in Settings); and what there is to know about the agent in use (nobody is signed
 * in to it, its recipe was never tried) hangs under the header, over the conversation, and pushes nothing: the
 * conversation keeps room to be read under it (States.tsx, `HeadNote`), and the note can be put away. One note
 * hangs at a time: while a folder is set for the diagram, what leaves the computer with it (`FolderNote`), until
 * that is put away.
 *
 * The lowest tab (./tabLow.ts) gives the message box the room of two lines: the words of what answers, which the
 * selects show, and the line of the diagram are said to a screen reader alone there. The words of an agent that
 * cannot answer stay drawn, so choosing such an agent makes the header of the lowest tab one line higher.
 */
export function AgentHeader({ diagram, started, tutorial = null }: AgentHeaderProps) {
  const harnesses = useAgent((s) => s.harnesses)
  const defaultHarness = useAgent((s) => s.defaultHarness)
  const inUse = useAgent((s) => harnessInUse(s))
  const model = useAgent((s) => modelInUse(s))
  const effort = useAgent((s) => effortInUse(s))
  const configError = useAgent((s) => s.configError)
  const name = useDoc((s) => s.doc.name)
  const inner = useDoc((s) => (s.doc.openDiagramId ? openDiagramName(s.doc) : null))
  const newChatChord = useLiveChord('agent.newChat')
  const chat = useAgent((s) => s.chats[diagram])
  const keepsChats = useAgent((s) => s.keepsChats)
  // A chat about a tutorial is kept nowhere, and its practice tab has no history.
  const practice = tutorial !== null
  const clearing = started ? newChatDoes(whatIsLeft({ chat, remembered: false, ofDiagram: !practice, keeps: keepsChats })) : NOTHING_TO_CLEAR
  const noHistory = historyGreyed(practice, keepsChats)
  const whyId = useId()
  /** The agent whose note the person has put away; another agent's note comes as it always does. */
  const [putAway, setPutAway] = useState<string | null>(null)
  if (putAway !== null && putAway !== inUse?.id) setPutAway(null)
  const note = inUse?.installed && inUse.note && putAway !== inUse.id ? inUse.note : null
  const answers = inUse !== null && canAnswer(inUse)
  // Commands are left to run before the agent in use can answer, and the server has listed them: Settings shows them.
  const toRun = useAgent((s) => s.service === 'ready') && inUse !== null && linesLeft(inUse).length > 0
  const toConnections = useWayToConnections(toRun)
  // The folder's row is there where the server starts an agent in a folder and the chat is about a diagram.
  const hasFolder = useAgent((s) => s.takesFolders) && !practice
  const folder = useAgent((s) => folderInUse(s, diagram))
  // Files are added where the folder's row stands and the server takes files with a message.
  const takesFiles = useAgent((s) => s.takesFiles) && hasFolder
  const filesWait = useAgent((s) => (s.files[diagram]?.length ?? 0) > 0)
  // The note is away for the folder AND for what the agent in use is given there: another agent's sentence brings it back.
  const given = inUse?.folderNote ?? null
  const folderNoted = useAgent((s) => noteIsAway(s.folders[diagram], given))
  // And it says nothing of starting once the server has refused this very text: the server's sentence is under the message.
  const refused = useAgent((s) => folderRefused(s, diagram))
  // Nor does it come for a corrected text while the refused message waits for "Try again": the refusal and its button keep their room.
  const waits = useAgent((s) => refusalWaits(s, diagram))
  // The folder whose note is due, held as it was while a pointer is down: the header is as high at a release as at its press.
  const noteOf = useHeldWhilePressed(hasFolder && folder !== null && !folderNoted && !refused && !waits ? folder : null, hasFolder)
  // In a low tab the note is one line that a press opens: the message box keeps its room. In the lowest the two
  // lines of words under the selects are for a screen reader alone, which takes them out of the header's flow.
  const head = useRef<HTMLElement>(null)
  const { low, lowest } = useTabIsLow(head)
  const leftOut = lowest ? ' agent__sr' : ''
  // What will answer, in words. An agent that is not on this computer, or that nobody is signed in to, answers
  // nothing, and the words say that; why is said once, where the way out is (the notice, or the note below).
  const words = inUse === null ? null : answers ? answeredBy(inUse.name, model?.name ?? null, effort?.name ?? null) : cannotAnswerWords(inUse.name)
  // Tab passes a select that is switched off, so why it is switched off is said where the keyboard stops just
  // before it: it is the Agent select's description too.
  const offers = { model: (inUse?.models?.length ?? 0) > 0, effort: (inUse?.efforts?.length ?? 0) > 0 }
  const why = inUse === null ? '' : (['model', 'effort'] as const).filter((which) => !offers[which]).map((which) => noChoiceWords(inUse.name, which, answers)).join(' ')

  return (
    <header className="agent__head" ref={head}>
      <div className="agent__who-row">
        <div className="agent__who" role="group" aria-label="What answers">
          <div className="agent__pick" data-agent-setting="agent" title={inUse?.name}>
            <span className="agent__pick-name" aria-hidden="true">
              {PICK_WORDS.agent}
            </span>
            <Described by={whyId}>
              <Select className="agent__harness" aria-label={PICK_WORDS.agent} {...agentPick(harnesses, defaultHarness, inUse)} />
            </Described>
            <span id={whyId} hidden data-agent-why="">
              {why}
            </span>
          </div>
          <Setting which="model" word={PICK_WORDS.model} agentName={inUse?.name ?? null} answers={answers} list={inUse?.models ?? NO_OPTIONS} chosen={model} onChoose={agent.chooseModel} />
          <Setting which="effort" word={PICK_WORDS.effort} agentName={inUse?.name ?? null} answers={answers} list={inUse?.efforts ?? NO_OPTIONS} chosen={effort} onChoose={agent.chooseEffort} />
        </div>
        <div className="agent__doors" data-agent-doors="">
          <Tooltip content={clearing} shortcut={newChatChord}>
            <Button icon={<SquarePen />} disabled={!started} data-agent-new-chat="" onClick={() => runCommand('agent.newChat')}>
              {NEW_CHAT}
            </Button>
          </Tooltip>
          <Tooltip content={noHistory ?? HISTORY_DOES}>
            <Button icon={<History />} disabled={noHistory !== null} data-agent-history="" onClick={openChatHistory}>
              {HISTORY}
            </Button>
          </Tooltip>
          <MenuButton
            className="agent__menu"
            icon={<Ellipsis />}
            label="Chat menu"
            align="end"
            items={() => [
              { id: 'copy', label: COPY, icon: <Copy />, disabled: !started, onSelect: () => copyConversation() },
              // A greyed row says why on its second line, as the button does to a resting pointer.
              { id: 'new', label: NEW_CHAT, icon: <SquarePen />, shortcut: newChatChord, disabled: !started, description: started ? undefined : NOTHING_TO_CLEAR, onSelect: () => runCommand('agent.newChat') },
              { id: 'history', label: CHAT_HISTORY_ROW, icon: <History />, disabled: noHistory !== null, description: noHistory ?? undefined, onSelect: openChatHistory },
              // The keyboard goes to the first of the three selects; Tab goes on to the other two.
              { id: 'settings', label: 'Agent, model and effort…', icon: <SlidersHorizontal />, onSelect: () => chooseAgentSetting('agent', false) },
              ...(hasFolder ? [{ id: 'folder', label: FOLDER_ROW, icon: <FolderOpen />, onSelect: goToAgentFolder }] : []),
              ...(takesFiles ? [{ id: 'files', label: ADD_FILES_ROW, icon: <Paperclip />, onSelect: () => runCommand('agent.addFiles') }] : []),
              // What the agent is told about drawing with every message: its field is a part of the dialog "Settings".
              { id: 'style', label: STYLE_GUIDE_ROW, icon: <ScrollText />, onSelect: () => openSettingsAt(AGENT_STYLE_PART_ID) },
            ]}
          />
        </div>
      </div>
      {hasFolder && <FolderRow folder={folder} refused={refused} />}
      {/* What the agent may read of the web, where this server gives an agent the web and the chat is about a diagram. */}
      {!practice && harnesses.some((h) => h.web === true) && <WebRow harness={inUse} folderSet={hasFolder && folder !== null} withFiles={filesWait} />}
      {/* One line and one element for every agent, whether it can answer or not; a pointer that rests on it is told the whole of it. */}
      {words !== null && (
        <p className={`agent__answers${answers ? leftOut : ''}`} data-agent-answers="" title={toRun ? undefined : words}>
          {answers && <span className="agent__sr">What will answer: </span>}
          {toRun ? (
            <>
              <span className="agent__cannot" title={words}>
                {words}
              </span>
              <Tooltip content={SET_IT_UP_DOES}>
                <button type="button" className="agent__set-up" data-agent-set-up="" onClick={toConnections}>
                  {SET_IT_UP}
                </button>
              </Tooltip>
            </>
          ) : (
            words
          )}
        </p>
      )}
      {tutorial !== null ? (
        <p className="agent__diagram" data-agent-tutorial="">
          {aboutTutorial(tutorial)}
        </p>
      ) : (
        <p className={`agent__diagram${leftOut}`} title={`Workspace diagram "${diagram}"`}>
          Working on <strong>{name || diagram}</strong>
          {inner && <span>, inside {inner}</span>}
        </p>
      )}
      {configError && <StatusLine icon={<TriangleAlert />}>{configError}</StatusLine>}
      {noteOf !== null ? (
        // "Put away" puts away the note that is shown: one held under the press that handed another folder over is not that folder's.
        // Another folder's note is another note: one that was opened in a low tab is closed again.
        <FolderNote key={noteOf} folder={noteOf} given={given} low={low} onPutAway={() => noteOf === folder && agent.putFolderNoteAway(given)} />
      ) : (
        inUse && note !== null && <HeadNote note={note} onPutAway={() => setPutAway(inUse.id)} />
      )}
    </header>
  )
}
