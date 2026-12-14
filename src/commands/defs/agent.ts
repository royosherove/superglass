import { useUI } from '../../store/uiStore'
import { agentIsWorking, chooseAgentSetting, goToAgentFolder, newAgentChat, stopAgent, toggleAgentChat } from '../../ui/agent/actions'
import { addFilesFromChooser } from '../../ui/agent/files'
import { openChatHistory } from '../../ui/agent/history/open'
import { ADD_FILES_HINT, ADD_FILES_ROW } from '../../ui/agent/words'
import { showWork, workCanBeShown } from '../../ui/agentSign/tail'
import type { CommandDef } from '../meta'

/**
 * Building with an agent (ARCHITECTURE.md section 4.16): the way into the side panel's chat and back, stopping
 * the agent, starting a new chat, and the history of the chats that are kept. What they do lives with the chat
 * (src/ui/agent/actions.ts, history/open.ts); these give it keys, a place in the palette and the cheat sheet,
 * and a name menus and buttons can run.
 */

/**
 * What people type to find these: the feature is "the agent" to them, and so is its tab, its menu and its group.
 * Without this the palette lists every shape with Agent in its name first (there are six), and "agents" finds
 * none of the commands at all.
 */
const NAMES = ['Agent', 'Agents']

/** True when the Agent tab is the one showing. */
function chatIsOpen(): boolean {
  const ui = useUI.getState()
  return ui.showUI && ui.sidePanel === 'agent'
}

export function agentCommands(): CommandDef[] {
  return [
    {
      id: 'agent.chat',
      title: 'Chat with an agent',
      group: 'Agent',
      keys: ['J', 'Mod+J'],
      keywords: 'ai assistant build ask claude code kiro codex gemini harness side panel sidebar tab message prompt talk design',
      run: toggleAgentChat,
      checked: chatIsOpen,
      meta: { hint: 'Opens the Agent tab, ready to type. Again for Design', names: NAMES },
    },
    {
      // The same command for Mod+J pressed while typing in a field (the message box above all, to get back
      // out). It is separate because `allowInInputs` applies to all of a command's keys, and J on its own must
      // stay a letter you can type.
      id: 'agent.chat.fromField',
      title: 'Chat with an agent',
      group: 'Agent',
      keys: ['Mod+J'],
      hidden: true,
      allowInInputs: true,
      run: toggleAgentChat,
    },
    {
      id: 'agent.stop',
      title: 'Stop the agent',
      group: 'Agent',
      keywords: 'cancel halt abort interrupt end working ai assistant turn',
      run: stopAgent,
      enabled: agentIsWorking,
      meta: {
        hint: () => (agentIsWorking() ? 'It is working on this diagram now' : 'No agent is working on this diagram'),
        names: NAMES,
      },
    },
    {
      id: 'agent.newChat',
      title: 'Start a new chat with the agent',
      group: 'Agent',
      keywords: 'fresh clear reset conversation another ai assistant begin again',
      run: newAgentChat,
      meta: { hint: 'Clears the chat: the agent starts without what was said', names: NAMES },
    },
    {
      // Never greyed: it always opens the dialog, which says where things stand (no server, a server that keeps
      // no chats, a tutorial's practice tab). By no name of the three above: "agent" leads as it did. And none of
      // its words is "go": what follows "go to" in the list of commands is a shape's name, unless a command holds it.
      id: 'agent.history',
      title: 'Show the chat history…',
      group: 'Agent',
      keywords: 'earlier previous old past chats conversations resume continue back delete list',
      run: openChatHistory,
      meta: { hint: 'Your earlier chats with the agent: read one, continue it, delete it' },
    },
    {
      // Unfolds the card of the sign over the diagram (src/ui/agentSign): greyed where no such sign is on the page.
      id: 'agent.showWork',
      title: 'Show what the agent is doing',
      group: 'Agent',
      keywords: 'steps doing did progress activity lines sign working',
      run: showWork,
      enabled: workCanBeShown,
      meta: { unavailable: 'No “Agent at work” sign to open on this diagram' },
    },
    // What answers (docs/agent.md, "Choosing the agent, the model and the effort"): each opens the Agent tab
    // on one of the three selects of the chat's header, its list showing. Found by their titles and by what a
    // person would type for them. None goes by the name "Agent", which the three above lead with; the model's
    // and the effort's go by their own noun, so that "model" typed whole leads with the command and not with
    // the shapes that have the word in their names. The order of the keywords counts (the first word of a list
    // counts most, the next few a little more than the late ones, and of two that count the same the command
    // registered first leads): "agents" stands first in the agent's list, and the words for changing a thing
    // stand late in all three, so that "agents" finds the agent's command near the top and "switch agent"
    // leads with it.
    {
      id: 'agent.chooseAgent',
      title: 'Agent: choose the agent',
      group: 'Agent',
      keywords: 'agents harness claude code kiro codex gemini program change switch pick select configure settings which answers model effort',
      run: () => chooseAgentSetting('agent'),
      meta: { hint: 'Opens the Agent tab on the agents this computer can run' },
    },
    {
      id: 'agent.chooseModel',
      title: 'Agent: choose the model',
      group: 'Agent',
      keywords: 'opus sonnet fable llm language agents change switch pick select configure settings which answers effort',
      run: () => chooseAgentSetting('model'),
      // No name of its own: "model", typed whole, still leads with the shape "AI model", as it always did in both
      // interfaces; this command is found by "choose model", "agent model", "opus".
      meta: { hint: 'Opens the Agent tab on the models of the agent in use' },
    },
    {
      id: 'agent.chooseEffort',
      title: 'Agent: choose the effort',
      group: 'Agent',
      keywords: 'thinking reasoning level low medium high max harder faster agents change switch pick select configure settings model',
      run: () => chooseAgentSetting('effort'),
      meta: { hint: 'Opens the Agent tab on the efforts of the agent in use', names: ['Effort', 'Efforts'] },
    },
    {
      // The folder the agent is started in (docs/agent.md, "The folder the agent works in"): it opens the Agent
      // tab on the field of the chat's header. It has no name of its own and none of the words the three above
      // are ranked by: "folder", typed whole, still leads with the shape of
      // that name, as it always did, and "choose folder" leads with this.
      id: 'agent.chooseFolder',
      title: 'Agent: choose the folder',
      group: 'Agent',
      keywords: 'directory working codebase checkout cwd',
      run: () => goToAgentFolder(),
      meta: { hint: 'Opens the Agent tab on the folder the agent is started in' },
    },
    {
      // Files of the chat's folder that go with the next message (docs/agent.md, "The folder the agent works
      // in"): the browser's file chooser opens, and each file that the server finds in the folder waits above
      // the message box. Titled as its row of the chat's menu; no key and no word of its own.
      id: 'agent.addFiles',
      title: ADD_FILES_ROW,
      group: 'Agent',
      run: () => addFilesFromChooser(),
      meta: { hint: ADD_FILES_HINT },
    },
    {
      // Where a person learns that an agent can write a figure that stands: it opens the chat and sends nothing.
      // Last, with no name of its own and no "agent" in its title: what is typed for the agent's rows finds those first.
      id: 'agent.ownShape',
      title: 'Ask for a shape of your own',
      group: 'Agent',
      keywords: '3d custom shape figure lego bicycle parts stand standing written',
      run: () => {
        if (!chatIsOpen()) toggleAgentChat()
      },
      meta: { hint: 'Say "add a lego figure" in the Agent tab: it stands up' },
    },
  ]
}
