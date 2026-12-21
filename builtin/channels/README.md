# Channels

Where people and agents meet: chat apps, email, text messages, voice, an inbox of what waits for someone, and screens.

**When to use it.** When you want to show where people and agents meet: where a person writes or talks and where the work is checked. A message that starts a
run is in Triggers.

**How the shapes go together.** An app container is a zone that holds apps. A conversation is the thread that people see, in whichever channel it runs. What
waits for a person collects in the inbox, and an agent console shows every running session.

- Pack `channels`: 15 shapes, all in the category Channels (`superglass catalogue --group Channels`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Channels.
- In the advanced UI: the Library, under Channels.
- From a terminal: `superglass catalogue --pack channels` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept slack`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"slack"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "channels"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- An Inbox here usually goes with: Person (`human-in-the-loop`). A channel here usually goes with: User (`user`), Agent (`agent`).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Slack** (`slack`): People talk to agents in Slack channels and threads.
  - Outline: rounded box.
- **Microsoft Teams** (`teams`): People talk to agents in Microsoft Teams.
  - Outline: rounded box. Label: Teams. Also found by: ms.
- **Discord** (`discord`): People talk to agents on a Discord server.
  - Outline: rounded box.
- **Telegram** (`telegram`): People talk to agents through a Telegram bot.
  - Outline: rounded box.
- **WhatsApp** (`whatsapp`): People talk to agents over WhatsApp.
  - Outline: rounded box.
- **Email** (`email`): People write to agents by email.
  - Outline: rounded box. Also found by: mail inbox.
- **Text message** (`sms`): People reach agents by text message.
  - Outline: rounded box. Label: SMS. Also found by: phone.
- **Web chat** (`web-chat`): A chat box in a website or an app.
  - Outline: rounded box. Also found by: widget chatbot.
- **Voice** (`voice`): People talk to agents out loud, on a call or a device.
  - Outline: rounded box. Also found by: phone speech.
- **Conversation** (`conversation`): The thread people see, kept apart from the session behind it.
  - Outline: rounded box. Also found by: chat messages.
- **Inbox** (`inbox`): Everything waiting for a person: approvals, questions, finished work.
  - Outline: pipe. Also found by: notifications pending todo.
- **Review app** (`review-app`): A team's own screen for checking work before it goes on.
  - Outline: box.
- **App** (`app`): A screen kept as files that people and agents can change.
  - Outline: box. Also found by: page artifact.
- **App container** (`app-container`): A canvas, a set of panels or of windows that holds apps.
  - Outline: zone, which holds other shapes. Also found by: board.
- **Agent console** (`agent-console`): One screen showing every running session and which of them need a person.
  - Outline: box. Also found by: mission control fleet.

Slack, Microsoft Teams, Telegram, WhatsApp and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings,
not the makers' logo files; in the Icon tiles set the pictures of Slack, Microsoft Teams, Telegram and WhatsApp recall the logo so that you can tell the
product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
