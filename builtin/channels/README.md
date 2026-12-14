# Channels

Where people and agents meet: chat apps, email, text messages, voice, an inbox of what waits for someone, and screens.

**When to use it.** When you want to show where people and agents meet: where a person writes or talks and where the work is checked. A message that starts a
run is in Triggers.

**How the shapes go together.** An app container is a zone that holds apps. A conversation is the thread that people see, in whichever channel it runs. What
waits for a person collects in the inbox, and an agent console shows every running session.

- Pack `channels`: 15 shapes, all in the category Channels (`superglass catalogue --group Channels`).
- In the app: the Library, under Channels.
- From a terminal: `superglass catalogue --pack channels` prints this page.
- By id: `superglass add-shape <diagram> --concept slack`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "slack" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An Inbox here usually goes with: Person (`human-in-the-loop`).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Slack** (`slack`): People talk to agents in Slack channels and threads.
  - Outline: rounded box.
- **Microsoft Teams** (`teams`): People talk to agents in Microsoft Teams.
  - Outline: rounded box. Label: Teams. Also found in the app by: ms.
- **Discord** (`discord`): People talk to agents on a Discord server.
  - Outline: rounded box.
- **Telegram** (`telegram`): People talk to agents through a Telegram bot.
  - Outline: rounded box.
- **WhatsApp** (`whatsapp`): People talk to agents over WhatsApp.
  - Outline: rounded box.
- **Email** (`email`): People write to agents by email.
  - Outline: rounded box. Also found in the app by: mail inbox.
- **Text message** (`sms`): People reach agents by text message.
  - Outline: rounded box. Label: SMS. Also found in the app by: phone.
- **Web chat** (`web-chat`): A chat box in a website or an app.
  - Outline: rounded box. Also found in the app by: widget chatbot.
- **Voice** (`voice`): People talk to agents out loud, on a call or a device.
  - Outline: rounded box. Also found in the app by: phone speech.
- **Conversation** (`conversation`): The thread people see, kept apart from the session behind it.
  - Outline: rounded box. Also found in the app by: chat messages.
- **Inbox** (`inbox`): Everything waiting for a person: approvals, questions, finished work.
  - Outline: pipe. Also found in the app by: notifications pending todo.
- **Review app** (`review-app`): A team's own screen for checking work before it goes on.
  - Outline: box.
- **App** (`app`): A screen kept as files that people and agents can change.
  - Outline: box. Also found in the app by: page artifact.
- **App container** (`app-container`): A canvas, a set of panels or of windows that holds apps.
  - Outline: zone, which holds other shapes. Also found in the app by: board.
- **Agent console** (`agent-console`): One screen showing every running session and which of them need a person.
  - Outline: box. Also found in the app by: mission control fleet.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
