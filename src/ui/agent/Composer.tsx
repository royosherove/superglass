import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { ArrowUp, CircleStop } from 'lucide-react'
import { Button, TextArea } from '../kit'
import { runCommand } from '../../commands/registry'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { fromTheBoxItself } from './appsWords'
import { FilesAbove } from './FilesAbove'
import { useKeyboardStays } from './keyboardStays'
import { leaveOnEsc } from './leaveOnEsc'
import { PicturesAbove } from './PicturesAbove'
import { ViewSuggestions } from './States'
import { TUTORIAL_CHAT } from './store'
import { TutorialAsks } from './TutorialChat'
import { ESC_STOPS_LOOKING, folderFirstOrOff, NO_PICTURES_HERE, readingPictures, sayWhatToDo, sayWhatToDoWithFiles, takeOffToSend } from './words'
import { heardOnAButton } from './wordsIntoBox'
import { FaultLine, HeardLine, MicButton } from '../voice/MicButton'
import { useTalking } from '../voice/useTalking'

export interface ComposerProps {
  /** What the message is about: the workspace diagram's id, or the key of the tutorial's chat. */
  diagram: string
  /** The chat is about a tutorial: the box and the row under it say so. */
  tutorial?: boolean
  working: boolean
  /** Why a message cannot be sent right now (the harness is not installed), or null when it can. */
  blocked: string | null
}

/**
 * Words that are laid in front of what a person has in the box (a message that comes back there) leave the caret
 * where they are typing. The page would write the box anew with the caret at its end: so the box is written here,
 * the moment the store holds the new words, and the caret or the selection moves on by the length of what came
 * in front.
 */
function useCaretStays(box: RefObject<HTMLTextAreaElement | null>, diagram: string): void {
  useEffect(
    () =>
      agent.store.subscribe((state, before) => {
        const area = box.current
        const was = before.drafts[diagram] ?? ''
        const now = state.drafts[diagram] ?? ''
        // Only for words in front of the ones that the box still shows: what a person types is in the box before it is in the store.
        if (!area || was === '' || area.value !== was || now.length <= was.length || !now.endsWith(was)) return
        const front = now.length - was.length
        const { selectionStart, selectionEnd, selectionDirection } = area
        area.value = now
        area.setSelectionRange(selectionStart + front, selectionEnd + front, selectionDirection ?? undefined)
      }),
    [box, diagram],
  )
}

/**
 * The message box at the foot of the chat. Enter sends and Shift+Enter makes a new line; the box grows with
 * the text. While the agent works the button is Stop, and Esc in the box stops it too; while the server looks for
 * files that were added and no agent works, Esc in the box gives that search up. Under the box, in the AI
 * factory interface, is what the open view offers to ask (12.4); not while the agent works. A chat about a
 * tutorial offers its own three things to ask there, in both interfaces, and says under the box that Esc goes
 * back to the drawing: a task's key that is typed into the box does no task. Beside Send, in a chat about a
 * diagram, is the microphone (../voice): what is said is laid in this box and sent by this `send`. A paste that
 * carries a picture, heard in the box or on a button of the chat's panel, lays the picture above the box
 * (./PicturesAbove.tsx): it goes with the next message. Files that were added to the message wait under the
 * pictures, right above the box (./FilesAbove.tsx). The conversation above gives the row its room, so nothing
 * of the composer moves for it wherever the conversation has that much to give. Who has the keyboard on a button
 * of the chat's panel is writing a message: what is typed or pasted there is laid in this box and the keyboard
 * goes with it (./wordsIntoBox.ts; the panel's root hears both). Where the panel takes the box off the page with
 * the keyboard in it (it brings a chat back), the panel keeps the keyboard for the box that follows
 * (./keyboardStays.ts).
 */
export function Composer({ diagram, tutorial = false, working, blocked }: ComposerProps) {
  useKeyboardStays()
  const box = useRef<HTMLTextAreaElement>(null)
  useCaretStays(box, diagram)
  const draft = useAgent((s) => s.drafts[diagram] ?? '')
  const tutorialChat = useAgent((s) => (tutorial ? s.chats[TUTORIAL_CHAT] : undefined))
  const stopping = useAgent((s) => s.stopping !== null)
  const waiting = useAgent((s) => s.pictures[diagram]?.length ?? 0)
  const reading = useAgent((s) => s.readingPictures[diagram] ?? 0)
  const files = useAgent((s) => s.files[diagram]?.length ?? 0)
  const looking = useAgent((s) => s.lookingForFiles[diagram] !== undefined)
  const noPlace = useAgent((s) => s.waitingFiles[diagram]?.length ?? 0)
  // Pictures that wait for a server that takes none any more (an older one was started behind this page): the
  // message would be refused, so it is not sent, and neither Send nor the voice says of it that it went.
  const notTaken = useAgent((s) => !s.takesPictures) && waiting > 0
  // A message needs words, and nothing is sent while the door still reads a picture that is to go with it, or the
  // server still looks for a file that is, or a file waits for its folder.
  const canSend = !working && blocked === null && draft.trim().length > 0 && reading === 0 && !looking && !notTaken && noPlace === 0
  // The line under the box says why the waiting pictures cannot go: it wears a refusal's tone then, and a press
  // that sends nothing for it (Return, or a press where Send stands dead) says the line to a screen reader.
  const refusing = !working && blocked === null && reading === 0 && notTaken
  // Why they cannot go, and the way out that is the person's own at the page: taken off, the words go.
  const refusal = `${NO_PICTURES_HERE} ${takeOffToSend(waiting)}`
  // A paste that was refused for it says the same refusal above the box: the line under the box then leaves the
  // why to the strip, so that one sentence does not stand twice around the box, and says the way out alone.
  const saidAbove = useAgent((s) => s.pictureTrouble[diagram] === NO_PICTURES_HERE)
  // Why a press that sends nothing sends nothing, where the way out is the person's own: said to a screen reader
  // at the press. A file that waits for its folder holds the message as such pictures do.
  const held = refusing ? refusal : !working && blocked === null && reading === 0 && !looking && noPlace > 0 ? folderFirstOrOff(noPlace) : null

  const send = () => {
    if (canSend) void agent.send(draft)
    else if (held !== null) agent.say(held)
  }
  const stop = () => runCommand('agent.stop')

  const usual = tutorial ? 'Enter sends. Esc goes back to the drawing.' : 'Enter sends. Shift+Enter makes a new line.'
  let hint = usual
  // A chat about a tutorial is about no diagram: its agent answers in words and edits nothing.
  if (working) hint = tutorial ? 'The agent is working. Esc stops it.' : 'The agent is working; the diagram stays yours to edit. Esc stops it.'
  else if (blocked) hint = blocked
  else if (reading > 0) hint = readingPictures(reading)
  // The waiting line above the box says that the server looks (./FilesAbove.tsx): this line says the key that stops it.
  else if (looking) hint = ESC_STOPS_LOOKING
  else if (refusing) hint = saidAbove ? takeOffToSend(waiting) : refusal
  else if (held !== null) hint = held
  else if (files > 0 && draft.trim() === '') hint = sayWhatToDoWithFiles(files, waiting)
  else if (waiting > 0 && draft.trim() === '') hint = sayWhatToDo(waiting)
  // A spoken message goes where Enter goes, and is refused where Enter is, in the same words.
  const talking = useTalking({ send, canSend, whyNot: held ?? (working || blocked || notTaken ? hint : null) }, !tutorial)
  // Why a message cannot go is said before the listening hint: a typed Return that is refused is not refused without
  // a word. The hint gives way to those two sentences alone: while the agent works or a picture is still read, the
  // line says that the microphone listens, also where pictures wait for a server that takes none.
  if (talking !== null && !blocked && held === null) hint = talking

  return (
    <div
      className="agent__composer"
      // Esc on a button of the foot only leaves the button, and for the box: who leaves one is writing a message,
      // and what is typed or pasted next stays the chat's. (In the box itself Esc is the box's: it stops a working
      // agent, else it hands the keyboard to the stage.)
      onKeyDown={(key) => {
        if (heardOnAButton(key.currentTarget, key.target)) leaveOnEsc(key, focusAgentChat)
      }}
    >
      <PicturesAbove diagram={diagram} />
      <FilesAbove diagram={diagram} />
      <TextArea
        className="agent__box"
        data-agent-message=""
        rows={1}
        maxRows={8}
        ref={box}
        value={draft}
        // Heard before the text is handed on below: what the box's own undo, redo or yank put back, nobody typed.
        onInput={(input) => {
          if (fromTheBoxItself((input.nativeEvent as InputEvent).inputType)) agent.broughtBack(input.currentTarget.value)
        }}
        // The text alone: whatever else the box may hand on is no stretch that the app wrote.
        onChange={(text) => agent.setDraft(text)}
        onSubmit={send}
        placeholder={tutorial ? 'Ask about this tutorial' : 'Ask the agent to build, change or explain'}
        aria-label="Message to the agent"
        aria-describedby="agent-composer-hint"
        spellCheck
        onKeyDown={(e) => {
          // A held key repeats, and an Enter that repeats here was already down as the box took the keyboard: it
          // pressed "Ask the agent" on a tutorial's card, a row of the list of commands or a thing to ask under
          // the box, each of which sends nothing. So it sends nothing and makes no new line; the next Enter a
          // person presses sends. (Shift+Enter held goes on making its lines.)
          if (e.key === 'Enter' && e.repeat && !e.shiftKey) {
            e.preventDefault()
            return
          }
          if (e.key !== 'Escape' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
          // While an input method is putting a word together, Esc is its key (it takes the word back): the
          // agent works on and the cursor stays in the box. (229 is how Safari marks the key that ends one.)
          if (e.nativeEvent.isComposing || e.keyCode === 229) {
            e.preventDefault()
            e.stopPropagation()
            return
          }
          // Esc stops a working agent, else it gives up a search for files; with neither the kit lets it leave the box for the stage.
          if (working || looking) {
            e.preventDefault()
            e.stopPropagation()
            if (working) stop()
            else agent.giveUpFiles()
          }
        }}
      />
      {!tutorial && <HeardLine />}
      {!tutorial && <FaultLine />}
      {/*
        A dead button takes no click: the press itself is heard here, on the row it stands in. The browser would hand
        the keyboard to the page at such a press: it is prevented and the cursor left in the box, so that what is
        typed next is the message's.
      */}
      <div
        className="agent__composer-row"
        onPointerDown={(e) => {
          if (canSend || !(e.target instanceof Element) || e.target.closest('[data-agent-send]') === null) return
          e.preventDefault()
          send()
          focusAgentChat()
        }}
      >
        {/*
          The line keeps the room its usual sentence takes, drawn unseen behind it, so a shorter sentence in its
          place moves nothing (Send names its key in a word off a Mac and leaves the line less width to wrap in).
          Why nothing can be sent names the agent: two lines at the most, the whole of it for a resting pointer.
        */}
        <div className="agent__hint-room" data-usual={!working && blocked ? undefined : usual}>
          <p
            id="agent-composer-hint"
            className="agent__hint"
            data-agent-blocked={!working && blocked ? '' : undefined}
            data-agent-refused={refusing && !saidAbove ? '' : undefined}
            title={!working && blocked ? blocked : undefined}
          >
            {hint}
          </p>
        </div>
        {!tutorial && <MicButton />}
        {working ? (
          <Button
            icon={<CircleStop />}
            shortcut="Escape"
            disabled={stopping}
            onClick={() => {
              stop()
              // The button is about to go: the keyboard moves to the box, where the next message starts.
              focusAgentChat()
            }}
          >
            {stopping ? 'Stopping' : 'Stop'}
          </Button>
        ) : (
          <Button
            variant="primary"
            icon={<ArrowUp />}
            shortcut="Enter"
            data-agent-send=""
            disabled={!canSend}
            onClick={() => {
              send()
              // The click took the cursor out of the box; the next message starts there.
              focusAgentChat()
            }}
          >
            Send
          </Button>
        )}
      </div>
      {!working && (tutorial ? <TutorialAsks chat={tutorialChat} /> : <ViewSuggestions />)}
    </div>
  )
}
