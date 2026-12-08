import { ChevronDown, ChevronRight, FolderOpen, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentChatHead } from '../../../remote/agent'
import { useRemote } from '../../../remote/status'
import { Button, cx, Dialog, Kbd, StatusLine } from '../../kit'
import { useAgent } from '../agent'
import { copyConversation } from '../copy'
import { history, useHistory } from './history'
import { LIST_KEYS } from './historyStore'
import type { ListKey, Reading } from './historyStore'
import { goingOn, OTHERS_ROW, questionsBefore, rowWords, turnsToRead } from './list'
import type { Diagrams, Groups, Stage } from './list'
import { closeChatHistory } from './open'
import { beginningNotKept, CHAT_HISTORY, CHOOSE, CLOSE, COPY, DELETE, DELETE_ALL, DELETE_IT, DELETE_REACH, deleteAllAsks, deleteAllOf, deleteAsks, GETTING_CHAT, GO_ON, KEEP_IT, keepAllOf, LIST_NAME, NONE_OF_THIS_DIAGRAM, notBeingKept, ONLY_IN_BROWSER, openAndGoOn, otherDiagrams, othersRowSays, THIS_DIAGRAM, whereKept, YOU } from './words'
import './history.css'

const isListKey = (key: string): key is ListKey => (LIST_KEYS as readonly string[]).includes(key)

/** The id a row has on the page, for the list to say which one the keyboard is on. */
const optionId = (id: string): string => `chats-row-${id}`

/** The keys of the dialog, said at its foot: nothing here needs a key that is not on the screen. */
const KEYS = (
  <div className="chats__keys">
    <span>
      <Kbd chord="ArrowUp" />
      <Kbd chord="ArrowDown" />
      {CHOOSE}
    </span>
    <span>
      <Kbd chord="Enter" />
      {GO_ON}
    </span>
    <span>
      <Kbd chord="Delete" />
      {DELETE}
    </span>
    <span>
      <Kbd chord="Escape" />
      {CLOSE}
    </span>
  </div>
)

/** One chat's row: its first words, then when, how many questions and what answered. */
function ChatRow({ head, other, stageChat, inHand }: { head: AgentChatHead; other: boolean; stageChat: string | null; inHand: boolean }) {
  const says = rowWords(head, other, stageChat)
  return (
    <div id={optionId(head.chatId)} role="option" aria-selected={inHand} className={cx('chats__row', inHand && 'is-in-hand')} title={says.whole} data-chat={head.chatId} onClick={() => history.press(head.chatId)}>
      <span className="chats__first">{says.first}</span>
      <span className="chats__facts">
        <span>{says.facts}</span>
        {says.marks.map((mark) => (
          <span key={mark} className="chats__mark">
            {mark}
          </span>
        ))}
      </span>
    </div>
  )
}

/** The list: this diagram's chats, then the row that opens the other diagrams' and, while it is open, those. */
function Rows({ groups, othersOpen, inHand, stage }: { groups: Groups; othersOpen: boolean; inHand: string | null; stage: Stage }) {
  const row = (other: boolean) => (head: AgentChatHead) => <ChatRow key={head.chatId} head={head} other={other} stageChat={stage.chatId} inHand={inHand === head.chatId} />
  return (
    <>
      {stage.diagram === null ? (
        <p className="chats__none" data-chats-only-in-browser="">
          {ONLY_IN_BROWSER}
        </p>
      ) : (
        <div role="group" aria-label={THIS_DIAGRAM}>
          <p className="chats__group" aria-hidden="true">
            {THIS_DIAGRAM}
          </p>
          {groups.here.length === 0 && <p className="chats__none">{NONE_OF_THIS_DIAGRAM}</p>}
          {groups.here.map(row(false))}
        </div>
      )}
      {groups.others.length > 0 && (
        <>
          <div
            id={optionId(OTHERS_ROW)}
            role="option"
            aria-selected={inHand === OTHERS_ROW}
            aria-label={othersRowSays(groups.others.length, othersOpen)}
            className={cx('chats__row', 'chats__row--others', inHand === OTHERS_ROW && 'is-in-hand')}
            data-chats-others={othersOpen ? 'open' : 'closed'}
            onClick={() => history.press(OTHERS_ROW)}
          >
            {othersOpen ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
            <span>{otherDiagrams(groups.others.length)}</span>
          </div>
          {othersOpen && (
            <div role="group" aria-label={otherDiagrams(groups.others.length)}>
              {groups.others.map(row(true))}
            </div>
          )}
        </>
      )}
    </>
  )
}

/** The chat in hand, to read: each turn in the order it came. Every letter of it is text. */
function Read({ reading }: { reading: Reading }) {
  if (reading.chat === null) return reading.why === null ? <StatusLine busy>{GETTING_CHAT}</StatusLine> : <p className="chats__none">{reading.why}</p>
  const before = questionsBefore(reading.chat)
  return (
    <>
      {before > 0 && (
        <p className="chats__beginning" data-chats-beginning="">
          {beginningNotKept(before)}
        </p>
      )}
      {turnsToRead(reading.chat).map((turn) => (
        <div key={turn.key} className="chats__turn">
          {turn.asked && (
            <p className="chats__asked">
              <span className="chats__who">{YOU}</span> {turn.asked}
            </p>
          )}
          {turn.parts.map((part, i) =>
            part.kind === 'did' ? (
              <ul key={i} className="chats__did">
                {part.lines.map((line, n) => (
                  <li key={n}>{line}</li>
                ))}
              </ul>
            ) : (
              <p key={i} className={part.kind === 'end' ? 'chats__end' : 'chats__said'}>
                {part.text}
              </p>
            ),
          )}
        </div>
      ))}
    </>
  )
}

interface QuestionProps {
  /** What would be deleted: the chat in hand, or all of them. */
  of: 'chat' | 'all'
  /** What the question is about, for a screen reader. */
  name: string
  asks: string
  yes: string
  no: string
  onYes: () => void
  onNo: () => void
}

/** A delete's question, in the place of what it was asked from: the keyboard is on the answer that loses nothing. */
function Question({ of, name, asks, yes, no, onYes, onNo }: QuestionProps) {
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => void keep.current?.focus({ preventScroll: true }), [])
  return (
    <div className="chats__acts" role="group" aria-label={name} data-chats-asking={of}>
      <p className="chats__asks">{asks}</p>
      <div className="chats__buttons">
        <Button variant="danger" icon={<Trash2 />} data-chats-delete-it="" onClick={onYes}>
          {yes}
        </Button>
        <Button ref={keep} data-chats-keep-it="" onClick={onNo}>
          {no}
        </Button>
      </div>
    </div>
  )
}

interface ActsProps {
  head: AgentChatHead
  reading: Reading | null
  asking: boolean
  stage: Stage
  /** The workspace's diagrams, for whether the diagram of another diagram's chat can still be opened. */
  diagrams: Diagrams | null
  toList: () => void
}

/**
 * Under the chat in hand: go on with it, copy it, delete it; or, in their place, the question before a delete.
 * A chat of another diagram has one press more, which opens that diagram on this stage and goes on there.
 */
function Acts({ head, reading, asking, stage, diagrams, toList }: ActsProps) {
  if (asking) {
    const yes = (): void => {
      toList()
      void history.deleteInHand()
    }
    return <Question of="chat" name={DELETE} asks={deleteAsks(head.running)} yes={DELETE_IT} no={KEEP_IT} onYes={yes} onNo={toList} />
  }
  const going = goingOn(head, stage, diagrams)
  return (
    <div className="chats__acts">
      <div className="chats__buttons">
        <Button variant="primary" disabled={going.why !== null} data-chats-go-on="" onClick={() => void history.goOn()}>
          {GO_ON}
        </Button>
        {/* Words alone: the three stand in one line under the chat. */}
        {/* That it was copied is said under the chat in hand: a toast would stand over the dialog. */}
        <Button disabled={!reading?.chat} data-chats-copy="" onClick={() => copyConversation(reading?.chat ?? null, history.tell)}>
          {COPY}
        </Button>
        <Button data-chats-delete="" onClick={() => history.ask(true)}>
          {DELETE}
        </Button>
      </div>
      {going.why !== null && (
        <div className="chats__way">
          <p className="chats__why" data-chats-why="">
            {going.why}
          </p>
          {going.opens && (
            <Button icon={<FolderOpen />} data-chats-open-diagram="" onClick={() => void history.goOn()}>
              {openAndGoOn(head.diagramName)}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * "Chat history": at the left the chats the server keeps, this diagram's first; at the right the chat in hand,
 * to read, with "Go on with this chat", "Copy the conversation" and "Delete this chat" under it. The keyboard is
 * on the list from the first drawing: the arrows walk it, Enter goes on with the chat, Delete asks before it
 * deletes. Where there is no list the dialog says why, in the list's place.
 */
export default function ChatHistoryBody() {
  const { standing, list, diagrams, othersOpen, inHand, reading, asking, askingAll, told } = useHistory(useShallow((s) => s))
  // What a row and "Go on with this chat" say follows the chat on the stage and the diagram there.
  const diagram = useRemote((s) => s.documentId)
  const stage = useAgent(useShallow(() => history.stage()))
  const listBox = useRef<HTMLDivElement>(null)

  useEffect(() => void history.open(), [])

  // The row in hand is in view however it came there.
  useEffect(() => {
    if (inHand !== null) document.getElementById(optionId(inHand))?.scrollIntoView({ block: 'nearest' })
  }, [inHand, othersOpen])

  const head = history.chatInHand()
  const groups = history.groups()
  const listed = standing.at === 'listed'
  const count = list?.chats.length ?? 0

  const onListKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || !isListKey(e.key)) return
    e.preventDefault()
    history.key(e.key)
  }
  /** The keyboard goes back to the list, and a delete's question goes away. */
  const toList = (): void => {
    history.ask(false)
    listBox.current?.focus({ preventScroll: true })
  }
  /** Esc takes a delete's question away; without a question it is the dialog's, and closes. */
  const onEscape = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Escape' || !(asking || askingAll)) return
    e.preventDefault()
    toList()
  }
  const deleteAll = (): void => {
    toList()
    void history.deleteAll()
  }

  return (
    <Dialog
      open
      onClose={closeChatHistory}
      title={CHAT_HISTORY}
      description={list ? <span className="chats__where">{whereKept(list.most, list.folder)}</span> : undefined}
      width={760}
      footer={
        <div className="chats__foot" onKeyDown={onEscape}>
          {askingAll ? (
            <Question of="all" name={DELETE_ALL} asks={deleteAllAsks(count)} yes={deleteAllOf(count)} no={keepAllOf(count)} onYes={deleteAll} onNo={toList} />
          ) : (
            <div className="chats__all">
              {listed && (
                <Button data-chats-delete-all="" onClick={history.askAll}>
                  {DELETE_ALL}
                </Button>
              )}
              <p className="chats__reach">{DELETE_REACH}</p>
            </div>
          )}
          {KEYS}
        </div>
      }
    >
      <div className="chats" data-chats={standing.at} data-diagram={diagram ?? ''} onKeyDown={onEscape}>
        <div className="chats__side">
          {list?.problem && <StatusLine tone="danger">{notBeingKept(list.problem)}</StatusLine>}
          <div
            ref={listBox}
            className="chats__list"
            role={listed ? 'listbox' : undefined}
            aria-label={LIST_NAME}
            aria-activedescendant={listed && inHand !== null ? optionId(inHand) : undefined}
            tabIndex={0}
            data-autofocus=""
            data-k-control=""
            onKeyDown={onListKey}
          >
            {standing.at === 'listed' ? (
              <Rows groups={groups} othersOpen={othersOpen} inHand={inHand} stage={stage} />
            ) : (
              <div className="chats__state">
                {standing.at === 'waiting' ? (
                  <StatusLine busy>{standing.says}</StatusLine>
                ) : (
                  <p className="chats__none" role="status">
                    {standing.says}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        {listed && (
          <div className="chats__main">
            <div className="chats__read" tabIndex={0} aria-label={head?.first} data-chats-read="" data-k-control="">
              {reading && <Read reading={reading} />}
            </div>
            {head && <Acts head={head} reading={reading} asking={asking} stage={stage} diagrams={diagrams} toList={toList} />}
            {told && <StatusLine tone={told.tone}>{told.says}</StatusLine>}
          </div>
        )}
      </div>
    </Dialog>
  )
}
