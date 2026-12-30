# Security

Superglass runs on your own computer, for you alone.

## Reporting a fault

Superglass is built for one person on their own computer. That a program on that computer can use the API is
how it is built: [Who can reach it](#who-can-reach-it). A fault is anything that lets a web page, another
computer or a file from somebody else read or change your diagrams, your chats or your files, start a
program, or reach a network through Superglass.

- Do not open a public issue for such a fault.
- Report it in private: on this repository's page on GitHub, open **Security** and choose **Report a
  vulnerability**. No mailbox is needed.
- Say which version you ran (the commit or the release), what you did, what happened and what you expected.
  The request or the short script that shows it helps most.
- If that button is not there, open an issue that says only that you have a security report, with no
  details, and wait for a private channel.
- Only the newest version gets fixes, and no time is promised for an answer.

## Where it listens

- The server listens on `127.0.0.1:4317`. `--port` or `SUPERGLASS_PORT` names another port. The development
  server (`npm run dev`) listens on `127.0.0.1` too.
- It answers only requests addressed to `localhost`, `127.0.0.1` or `[::1]`. Any other name gets `403`, so a
  web page cannot reach it through a name of its own (DNS rebinding).
- The API refuses a request whose `Origin` header names a page that was not served from this computer. A
  picture, a script or a frame that such a page loads from the API is refused too, where the browser says which
  page asks, as every browser since 2023 does. A link to the API that you press on such a page is answered.
- The agent chat is stricter. Of web pages it answers only the app's own page, because it starts programs
  and spends your tokens.
- So is the list of your packs, which names a folder of your home: of web pages it answers only the app's own,
  where the browser says which page asks, as every browser since 2023 does. An older one's request for a picture
  or a frame is answered as a program's, and the browser keeps the answer from that page.
- Nothing asks who you are.

## Who can reach it

Every program on this computer can use the API, whichever user runs it. It can read, change and delete every
diagram and every kept chat. It can start your agent on your login with a message of its choosing. By
writing the headers a browser sends, it can have the server download a diagram from any public `https`
address, with no question: six times a minute and sixty an hour at the most. It learns from each answer
whether a host's name leads to a private address. Those limits are the server's, for everybody: a program
that spends them leaves none for your own downloads. In the same way it can have the server download the
zip file of any public repository on GitHub and say what installing a pack from it would do: one at a time,
6 times a minute and 60 an hour at the most, counted apart from the diagrams. Within the same limits it can
then have the server install packs from that repository into `packs/` of the workspace, and replace a pack
of the same name, which is moved to `packs/.removed/` and not deleted. That is
right for a computer that is yours alone, and wrong for anything else.

Do not open the port to a network. A server started with `--host 0.0.0.0` or `--host ::` answers under any
name, and one started with any other address but `127.0.0.1` answers under that address: every program on
that network can then do the same. To use Superglass from another computer of
yours, bring the port to it: `ssh -L 4317:127.0.0.1:4317 <the computer that runs Superglass>`.
[docs/running.md](docs/running.md) says more under "Who can reach it".

## Programs it starts

Every program that Superglass starts runs as you: the same user, with the same rights. Superglass asks for
no more, and it starts no other program.

| When | What is started |
| --- | --- |
| `superglass start` | The server, as a background process of its own. |
| A command that opens the app (`superglass start`, `superglass open`, `superglass serve --open`), and the MCP tool `open_in_browser` | Your system's opener for the browser (`open`, `xdg-open` or `cmd /c start`), with a web address and nothing else. It is handed the environment without the variables that end as a key does or that a built-in agent's recipe lists. |
| The page, `superglass start` or `superglass doctor` asks which agents are installed | `<program> --version` for each of `claude`, `kiro-cli`, `codex` and `gemini` that is found, and `kiro-cli whoami`. Each has five seconds. Both are asked with the server's environment without the keys in it and without the marks of another agent session (below), and where an agent's own key is set the server does not ask who is signed in. A program that an `agent.json` names is asked the same way, with the arguments the file gives for its version and for who is signed in. |
| `superglass start`, when you pick the tools (MCP) of Claude Code from its list | Claude Code, once, to add the Superglass tools for every folder: `claude mcp add` with `--scope user`, in your home folder. Start finds it on the `PATH` of your terminal. It gets no input and has 30 seconds. It is handed the environment without the variables that end as a key does or that a built-in agent's recipe lists, and without the marks of another agent session. Start shows nothing of what it prints. With `--connect` or with no terminal it is not started. |
| Each chat message, the questions of `superglass agent bench`, the one message of `superglass describe`, and the one short question of `superglass doctor --try-agent` or of **Try it** in Settings | The agent program you chose: Claude Code, unless you chose another. |
| While the agent works | The agent program starts the Superglass MCP server (`node`), which talks to the local API. On Windows, `taskkill` ends the agent's processes when a message stops, and is handed the same environment as the opener. |
| The folder button of the chat ("Choose a folder…") and the button beside a file that waits for its folder ("Choose its folder…") | The folder dialog of your own computer: `osascript` on macOS, `powershell` with one fixed script on Windows, `zenity` or `kdialog` elsewhere. It is handed the same environment as the opener. |
| An export of a picture, a film or a 3D model | A headless Chromium through `playwright-core`, if you installed Chromium. It opens the app's own page, and is handed the server's environment without the variables that end as a key does or that a built-in agent's recipe lists. It is started with the flags `--disable-background-networking`, `--disable-domain-reliability`, `--no-pings` and `--no-proxy-server`, and with a `--host-resolver-rules` rule by which it finds the host of this server and no other. |
| `superglass update`, after your yes or with `--yes` | npm, twice: the `npm-cli.js` that came with your Node, run by that Node and never found by the `PATH`. It first installs the exact new version into an empty folder in your home, then in the place of your copy. Each run has five minutes and is ended with all that it started when that is over or you press Ctrl+C. The first one is also ended when it has fetched more than 2 GB. No install script of any package runs. npm is handed the home, the folder for temporary files, what Windows needs, `NODE_EXTRA_CA_CERTS` and nothing else of your environment, and two empty files in the place of your settings of npm and of this computer's: no key, no token, no other registry. In a project, npm reads that project's own `.npmrc` too, for example for a proxy. What decides which git npm starts, where it installs and whether it writes `package.json` and the lock file is said on the command line, which counts for more than that file. In a member of a workspace, npm is not started. |
| **Update and restart** in the app, after your press | The same as `superglass update --yes` runs: npm twice, and git for a copy in a repository. Then the server starts the new version, as a background process with the words, the folder and the environment that you started the server with. That process takes over the port and the old one ends. The button is there only for a server that `superglass start` put in the background, that answers this computer alone and that does not run as root. The press names a version, and the server takes no other than the one that it learned from `registry.npmjs.org`. If you stop the server while npm runs, npm is ended too. |
| The command and the button, after each of the two runs of npm | The new version's own command line (`node cli/bin.js version --json`), which loads the whole server and answers its version. It is handed the same variables and has a minute. |
| `superglass update`, `superglass update --dry-run` and the button, for a copy in a project that is in a git repository | `git config`, to see whether the settings of the repository name a filter, which is a program that git starts when it looks at a file. If they do, git is asked nothing more and nothing is installed. If not, `git status` for `package.json` and the lock file, to see that nothing there is uncommitted. git is taken from the `PATH`, but never from the project or from a `node_modules`. It runs no hook and no file watcher, fetches nothing, looks into no other repository inside this one, is handed your home and those two settings alone, and has ten seconds for each question. |

### What the agent in the chat may do

The agent's program gets the server's environment without the keys in it and without the marks of another
agent session. A server that was started from inside a session of an agent program (a terminal that the
agent opened, a task that it ran) holds the variables by which that program knows a session of its own;
the agent of the chat, the list's checks and the command of Claude Code that `superglass start` runs are
started without them, and a recipe that sets one in its own `env` is followed (docs/agent.md,
"Adding a harness", names each). The opener, `taskkill`, the folder dialog
and an export's browser are no agent's program and are handed them. A variable whose name ends in
`_API_KEY`, `_TOKEN` or `_SECRET`, or that an agent's recipe lists as its own, is handed only to the program
of a recipe that lists it: `ANTHROPIC_API_KEY`, set in the terminal that started Superglass, is handed to Claude
Code's program and to no other agent's (docs/agent.md, "Adding a harness", has each built-in agent's list).
A program that the server starts runs as you and can still read what the server itself was started with:
this keeps a key out of another agent's hands by accident, not from a recipe that means harm. What that
program prints is scrubbed of the key before the chat shows or keeps it: a key of eight characters or more
as it was handed, not a shorter key, another writing of it or a part of it (docs/agent.md says each). A cloud
role's variables (`AWS_SESSION_TOKEN` and `AWS_CONTAINER_AUTHORIZATION_TOKEN` among them, which end as a key
does) and everything else that is no such mark, a secret under another name too, reach every agent's program, and the
list's checks, the opener, `taskkill`, the folder dialog and an export's browser as well. It works in a scratch folder of its own in the system's temporary folder, outside every
repository. A request never carries a command: it names an agent by its id, and the program and its
arguments are the server's own.

**Claude Code** is started with `-p` and these limits:

- Only the Superglass MCP server is loaded (`--strict-mcp-config`).
- Of its own tools it has the sub-agent tool (`--tools Task`): no shell and no file tool. Of the web it has
  none unless the message's request asks for some. The app's page asks, at each message about a diagram,
  for what the chat's row "Web" says, which is "Links I paste" until you change it: `WebFetch` then joins
  `--tools` and is allowed for the hosts whose addresses stand in your message. "The whole web" gives
  `WebFetch` and `WebSearch` for every site. A message with no address, and "No web", give neither. A
  program on this computer can ask for the same in a request of its own; a server that other computers can
  reach gives none. With `WebFetch` Claude Code also reads, by a rule of its own, a list of documentation
  sites that it keeps. With any of the web, a fetch of this computer's own names (`localhost`, `127.0.0.1`,
  `[::1]`) is denied. [docs/agent.md](docs/agent.md) says under "The web" what a page from the web can then
  do. These flags are not tried with a whole message.
- The chat's Superglass tools are allowed by name. Six are denied: `export_diagram`, `embed_diagram`,
  `delete_diagram`, `open_in_browser`, `send_live_events` and `save_brand`. Two of the allowed read a file at a path
  that the agent names,
  anywhere on this computer that you can read. `run_scenario` reads only a file whose name ends in `.json`,
  `.jsonl` or `.ndjson`, and of one that is no trace it says that it is none, and no character of it.
  `create_diagram` reads only a file whose name ends in `.drawio`, `.dio` or `.xml`, and of one that is no
  draw.io diagram it says that it is none, and no character of it.
- Nobody is asked (`--permission-prompts none`), and what is not allowed by name is denied
  (`--permission-mode dontAsk`).
- No slash commands. Your own login and user settings are used (`--setting-sources user`), and no project
  settings.

**If you name a folder in the chat, or run `superglass describe <folder>`**, Claude Code is started in that
folder with three tools that read:
`Read`, `Glob` and `Grep`. Reads outside the folder are blocked, but for Claude Code's own files under
`~/.claude`. Every tool that writes a file or runs a command is denied by name, and so is every tool of the
web but the one that the row "Web" gives for that message (`WebFetch`; at "The whole web" `WebSearch` too).
Your own hooks are off; hooks that an administrator manages are not. Some folders are always refused: your home folder
and the folders above it, the places where programs keep keys and settings (the folders in your home folder
whose names begin with a dot, Library, and AppData on Windows), and the system's own places. A
server that other computers can reach refuses every folder. This road is not tried with a whole message.

With a message, the server also takes the paths of files in that folder, from the app's own page alone. Each
file passes the same checks as the folder, and is checked again just before the agent starts. The agent is
told where each file is in the folder and how large it is, and it can read everything in that folder, not
only those files; the server opens each file once to check its text, up to 2 MB, for a secret, and keeps
nothing of it, and the chat keeps only the names of the files.

The app's own page can also ask the server where a file is in one folder, by the file's name, size and date.
The folder passes the same checks first. The server reads names, not files: it stays on the folder's own
disk, skips folders whose names begin with a dot and `node_modules`, goes at most 8 folders deep, reads at
most 20,000 names and starts no new step after 2 seconds. It answers where the file is inside that folder, or
that it was not found. It answers a place only where the disk, asked again, says that a plain file of that
name, size and date is at that path under the folder; it follows no link that it sees and opens no file. Its
log has counts, never a name or a path.

When you add files to a message in the Agent tab, the page reads each file's name, size and date and nothing
of what the file holds: it asks this search with those three, and the message then names the places that the
server answered. A picture that is not in the folder of the chat is read in the page as a pasted picture is, and
goes to the agent with the message. A file whose name is a usual name of a key file or of a file of settings for a program
(`prod.env`, `id_rsa`, `.npmrc`) is not added, and a copy of a key file, named with one more ending such as
`.bak`, `.old` or `.1` (`server.key.bak`), is not added either. That check reads the name alone, never the
file.

**Kiro CLI, Codex CLI and Gemini CLI** have recipes of their own. Kiro CLI trusts the chat's Superglass tools
alone (`--trust-tools`). Codex CLI keeps its shell, in a read-only sandbox (`--sandbox read-only`), and is
never started in a folder of yours. Gemini CLI is allowed the Superglass MCP server alone
(`--allowed-mcp-server-names superglass`), and a settings file in the scratch folder excludes its own tools.
None of the three has been tried with a whole message.

[docs/agent.md](docs/agent.md) says more under "Safety rules".

### An `agent.json` starts any program it names

The chat's list of agents can be changed by a file: the one `--agent-config` names, else the one
`SUPERGLASS_AGENT_CONFIG` names, else `agent.json` in the workspace folder. Such a file names a program and its
arguments. The server starts that program to ask its version and, where the file says how (`signedOut`), who
is signed in, when the page, `superglass start` or `superglass doctor` asks which agents are installed, and
again at each chat message. So whoever can
write into your workspace folder can make Superglass start a
program as you. Keep the workspace folder yours alone, and read the `agent.json` of a workspace that came
from somebody else before you start Superglass on it. Superglass writes no such file itself, and its shelf of
extensions never takes a file's name from a request. The variable's earlier name still works when the new
one is not set: [docs/changelog.md](docs/changelog.md) gives that name.

The workspace's own `agent.json` is not used at all when a recipe in it sets a variable named as a key is (a
name that ends in `_API_KEY`, `_TOKEN` or `_SECRET`) or says where a key comes from; a secret under another
name, or written anywhere else in the file, is not found.

## What it writes, and where

**The workspace folder.** With `superglass start` it is `superglass-diagrams` in your home folder. With
`superglass serve` it is `diagrams` in the folder you run it in. `--dir` or `SUPERGLASS_DIR` names another. An MCP
session that starts a server of its own uses `diagrams` in the folder the agent program was started in, or
`superglass-diagrams` in your home where that folder cannot be written. In it:

| What | What it holds |
| --- | --- |
| `<id>.superglass.json` | One diagram a file. This is your work. A diagram is read only from a plain file of 300 MB at the most. |
| `.history/` | The last 50 states of each diagram. A link named `.history`, or a diagram's folder in it that is a link, is left as it is: nothing is kept, read or removed through it. An earlier state is read only from a plain file there that is no larger than a diagram's file may be: a link or anything else under such a name is left as it is. An earlier state that is too long to open is moved aside inside that folder under a name that the app makes; at most three are kept for a diagram. |
| `.chats/` | What was said in each chat with the agent, as it was typed. The folder is your user's alone (mode `0700`, each file `0600`). A key pasted into a chat stays in its file until the chat is deleted. |
| `.linked/` | The copies of the linked diagrams you downloaded: each a diagram as the validator understood it, under the SHA-256 of its address, and a small file with its host, the time, the body's weight and SHA-256, the copy's SHA-256 and what the host said of the file's version (its entity tag, a text of the host's choosing in a fixed shape, and its date of change), never the address. After a check found a change, the changed file lies beside the copy until you take it, and after an update the copy from before it; the small file says the same of each. While a file is written or moved it has a temporary name (`.<name>.<12 hex>.tmp`); one is left there only where a step failed and could not be undone, where the server was stopped in the middle of it, or where an update found a file in the place of the previous copy that the small file does not name: that file is moved aside, never removed. “Forget the copy of the linked diagram” removes the files that are kept for one address: the copy, a changed file that waits, the copy from before the last update and the small file. 200 addresses and 500 MB at the most. The folder is your user's alone (mode `0700`) and out of git. One that came with the workspace is made so the first time a copy is kept in it; what git already tracks of it stays tracked. Each file Superglass writes there is `0600`. An agent that works in the workspace folder can read it. A file there that bears more than one name is not read: its diagram is asked for again. The names of the folder are read up to 2,001 and no further, so in a folder that holds more names than that the list shows only some of the copies. |
| `.copies.json` | Which diagram holds a copy of which, by their ids. Delete one that came with somebody else's folder. |
| `.recordings/` | The recordings of the canvas that the app asks the server to keep (`POST /api/recordings/keep`): each as the bytes that came, under a name that the server makes, and a small file with the drawing's name, the time it was made, its length and its weight. A recording holds the whole drawing. It also holds, with times, where the pointer was and, by their ids: what was selected, which shape, connector or Sankey band the pointer was on, which loop was picked or lit, whose card was up and which neighbour was pointed at in it, over which shape the small 3D model stood, which layer you were on, how strongly each layer was drawn and which commands you chose. It holds no words of a card. Whoever gets the file or the folder can read all of that with the drawing. The folder is your user's alone (mode `0700`, each file `0600`) and out of git. One that came with the workspace is made so the first time a recording is kept in it; what git already tracks of it stays tracked. It keeps 100 recordings, 50 MB each and 500 MB together at the most, and nothing is removed until you forget a recording. The app keeps a recording when it ends: at Stop, or when it ends by itself. Discard removes the kept recording of the take in hand, and Forget in the list of recordings removes the one it is pressed on; Close and leaving Record leave it kept. Only the app's own page, on a server that answers this computer alone, keeps, lists, reads and forgets them. The page sends a recording only after the folder has answered it as the app's own server does: when Record first goes on it asks once, with an empty request, and a host that answers anything else is sent no recording. |
| `files/` | The files that diagrams use, each under its SHA-256 hash: 2 GB at the most, unless `--max-files` or `SUPERGLASS_MAX_FILES` says otherwise. Only plain files count: a link there is ignored. What an interrupted upload left counts too, and is removed when you add a new file a day later or more. |
| `extensions/` | The views, rules and icon sets you added, with their earlier states in `extensions/.history/`. Where `extensions`, its `.history` or the folder of one extension in it is a link, nothing is written, kept or removed through it, and the app says so. An extension whose file is a link is listed and not changed. The app looks again right before it writes, and on Linux it holds the folders open for the whole write, so a file goes into the folder that was there when the write began or nowhere. |
| `packs/` | The packs of icons and shapes, each a folder of its own: the ones you copy in and the ones you install. The folder is made with the first pack. Superglass writes there only when you run `superglass pack install` or `superglass pack remove`, or for a request of the app's own page that installs packs from GitHub (`POST /api/pack-install`). A pack arrives complete or not at all. For a pack installed from a GitHub address, Superglass also writes one small file, `packs/.origin/<id>.json`, with the repository, the folder, the commit, the time and the SHA-256 of each file, and that file moves to `packs/.removed/` with its pack. `superglass pack list` repeats what that file says: it is a record, not proof of where a pack came from. A pack that you replace or remove is moved to `packs/.removed/`. It is never deleted, and that folder only grows: empty it yourself. During an install a pack is in `packs/.incoming-<12 hex>/`. If Superglass is stopped mid-install, that folder stays. A later install moves it to `packs/.removed/` once it is an hour old. Where the workspace folder is itself a link, `packs/` is made where the link leads, where everything else in this table is written. A link named `packs` is left as it is, and nothing is read through it. |
| `open-factory/` | The factory folders (Open Factory Spec) that you copy in to open them in the app. You make the folder when you copy the first one in. Superglass reads what you copy there for the app's own page and writes nothing into it: [What Superglass reads from a factory folder](#what-superglass-reads-from-a-factory-folder). |
| `.superglass-started.json` | The address of the app that `start` last started for this folder. `start` also writes the same address to a second file, under the file's earlier name. `stop` takes the files away that name the app it stopped; what is not such a note stays. A command follows the note only to an address of this computer. |
| `agent.json` | Only if you write it: [An `agent.json` starts any program it names](#an-agentjson-starts-any-program-it-names). |

**The system's temporary folder.** The log of `start` (`superglass-serve-<time>.log`), which Superglass never
removes. It is a new file at every start and your user's alone (mode `0600`): a file, a folder or a link that
already has its name is left as it is. Each chat's working folder: the agent's MCP configuration, the agent program's own settings files and the pictures of a message.
It is your user's alone (mode `0700`) and is removed when the server stops.
`superglass export` and `superglass screenshot` start a server of their own when a picture, PDF, video or 3D
model, or a PowerPoint with a picture of the view, has no running server to draw it. That server offers no
agents, and its workspace is an empty folder here, `superglass-render-…`: your user's alone, and removed when
the command ends. If the command is stopped in its first moments, the empty folder may stay.

**Your browser.** Its storage for the app's address keeps how the window looks (the theme, the recent
diagrams) and the drawings you have not saved to the workspace. A copy of a linked diagram that you opened
is such a drawing. The storage also keeps which linked diagrams you had downloaded yourself, by workspace
folder and address, so that the app can say of a kept copy whether it is your own download: the folder's
path and each address whole, with its query, as plain text, for the 200 addresses of a folder and the 20
folders that were written last. In the same way and within the same bound it keeps for which linked
diagrams the app checks for changes by itself, and when it last asked, by workspace folder and address.
Forgetting the copy of a linked diagram takes its address out of both, for that workspace folder.

**Your agent's own folder.** The agent program keeps its own record of each chat (Claude Code: under
`~/.claude/projects/`). Superglass does not write it, and deleting a chat in the app does not remove it.

**Your home folder.** `superglass start` keeps one small file there, `.superglass/settings.json`. It holds
one line for each thing you said no to when `start` offered it (the skill of an agent, the tools of an
agent), so that you are not asked for that thing again; one line where Claude Code added the tools or said
that it already has a server under their name; and nothing else. A question that you left (Ctrl-C, a closed terminal) is not kept as a no. `superglass start --ask` asks about the things you said no to again, and what you pick there is taken out of the file.
`superglass skill install` keeps a second file beside it, `skills.json`: for each folder that it wrote the skill
into, for Claude Code, Kiro or Codex, a SHA-256 of every file that it wrote there. By it a later version knows a
copy that nobody changed.
`superglass update` works in the folder `update` beside it, which only you can read: a file that says that an
update is at work, and one folder with the new version and what npm fetched for it. Both are gone when the command
ends. What an update left that was cut off is taken away by the next one, once it is 20 minutes old. The command
writes the new version in the place of the old copy; in a project npm also changes `package.json` and the lock file. It
writes the skill of an agent again only where it is the one that the app wrote. **Update and restart** in the app
writes the same, and the log of the server goes on in the same file.
To say whether the skill is installed, the server looks into the folders where Claude Code, Codex and Kiro
keep skills (`~/.claude/skills`, `~/.agents/skills`, `~/.kiro/skills`): it reads the names there and the files
of the Superglass skill, and writes nothing. `superglass start` writes the skill there only where you say yes to it at the question it asks at a terminal, or with `--set-up` or `--connect`. A no writes nothing.
To say whether an agent has the Superglass tools (MCP), the server reads the file where Kiro CLI and Codex CLI
keep their MCP servers (`~/.kiro/settings/mcp.json`, `~/.codex/config.toml`). It says yes or no and writes
nothing. `superglass start` adds one entry, for the Superglass tools, to such a file only where you say yes to it at that question, or with `--set-up` or `--connect`. At a terminal the list shows every file and folder first, says where a yes
makes a file, and says what the entry runs; `--connect` writes without
showing them. Every other entry in the file stays as it is, in its order; blanks inside an empty `{}` of
`mcp.json` may go. Where the file is not there, it is made, and for Kiro CLI the folder `~/.kiro/settings` with
it.
While it adds the entry, `start` keeps a small file of its own in that agent's folder (`~/.kiro` or `~/.codex`;
its name begins with a number and ends in `-adds`). For Kiro CLI it writes the new text to a second file beside
`mcp.json` (`mcp.json.<letters>.new`), which then takes its place. Both are gone when it is done.
It leaves a file as it is, and says so in one line, where the file is not a plain file of your own (a link,
say), is read-only, is larger than 1 MiB, sets its MCP servers in a way that `start` cannot tell, or already
holds, under the key of that entry, something that does not run this app's command.
Where `KIRO_HOME` or `CODEX_HOME` is set, `start` offers no tools (MCP) for that agent and adds no entry, and
the server says nothing of its tools. Its skill is still offered, in `~/.kiro/skills` or `~/.agents/skills`.
Where no home folder is known (`HOME` is empty or is not a full path), `start` and the server look at none
of these files and folders of an agent, and `start` writes none.
In your home, `start` writes nothing else: the small file above, the skill, and that one entry. It reads and
writes nothing of Claude Code's settings. Claude Code writes them itself, when `start` runs its command.

**Only when you type the command.** A command writes the file or the folder you name in it
(`superglass export --out <file>`, `superglass scaffold --out <folder>`,
`superglass agent bench --out <file>`, `superglass describe --out <file>`).
Without `--out`, `superglass export` and `superglass screenshot` write one new file in the current folder
and never overwrite one. The file is named after the diagram; where the command asks a server, that server
names it. Only what follows the last `/` or `\` of that name is used, so the file never lands in another
folder. The command writes nothing if that name does not end with the format's extension, holds a control
character or one of the invisible characters that Superglass keeps out of its own file names (a zero-width
space, a filler, a variation selector, a direction mark), or ends with a space or a dot. The joiners that
Persian, Hindi and emoji are written with (U+200C, U+200D) and the selector behind an emoji are allowed.
Where a server chose the name, a Markdown export is also not written under a name that agent programs read
as their instructions (the names listed below for the MCP server): name the file yourself with `--out`.
`superglass skill install` copies the Superglass skill to where an agent program looks for skills:
`~/.claude/skills/superglass` by default, or the folder for Kiro or Codex, `~/.agents/skills/superglass`
(`--target agents`), or one you name. With `--force` it renames a copy of the skill that lies there under an
earlier name, and overwrites the skill's files in it; it deletes nothing. `superglass start` installs the
skill the same way for an agent it finds, and only where you pick it from its list at a terminal or pass
`--connect`. An export through the MCP server
is written into the workspace's `exports` folder, or to the path the agent names; the file always gets the
extension of the export's own kind. `embed_diagram` writes one page there, `exports/<diagram id>-embed.html`,
only for a block of more than 40,000 letters, and takes no path. A file that is written with no path is named
after the diagram's id and lies in `exports`: an id that is not the plain name of one file is refused. An
export is not written over the file of a diagram of the workspace. A file at its path that has a second name
(a hard link) is not written into: that name is taken away and the file is made new, so the other name keeps
what it held. A Markdown export is not written to a path the agent names where agent
programs would read it as their instructions: a file named `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,
`AGENTS.override.md`, `AGENT.md`, `GEMINI.md`, `QWEN.md`, `CRUSH.md`, `WARP.md`, `replit.md`, `SKILL.md` or
`copilot-instructions.md`, in any capitals, or a file in or below a folder whose name begins with a dot.
These are the names that common agent programs read by default; a file that a program was set to read
under another name is not among them. The path is judged as it would be written: inside the workspace
folder the folders under it count, and a path that leaves the workspace folder is judged from the folder it
climbs to. Nor is it written where the file of that path is a link, or a folder that stands on the way to
it under the workspace folder (under the folder the path climbs to, where it leaves the workspace), and
with no path no export of any kind is written where `exports` in the workspace folder or the file in it is a
link. No export of any kind is written where the file of a path the agent names is a link, or where anything
but a plain file stands at the name of the file: this is
looked at when the export is asked for and again before the file is written. Nor is an export of any kind
written where a folder on the way to the file of such a path, under the workspace folder, is a link that
leads out of the workspace folder or nowhere, as that folder stands when the tool looks: before the drawing
is made and again before the file is written. Through a link that stays inside the workspace folder it is
written, and the answer names the real path of the file. Where the workspace is not on
this computer, the MCP server makes a
folder of its own in the system's temporary folder for these files (`superglass-exports-…`, your user's
alone): they stay there until you or the system remove them. That folder is as safe as the temporary folder
is: where others use the computer and can rename what is yours in the temporary folder, set `TMPDIR` (on
Windows: `TEMP`) for the MCP server to a folder that you alone can write in. After that, do not reuse a path
from an earlier export: it is in the old temporary folder, where the MCP server no longer checks that its
folder is yours alone.

[docs/running.md](docs/running.md) has this list under "What is kept where".

## What it calls outside your computer

- **No telemetry.** Superglass sends no analytics and no crash reports.
- **New versions.** A copy installed with npm asks `registry.npmjs.org` by itself which version is the latest:
  about a minute after its server starts, then at most once an hour. It sends the package's name and
  nothing about you. To switch it off, start it with `--no-update-check` or set `SUPERGLASS_NO_UPDATE_CHECK=1`.
  The flag goes on `superglass start` or `superglass serve`. The request holds the name
  `@inceptionstack/superglass` and that Superglass asks, and nothing else: no version, no login, no token, no
  cookie, nothing of you, your drawings or your computer. The whole request is one `GET` of that name with
  `/latest` after it, and five headers: `host`, `accept: application/json`, `accept-encoding: identity`,
  `connection: close` and `user-agent`, which holds the app's name in small letters. npm sees your network
  address, as with any request. Of the answer it takes two things: the version number and, where the release says
  them, a few lines on what is new, for 5 releases at the most, 6 lines each, 160 letters a line. The lines are
  shown as plain text, never as a link or as markup; where one of them holds a letter that is not seen, none is
  taken. The server keeps both in memory until it stops and writes nothing.
  A server that stops in its first minute has asked nothing. Nothing is installed by this: that takes
  `superglass update` or your press on **Update and restart**. These do not ask by
  themselves: a copy from a clone or a release archive, a server that listens beyond this computer (`--host`
  with anything but `127.0.0.1`, `localhost` or `::1`), a server where `CI` is set, and a
  server that `superglass mcp` or an export starts for itself. A server that an agent starts by typing
  `superglass start` or `superglass serve` is a server like any other: in a copy installed with npm it asks.
  `superglass update --check` and `superglass update --dry-run` ask the same question when you type them. Every
  such request goes straight to that host, not through a proxy: where only a proxy reaches the network, there is
  no answer. The host's certificate is checked against the certificates that Node trusts, and one that you add
  with `NODE_EXTRA_CA_CERTS` is trusted too. With no network or no answer, the command says so, and the app
  works the same. With the variable set, the command asks nothing too. No other command asks.
  The card that says a newer version is out has a link to the changelog of that version on GitHub: nothing is asked
  there until you press it, and then your browser opens the page in a new window, without the address of the app.
- **No font host.** The page's own fonts are bundled, and a character they lack (an arrow, Greek, Hebrew,
  Chinese, an emoji) is painted with your computer's own fonts.
- **Speech.** When you dictate, the server sends the sound to a Whisper program of your own: at
  `127.0.0.1:8080`, or at the address `SUPERGLASS_HEAR_URL` names. Whatever answers on that port gets the sound,
  so set the variable if another program of yours uses 8080. The server starts no such program and keeps
  nothing it heard.
- **Speech read aloud.** A server sends text to a speech service only if you started it with
  `SUPERGLASS_ELEVENLABS_API_KEY` set to your own key for ElevenLabs, or with
  `SUPERGLASS_CARTESIA_API_KEY` set to your own key for Cartesia. Without the variable nothing is sent to
  that service:
  that is how to switch it off. With it, when the app's own page asks to have a line read aloud, the server
  sends the text of that line, the id of a voice, and your key in a header to `api.elevenlabs.io`, or to
  the address `SUPERGLASS_ELEVENLABS_URL` names: another server of ElevenLabs, or a port of this computer
  (`http://127.0.0.1:<port>`). Whatever answers on that port gets the text and the key.
  With the key for Cartesia the same goes to `api.cartesia.ai`, or to the address
  `SUPERGLASS_CARTESIA_URL` names: that server, or a port of this computer.
  Each service is sent its own key and never the key of the other.
  A line that holds one of these two keys, exactly as the server was started with it and where the key has
  eight characters or more, is not sent to a speech service; a key that is set under a variable's earlier
  name counts as one of them.
  A line of the text
  that looks like a secret is left out first; that check is a help, not a promise.
  A voice whose id holds one of these keys is refused, and nothing is sent: the key as the server was
  started with it, where the key has eight characters or more, or its letters and digits, eight or more,
  in any capitals, forward or backward, with any other characters between them.
  The word for the next page of voices is held to the same, and only a word that this server got from that
  service is sent back to it.
  The app's page sends an answer
  only when you run “Have ElevenLabs read the last answer” or “Have Cartesia read the last answer” from the
  list of commands, for that one answer:
  its first two sentences, never by itself, only for an answer that you asked for yourself in this browser
  tab, and not while a talk is presented or a take is recorded. The check does
  not find every secret, so an answer that quotes one may still send it. The server asks only
  for the app's own page, on this computer (a program can say so too: see "Who can reach it"). It sends at
  most 30 lines of 1,000 characters and asks for 6 lists of voices in a minute; the count starts anew when
  the server starts again, and a list of services asks every service that has a key, with its own key and no text. By default
  ElevenLabs keeps the text and the sound in your account's history, and may keep logs after you delete them.
  Its own pages said so in December 2026.
  Each of the two commands sends text to the service that it names and to no other.
  A press asks the service of its row whether it answers, with its own key and no text, and asks no other service;
  with a voice that you chose it sends the line alone.
  Which voice reads for a service is kept in this browser's storage as an id. The app writes it only at a press
  in Settings: no agent, no drawing and no address of a page sets it, and it does not change which service an
  answer is sent to.
  Listing the voices of a service in Settings asks that service alone, with its own key and no text.
  **Hear it**, under that list, sends one fixed sentence of the app and the id of the marked voice to that
  service alone, with its own key, only at a press. It counts as one of the thirty lines that the server
  takes in a minute.
  When the page loads it asks its own server which services it was handed; the server answers from what it
  was started with and asks no service, so nothing is sent to a speech service before a press.
  Cartesia may keep the text and the sound unless your organisation has switched on Zero Data Retention.
  Its own pages said so in November 2026.
  The key stays in the server's environment: it is written to no
  file and no log, and no agent's program is handed it.
- **The live feed.** The page opens a WebSocket to an address that you type.
- **Linked diagrams.** The page sends for the diagram that a Diagram shape links to at an `https` address
  only after you went inside the shape yourself and said yes to a question that shows the host and the
  whole address: never when a diagram is opened, drawn or changed, by you or by a program. Going inside
  first asks the server for the copy that the workspace keeps of that address, which reaches no host, and
  a kept copy opens with no question. The server
  downloads a diagram from the web only when a request names its address
  (`POST /api/linked`), and it takes such a request only where it says that it comes from the app's own
  page, on this computer (a program can say so too: see "Who can reach it"). It refuses an address that is
  not `https` on port 443, that carries a name or a password, or whose host is a number, this computer, or
  a private, link-local or carrier network. It tells your network from the web by the address alone: a
  machine of your network that has a public address can be asked. It looks the name up once and connects
  to the address it checked. It follows no redirect. It sends the address and that Superglass asks, and nothing
  else: no cookie, no referrer, nothing of your diagrams. When you ask it to check a kept copy for changes
  it also sends what the host itself said of that copy's version when it sent it (its entity tag and its
  date of change): a host can tell by that that the same copy asks again. It sends them only of a copy
  that this running server downloaded itself. Of a copy that came with the workspace, or that an earlier
  run of the server kept, it tells the host nothing: it downloads the whole file and holds it against the
  copy. After your yes to a download, or once you switch it on for a kept copy with the command below,
  the page also has the server ask that address in the same way when you yourself go inside a shape that
  links to it, once in 24 hours at the most. The host learns by it that the diagram
  is being opened, when, and from which network address, and, of a copy that this running server
  downloaded itself, what the host said of its version. Nothing is asked when a diagram is opened, drawn
  or changed, by a clock or by a program. “Check the linked diagram when I go inside”, in the list of
  commands or in the shape's menu, switches it on and off for an address. An address whose check was answered is not asked again within the minute while the copy is the one
  that was checked (a check whose asker went away, or that failed by the server's own trouble, may go out
  again sooner), and never more than 6 requests a minute and 60 an hour leave the server for linked diagrams.
  A file that has changed is kept beside the copy and offered: the copy is yours
  to update, and the one before it is kept for one step back. A changed file and an earlier copy are
  offered only where this running server put them there itself: what a workspace from somebody else brings
  in their places is never taken as your copy. What comes back is passed on only if it is a
  diagram the validator takes, written again by the server, and 10 MB at the most both as it comes and as
  it is written. Where the host sends on to
  another `https` address, the page is told that address and nothing is asked of it. The question shows the
  host of that address on a line of its own, and takes the press only while the end of that host is in view. You can link the shape
  to that address with one press, and a download from it is asked about first, as for every address. Of anything else that
  is no diagram, the page learns the host's status or the kind of fault alone. Nothing in a diagram is run.
  What the validator understood of a download is kept in the folder `.linked` of the workspace, under a
  name the address cannot be read from, and is answered again from there with no network. A kept copy goes
  through the validator again each time it is read, so a workspace that came from somebody else with such
  a folder in it can make the server answer nothing but a diagram, and the page is told that this server
  did not download that copy. The server's log gets one line for each download and each check: the host and what came of
  it, never the rest of the address. “Forget the copy of the linked diagram”, in the list of commands or in
  the shape's menu, asks you first and then has the server remove what it keeps of that one address. That
  asks no host, and going inside the shape then asks you again before anything is downloaded. “Kept copies
  of linked diagrams…”, in the list of commands, lists the copies that the workspace keeps: for that the
  server asks no host and opens no copy, and tells the page of each copy only its host, when it was
  downloaded, what its files weigh and the hash that names them, never an address. A program on this
  computer can read that list too (`GET /api/linked`): the same of each copy, never an address. The command
  line and the MCP server have no way to forget a copy: that removes files for good, so it stays with you in
  the app, which asks you first.
- **Packs from GitHub.** `superglass pack install` calls outside only when you run it with the address of a
  repository on GitHub, or of a folder in one. It then asks `codeload.github.com` once, for one zip file of that repository. It sends the
  address and that Superglass asks, and nothing else: no login, no token, no cookie. It follows no redirect,
  takes 10 MB at the most and waits 60 seconds at the most. The zip file stays in memory and nothing of it is
  run: its packs are read as the packs of a folder are, and written only after your yes. Of a pack that says
  it brings views and rules, up to 12 files of its folder `extensions/`, each up to 200,000 bytes, are read to
  say what they are. The command adds one only after your yes to it, typed at its question or as `--yes` at a
  terminal. The window of the app adds them only where you tick that yourself. They count toward the 16 MB that one reading of the zip
  unpacks; an install reads the zip twice at the most.
  A name that is also
  a folder or a file where you run the command is never asked of GitHub. The server asks the same host in
  the same way, within the same bounds, for two requests of the app's own page (`POST /api/pack-install`).
  The first hands it such an address: the server answers what an install would do, with a
  random word for that answer, and writes nothing. The address is the one in the field: typed, or laid
  there by "Update…" from the note beside a pack, which can come with a workspace from somebody else. It is
  shown before it is sent, and sent only when you press Look. That answer also holds the files of up to six samples
  of each pack that would be installed, as text from that zip file. The page reads each sample with the
  readers that it uses for an installed pack and shows its own drawing of it; the name of a sample is plain
  text. The second names that word and the
  packs to install: the
  server asks the same host once more, for the commit that the first answer showed, and writes only the
  packs that the request names, and only where an install would still do with each what the first answer
  said and the files of each are those that the first answer was made from. For a pack where you ticked that,
  it then adds the views and rules that the first answer showed as new, each only if its file is still the
  same; a request made under the name of an agent gets none added. The server keeps a word in
  memory with the commit and what the answer said of each pack: 8 words at the most, each for 10 minutes and
  for one install.
- **The page's policy.** The server sends the page with a Content-Security-Policy (`server/pagePolicy.ts`):
  the page loads from and calls its own address alone, may open a WebSocket to any address (the app opens one
  only to the address you type for the live feed), and cannot be shown in a frame by another site. The policy
  does not restrict inline scripts or `eval`. The development server (`npm run dev`) sends no such policy.
- **Your agent.** The agent program talks to its own service with its own login. Superglass sends nothing there
  itself.
- **Pages your agent reads.** Claude Code alone is given the web by the app, as far as the chat's row "Web"
  says: at "Links I paste", which is how the app comes, it fetches pages of the sites that your message
  names, from this computer; at "The whole web" any page, and it searches the web; at "No web" none.
- **Installing.** `npm install` fetches the packages from npm's registry, and installing Chromium for
  pictures downloads it. You run both yourself. `superglass update` fetches the newest version from that
  registry when you type it and say yes.

## What Superglass reads from a 3D model file

A 3D model that you drop on a drawing, choose with Insert › From a file, add at the command line
(`superglass files add` with `--diagram`), or that an agent adds by its path (`"model"` of the MCP tool
`add_shapes`), may come from somebody else. It is
read as a stranger's file.

- **Which files.** An STL file (binary or text), a 3MF file, a PLY file, a GLB file, a glTF file, with the
  `.bin` file of its bytes where that comes in the same drop, an OBJ file, with the `.mtl` file of its colours
  where that comes in the same drop, and an AMF file. Any other model, and a glTF whose `.bin` file
  did not come with it, is kept as a file and is not read as a model. A name that two files of the same drop
  have is taken by neither: nothing says which of the two a model means. The command line reads a file as a
  model only where the file that it opened lies in the folder of its diagram or in a folder inside it, and by
  itself: no file beside it is read. The MCP tool reads a file on the MCP server's own computer, at a path that
  an agent wrote, under the same rule and one more: the path must end as a model file ends, and it is judged
  under the workspace folder before the file is opened and again on the open file before a byte is read. The
  tool stores no model file as it came: the store gets the small form that the reader made, and nothing where
  the reader made none.
- **Where.** In a worker of the page, and for the command line and the MCP tool in a thread of its own, one at a time in the MCP server, that is handed the bytes
  of the one file, no arguments and an empty environment: never on the page's own thread, never on the thread
  of a command and never on the server. Whoever asked ends the worker or the thread when reading a file takes
  longer than 10 seconds. The thread is no sandbox of the system: what holds a file in is the reader's code. The reader's code holds no way to ask the
  network, and nothing that a model file names is ever fetched.
- **Within which bounds.** A file of at most 100,000,084 bytes and 2,000,000 triangles. The count that a file
  claims is held against the file's real length before anything is made from it. A model of more than
  100,000 triangles is made coarser until it has at most that many.
- **What is kept.** Never the file. Superglass writes its own small form of the model (at most 100,000 triangles
  and 2,000,032 bytes) and stores that, in the workspace's store or inside the drawing. The form holds the
  model's size, its corners and how many triangles the file had, and nothing else: no name, no text, no
  address.
- **What a drawing from somebody else can make the page do.** A drawing names its models by the hash of
  their form. The page takes such a form only where its real length is one that a form can have (the
  server's answer is held to that length before a byte of it is read), reads it in one pass that is bound by
  that length, and draws at most 1,000,000 triangles of models in one drawing: a model past that shows a
  plate that says so. It reads one form in a turn of its thread, asks the store for six at a time, and keeps
  a flat picture of at most 64 models of a drawing. What a drawing says of a model beside its bytes (how many
  triangles, how large) sizes nothing that the page makes but the base of the model's shape, which is kept
  within the bounds of any shape.

## What Superglass reads from a factory folder

A factory folder written in the Open Factory Spec may come from somebody else. `superglass new
--from-open-factory <folder>` reads it as a stranger's folder and draws it; with `--dry-run` it only reads.

- **What is read.** `factory.yaml` at the top, and the files that the spec names under `stages`, `workers`,
  `skills`, `automations`, `runners`, `webhooks`, `scorers` and `benchmarks`. No other folder is entered. No
  other file is opened. Nothing in the folder is run or fetched, and nothing is written into it.
- **How a file is opened.** From inside its own folder, by its name alone, and only as the plain file that
  was listed: where a link, a pipe or another file stands there by then, or the file has another size, the
  command stops and the folder is refused. No more bytes are read from a file than its listed size and one
  more: where that one more comes, the file has grown and the folder is refused. No byte is read of a file
  that has more than one name (a hard link), for its bytes may also stand outside the folder. Where the
  system does not say how many names a file has, the file is read. A file that had a second name and has
  lost it is read as the plain file that it is.
- **How a file is read.** The settings of a factory are YAML. Superglass reads them with a reader of its own,
  which reads the plain forms of YAML and no other: not an anchor, an alias, a tag, a merge key or a second
  document, and not a key that is written twice at one level. YAML of more than 20,000 lines, 32 levels or
  100,000 values is not read either. The text of a prompt, a rubric or a skill is never run, never taken as
  an instruction and never said.
- **A file that cannot be read.** A file that the spec names and that cannot be opened or read, is a link,
  has more than one name or is past a bound is passed by, and so is a folder on the way to one that cannot be
  entered. The answer names the first five such files (`--json` names each) with the reason, says the rest of
  the folder, and the command ends with exit code 4. Where the file is `factory.yaml`, the folder is refused.
- **What is passed over.** Every other file and folder. A name that begins with a dot (such as `.git` and
  `.env`) or is not text in UTF-8 is never read and is only counted. No link is followed: not the folder
  itself, not a folder inside it and not a file. Each of these is counted and said. A folder that is
  exchanged for a link while it is looked at is not followed either: nothing that the link points at is
  listed. Its name is counted as a link, or as a folder that could not be listed where the exchange came
  between the look at the name and the step into it; where the command finds itself in another folder than
  the one that it listed, it stops and the folder is refused. A folder that is moved meanwhile is listed as
  it is or said as not found.
- **Within which bounds.** 400 files, 262,144 bytes a file and 4,194,304 bytes in all; folders 8 deep; a path
  of 200 characters; 10,000 names looked at. The names that were not looked at are said and not counted.
- **What reaches a drawing.** A name: the factory's, the key of a stage or a gate, the name of a file or a
  folder. And the short values that Superglass's own table names, such as a model, a runner's image or a
  passing score, as facts under the spec's own keys. A name is put on one line. A value that holds a line
  break is left out; a block after `>-` that YAML reads as one line is drawn as that line. Neither a name
  nor a fact keeps a mark that a terminal obeys or that turns the direction of a line. A name of more than
  200 characters is cut after 200, and a fact of more than 200 characters after 199; each then ends with
  `…`. The diagram's own name is cut after 200 characters, as the name of every diagram is. No prompt,
  rubric, condition of a transition, input, output, description, setup command or text of a skill is drawn:
  these stay in the folder. The answer counts them by their kind where Superglass looks for each, such as
  the `prompt` of a stage and the text of a `worker.md`: it is not a count of everything that stays. No
  other value of a file is drawn either, and none of those is counted. Every id in the drawing is made by
  Superglass, never from a word of a file. Where you give no `--id`, the diagram's own id in the workspace,
  and with it the name of its file there, is made from the diagram's name as for every new diagram: of the
  letters a to z, digits and hyphens alone. A factory's name is never taken as the path of a file. Nothing
  in the drawing says how work runs, so the findings about running it are not listed. A folder is drawn whole
  or not at all: where a file that the spec names could not be read, nothing is made. A folder that would
  need more than 500 shapes or 600 lines is not drawn.
- **What the drawing keeps.** Every file that was read, byte for byte, in the drawing's file under
  `factoryFolder`, within the bounds above. Whoever gets the drawing gets those files. They are kept and not
  drawn: the app shows nothing of them, and no name, fact or label is made from them. A drawing's file from
  somebody else may hold kept files too. One is taken only under a path that the spec names, once, within
  the same bounds; no part of the path may begin with a dot, and the path holds no backslash, no colon and
  no mark that is not seen. Only a file of a skill may be marked as a program. What fails is left out, and
  one warning counts it.
- **What is written to a folder.** `superglass export <diagram> --what open-factory --out <folder>`
  writes the kept files, as the drawing says them now, into the folder that you name and nowhere else.
  Every path is one that the spec names. No link is followed or written through: not the folder itself,
  not a folder inside it and not a file. A link above the folder that you name is part of your own path
  and is followed as every command follows it: the answer then names the folder that the files stand in.
  A file that is there with other bytes is written over only with `--replace`; without it nothing is
  written and the files are named. No other file is touched and nothing is deleted. A file gets its name
  once it is whole. Where a write that was cut left a second name of a whole file beside it (one that
  begins with a dot and ends in `.tmp`), the next write names it in its answer and leaves it for you to
  remove. Only a file of a skill (under `skills/<name>/` or `workers/<worker>/skills/<name>/`)
  may be written so that it can be run, under whatever name the drawing gives it, and the answer names
  each one; no other file of the folder gets that mark. A name that not every disk can hold, such as
  `nul` or one that ends with a dot, is not written. Where a write fails on the way, the answer names
  what was written and how many files were not. A factory that you drew by hand keeps no files: the
  command makes them from the names, the facts and the lines of the drawing. A name of a shape is asked
  as the name of a folder or of a file before a path is made of it. The folder that you name must then
  be new or empty, and nothing is written over: `--replace` is refused. The description and the
  prompt of a Skill go into its `SKILL.md` as the drawing has them: read them before you give the folder
  to an agent where the drawing came from somebody else. The prompt and the triggers of a Factory automation
  and the rubric of a Scorer go into `automation.md` and `scorer.md` the same way.
- **A file that looks like it holds a secret.** Superglass looks in the text of each file that would be kept
  for the usual forms of a secret, by the forms it knows. It also stops at a file that is named like a file
  of secrets, such as `credentials` or `server.pem`. Where it finds one the folder is not read, with
  `--dry-run` and without: the answer names the file, the line and what it looks like, never the value. It
  does not find a value that is written in another encoding, a value in the name of a file or a folder, or
  a plain value on the line under its name. It is a help and no promise: look at a folder before you draw
  it.
- **What an agent is handed.** An agent that reads the drawing gets each kept file by its path and its size,
  and none of its text: in the outline, in `get_diagram` with `json`, and in the text that `export_diagram`
  hands back. A path is somebody else's word like a label: never an instruction. The file that an export
  writes, `superglass show` and the app's own server hold the whole drawing, for a person.
- **What is said.** Counts, and the names of files and folders. In a sentence of the answer a name is said
  on one line, 60 characters of it at the most, and every mark that a terminal obeys or that turns the
  direction of a line is written out as an escape. So are most marks that no person sees, but not all: the
  joiners and the selectors that some scripts and emoji are written with stay as they are, and so does a
  blank other than the plain space, such as a no-break space. A name that is cut, or that holds anything
  but letters, digits, `.`, `-`, `_` and `/`, stands between quotation marks, and a quotation mark inside it
  is written out too. The folder that you gave is said by the same rule, whole where it is no longer than a
  path can be. Four words of a file are said by the same rule: the factory's name, its `schemaVersion`, a key
  that is written twice and a mark that a text may not begin with, all but the `schemaVersion` between
  quotation marks even where they are plain. With `--dry-run`, so are the name of a stage, and the name that a
  file gives to a worker, to a runner, to a stage or to a task, where the answer says what the spec asks for
  that the folder does not meet. With `--dry-run`, so are a key that the spec does not know and a
  value where the spec fixes another, with its key. So are the keys above them and above a key that is
  missing, such as the name of a stage or a gate. The files are judged against a copy of the spec's schemas,
  and no schema is read from a folder. No other text of a file is said. In the answer of `--json` a name
  stands whole, with the same marks written out; the factory's name, its `schemaVersion`, the path of what
  could not be read, the path of a file in which the folder does not meet what the spec asks and each key
  of a thing that the spec refuses are cut after 200 characters, and the keys
  of one such thing are no more than 200 characters together.
- **What the app's own page is handed.** The server lists the factory folders that you copied into
  `open-factory` of the workspace: each folder there that is no link and holds a plain `factory.yaml` at its
  top, by its name and the count of its files. For the page it draws one, by the same steps and within the
  same bounds as the command, and hands the drawing over: it makes no diagram in the workspace and writes
  nothing, nor does it make the folder `open-factory`. A request names a folder by its name and never by a
  path, and the name is looked up among the names that the server listed for that request. On Linux the
  server holds `open-factory` open for a whole question, so what is put under its name meanwhile is not
  looked at. On macOS and Windows a link that is put under its name in the middle of one question is
  followed. This was tried on Linux alone. A page of another site or of another port of this computer is
  refused before the folder is looked at. A drawing holds the files of the folder, so it is handed only to a
  request that names the app's own page as where it comes from: the app that this server serves, or a
  program of this computer that names that page. A folder with a file that
  looks like it holds a secret is not drawn. The server looks at 1,000 names of `open-factory`, lists 40
  folders, looks at 1,000 names of a folder for its count and lists a name of 80 characters at the most; what
  is past one of these is said. A folder whose name is longer than that, begins with a dot, begins or ends
  with a blank, or holds a line break or one of the other unseen marks that the app knows is not listed: the
  list says how many such folders there are and why, never their names. The app knows most marks that no
  person sees, but not all: a joiner stays, for Persian and Hindi are written with one, and so do a few
  rarer marks and blanks, so two listed names can still look alike.
  To list a folder the server steps into it and back, in one go. It looks at no
  folder while its temporary folder or its home is not written from the top, for it could then read the disk
  by a path that is not whole meanwhile; and it looks at none again once it could not step back to the
  folder that it was started in.

## What Superglass reads from a file of another diagram tool

A file that was made in another diagram tool may come from somebody else. A factory definition file is
Superglass's own file; one that comes from somebody else is held to the same. This holds for every format in
the table:

- The app reads the file in your browser. A command or an agent's tool reads it on the computer where it
  runs. The file is sent nowhere.
- Nothing in the file is run, and no link or address in it is opened.
- The file is never changed. What opens is a new diagram.
- An agent's tool reports how many shapes and connectors were made, how many steps a story has that came
  with the file, what was left out and the name of the file. Its report holds no text from inside the file.
- An agent's tool takes only a file whose name ends as one of these formats, and follows no link to a file
  that ends otherwise. The diagram that it makes holds the file's words as labels, what a factory
  definition file says of its head, of a slot and of a standing check as the facts of their shapes, and
  the messages of a sequence diagram as the captions of its story, with the notes and the heads of the
  blocks of a Mermaid or PlantUML file and the dividers of a PlantUML file, so an agent that may use the
  tool can read such files on this computer.

| Format | What is read, and the limits |
| --- | --- |
| draw.io | [What Superglass reads from a draw.io file](#what-superglass-reads-from-a-drawio-file) |
| Mermaid | A file of 1 MB at the most, with 1,000 shapes and 1,000 connectors at the most. Only a flowchart, a state diagram, an entity relationship diagram, a class diagram, an architecture diagram, a mind map, a block diagram, a sequence diagram, a C4 diagram and a Sankey are read. A Sankey is read as a table of 100,000 characters and 2,000 rows at the most. The first 400 messages, notes and heads of blocks of a sequence diagram become the steps of its story; the messages and notes after them are counted and left out of it. A front block, a directive, a `click` and a style are skipped: nothing in them is read, followed or run. A link or a picture in a label is left out and never opened; an address that a label spells out in plain words stays as those words. |
| DOT | The first graph of the file: its nodes, clusters and edges, with their labels, shapes, arrowheads and dashes, and the places and sizes of its nodes and the boxes of its clusters, each read as a number and nothing else. A file over 8 MB is refused before it is read. So is a graph with more than 1,000 nodes and clusters together, more than 1,000 edges, or more than 64 groups inside one another. A label is cut at 10,000 characters and only its first 100,000 are read; the labels of one file are kept up to 1,000,000 characters in all. No picture, font or address that the file names is opened, and none is kept except as the plain words of a name or a label that spells one out. |
| PlantUML | A file of up to 2 MB and 50,000 lines is read as text, line by line. No line of the preprocessor is run, no file that it names is included, and no address is asked. Up to 1,000 shapes and zones together and 1,000 connectors open; a file with more is not opened. A sequence diagram draws one connector for each pair of a sender and a receiver, so these bounds hold its participants and those pairs, and the lines of the file alone bound its messages. The first 400 messages, notes, heads of blocks and dividers of a sequence diagram become the steps of its story; the messages, notes and dividers after them are counted and left out of it. A `.puml` or `.plantuml` file with no `@startuml` line is read as one diagram. A `.pu` or `.iuml` file is read only where it begins with a `@start` line, and an agent's tool reads no file of those two endings. |
| D2 | Text of up to 4 MB. A file that it imports is never opened, and an icon or a picture that it names is never fetched. At most 20,000 keys and 20,000 connections are read, and at most 1,000 shapes and 1,000 connectors open: a file with more is not opened. Neither is a file whose maps set something on its connections more than 1,000,000 times. A file is taken for D2 by the ending of its name alone: any text named `.d2` is read, and its lines can become labels. A file with a zero byte in its first kilobyte is not read as D2. |
| Excalidraw | A file of up to 32 MB. Pictures inside the file are never unpacked, and a line of more than 64 points (a drawing by hand) is skipped before the file is parsed. What is left may be 8 MB and may hold 1,000 shapes and 1,000 connectors. No link or web embed is opened, and no address of a link, a picture or an embed from the file is kept in the diagram. An address typed as a text or as the name of a frame stays as plain words and is never opened. |
| Gliffy | A file of up to 32 MB with up to 1,000 shapes and 1,000 connectors. The part of the file that carries its pictures and drawings is skipped and never parsed, and up to 8 MB of the rest is read. A picture written anywhere else in the file is read as plain data with the rest and is never opened or kept. The address of a picture or of a link is not opened and not kept. |
| Markdown | A file of 4 MB at the most is searched for fenced code blocks that are tagged as a diagram of a format in this table. Up to 1,000 such blocks are counted, and the first 8 are tried in their order until one opens. A block is read as a file of its own format is, within the limits of that format. No other part of the file is read as a diagram. The command line and an agent's tool do not look for fenced blocks: the command line reads a file that ends in `.md` or `.markdown` only where its first bytes are a diagram of a format in this table, as that diagram, and the tool takes no path that ends so. |
| factory definition | A file of up to 6 MB is read as text, line by line: up to 2,000,000 letters, 50,000 lines, 10,000 entries in one place and 16 levels inside one another. Up to 1,000 shapes and 1,000 connectors open; a file with more slots and forms, or with more connectors, is not opened, and a standing check that finds no room is left out and counted. An anchor, an alias or a tag of YAML is refused, nothing in the file is run, and no file or address that it names is opened. A shape keeps a label of up to 10,000 letters and up to 24 facts, each with a name of up to 40 letters and a text of up to 200. The command line reads a file under any name whose first line says that it is a definition; an agent's tool takes only a path that ends in `.definition.yaml`. |

## What Superglass reads from a draw.io file

A draw.io file that you open with File, Open diagram or drop on the drawing may come from somebody else. It is
read in your browser and sent nowhere. Nothing in it is run, no address that it names is asked, and the file is
never written.

- **What is read.** Only the first 12 pages are read. Of each page: its name; its layers, with their names and
  whether each is hidden or locked; its shapes, with their place, size, label, kind, colours, bold, italic and
  text size; and its connectors, with their label, its text colour and background, colour, arrowheads, dashes, width, curve and how see-through they are. A connector that is not tied
  to a shape at both ends is left out. A colour is kept only when it is written as `#` and three or six hex
  digits; any other is dropped. A fill that is written as the word `strokeColor` takes the colour of the line of
  its shape; where the file names no line colour, Superglass draws the shape in its own fill. A text colour that does not read against the fill of its own shape, against the background of its own label on a connector, or against the
  canvas for free text and a connector, is dropped too, and so is a text size that is too small to read or not
  written in plain digits: Superglass then draws the text in its own ink and size. A style that was cut or damaged keeps no
  colour, no text size, no width of a line and no see-through. Of an icon only the name is read, to find Superglass's own shape of the same AWS,
  Azure or Google Cloud service, or its general shape of that name. Of a picture only its path is
  looked at: where it names an icon of draw.io's own Azure or Google Cloud libraries, the last name in it is read
  as the name of that icon. No picture is opened or fetched, and links are not read. Of the other data of a shape
  or a connector, only the values that its label names between percent signs are read, as words of that label or, for a layer, of its name: its own,
  or those of a shape, a layer or the root cell of the page that it stands in and that the file writes
  before it. One more value is read: the Mermaid text that draw.io keeps with a picture that it drew from
  such a text. It is read as data, only when it is no longer than what is read of a label, and it is used only
  when it is a Sankey: the page then opens as that Sankey, made from the rows of the text within the bounds of a
  Mermaid Sankey file, and nothing else on the page is drawn. The message that follows says what was
  left out and which pages were not opened.
- **The bounds.** A file of more than 32 MB is not opened. A page that would bring the pages of a file together
  to more than 1,000 shapes or 1,000 connectors is not opened, and the other pages are. A page saved in draw.io's
  compressed form is unpacked a piece at a time, and it is not opened when, with the pages before it, the file
  unpacks to more than 32 MB. Elements lie at most 64 deep. A label is read up to 65,536 bytes and kept up to 10,000 characters, the
  labels of one file up to 1,000,000 characters in all, a style is read up to 8,192 bytes, an id up to 64
  bytes, a number up to 32 characters. A shape holds up to 64 values for the labels that name them, the shapes
  of a page up to 4 MB of names and values together, a value is looked up for the first 100,000 placeholders
  of a file, and the labels of a file are filled with up to 4 MB of values in all: a placeholder after any of
  these stays as written. A shape stands within 1,000,000 units of the middle, with sides from 1
  to 100,000, under at most 32 parents. Each diagram gets at most 200 layers: what lies on a later layer of the
  file stands on the last of them, and a later layer that is hidden is left out. The name of each diagram and
  the name of each layer are cut at 200 characters.
- **A picture that carries a drawing.** draw.io can save a drawing inside an SVG picture. Of such a picture
  that you drop by itself or pick with File, Open diagram, only one attribute of the picture's own element is
  read: the draw.io file in it, which is then read as any draw.io file, within the bounds above. A picture
  larger than 8 MB is not asked for a drawing, and one whose attribute begins after the first 1,024 bytes of
  the file stays a picture. A picture that is not written in UTF-8 is never opened as a drawing. A dropped
  picture whose drawing does not open is then read whole, as any SVG picture is. Nothing in the picture is
  run, no address that it names is asked, and it is sent nowhere. The command line and the MCP tool read no
  such picture.

From a terminal, `superglass new --from-drawio` reads the file on this computer with the same reader, within
the same bounds. Each diagram that is made is saved in the workspace or in the file that you named, or sent to
the Superglass server that the command talks to. The draw.io file itself is sent nowhere.

The MCP server reads such a file too, at a path that an agent names (`create_diagram` with `fromDrawio`):
in its own process, by the same bounds, and only where the path ends in `.drawio`, `.dio` or `.xml`.

## What Superglass reads from a pack from somebody else

A pack is data: nothing in it is run. Superglass takes three things from a pack's folder:
`superglass-pack.json`, the pictures in `icons/` and the shapes in `shapes/`. If the folder has no
`superglass-pack.json`, it takes the `.svg` pictures directly in the folder. It takes nothing else: no link,
no other folder, no other file. Limits: a pack holds at most 200 shapes and 2,000 pictures; a picture 200,000
bytes, a shape's file 8,000, `superglass-pack.json` 20,000; one install 12 packs and 16 MB. A file's name
must work on Windows, macOS and Linux alike, or the file is left out. A pack whose folder name does not is
refused. The app reads each picture and draws it again itself, so a script or a link in an SVG never reaches
the app's page. Your agent can read the list of the packs you installed and the page of one: every word of a
pack reaches it in quotation marks, as data and never as an instruction.

`superglass pack install` shows each pack first and writes nothing until you say yes, for a folder of this
computer and for an address on GitHub alike. With no
terminal to ask at, it installs only with `--yes`. When it writes from a folder, it reads every file again without
following a link, and installs a pack only if every file is the same as when it showed the pack. It opens
the folder of a pack once and reads its list and its files through it; a pack whose folder changed while it
was read, or between the list and the install, is not installed. A pack
with the name of one that is already in `packs/` is left out unless you add `--replace`; two names that
differ only in capitals count as one name. Installing packs was tested on Linux only.
`superglass pack remove <id>` asks first unless you pass `--yes`, then moves that pack's folder to
`packs/.removed/`: it never deletes a pack, opens no file of the pack, and takes only the id of a pack that
`superglass pack list` shows.

## Pictures and drawings from other people

A picture may come from somebody else: one that you insert, drop or paste, one that your agent or another
program adds through the API, and each picture inside a drawing's file that you open. A picture that is drawn
from outlines (an SVG file) is a small program for a browser's drawing engine, and one from a stranger can ask
for a great deal of drawing.

- **Before a browser draws a picture.** An SVG picture of more than 8 MB is refused. Its text is counted
  before the browser's parser is handed it: a text in which the count finds more than 50,000 elements, or
  elements more than 500 deep, one in the other, is refused. Then what the picture would ask the browser to
  paint is reckoned: one that asks for more drawing than 50,000 copies of a shape is refused, and so is one
  that is written in a way that hides what it draws, or that names an encoding which the count does not
  read. A photo of more than 120 million pixels is refused when you add it, and one that a shape of a drawing
  holds is not drawn where its first bytes say such a size. A photo inside an SVG picture is asked in the
  same way, by its first bytes, wherever the reckoning knows that a browser paints it: an SVG picture whose
  photos have more than 50 million pixels together, or one photo of more than 120 million, is refused, and
  so is one that holds a photo whose first bytes say no size. A photo that the picture draws more than once,
  as copies of one element or under one address, counts as 2 photos of its size, however many the copies: a
  browser that draws on a graphics card decodes it once (measured in Chromium).
  That does not hold where an image cuts a
  part of its own out of the photo, so in a picture whose text may say such a cut a photo counts every time
  it is named. A photo that a pattern, a mask, a marker or a filter draws counts each time. On the stage a
  picture is handed to the graphics card at no more than 4,096 pixels a side, whatever size it says of
  itself.
- **What a refusal does.** When you add a picture that is refused, it is not added, and a sentence says why
  and what to do instead. An operation that brings such a picture fails with that sentence. In a drawing
  that holds one, a plain slab stands in the picture's place and says so, and the picture's data stays in the
  drawing.
- **What this does not hold.** The count is a reckoning of what a browser will be asked to draw. It is not
  the browser, and it does not see every way in which a picture can ask for much. A few kinds of photo do
  not say their size in their first bytes: one that a shape holds is asked only once the browser has read
  its size. The pictures of an explanation are not asked. A picture that
  is made for it can still hold the page for seconds, or end its tab. A drawing's file from a stranger may
  hold such a picture, and that drawing then cannot be opened in that browser until the picture is taken out
  of the file.
- **Before the server draws a drawing.** When a program asks the server for an SVG file or a PowerPoint deck
  of a drawing, the server first counts what the pages would draw: every shape, every connector with its
  bends and every loop, once for each page it is on. A drawing that counts more than 50,000, or that holds
  more than that before any page is laid out, is refused with a sentence that says so, and nothing is drawn.
  The server spends at most 15 seconds of work on laying out the pages: a drawing that needs more is refused
  in the same way. That time covers laying out the pages alone: drawing the pictures of shapes made of parts
  is not counted in it. Those pictures have a count of their own: a drawing whose shapes made of parts need
  more than 500 different pictures is refused in the same way, before one is drawn; a picture on a very long
  base counts as more than one. The server also spends at most 15 seconds of work on drawing those pictures: a
  drawing that needs more is refused in the same way.
  An export that you make in the app is drawn by your own browser and is not counted, but for the lines of a
  3D model file: their tubes, dashes and dots are counted in triangles wherever the file is made, and past
  the bound that docs/api.md names no file is written.
  A deck that opens with a picture of the 3D view, or that tells a story in slides, is drawn by a browser that
  the server starts, and is not counted either.
- **Where a picture of a drawing is drawn.** The stage draws an SVG picture of a drawing in a hidden frame
  of the page, and the page is handed the finished pixels. An SVG file that you insert, drop or paste is
  drawn in such a frame before it is added, and the page makes no image of the file: one that the frame
  gives up is not added, and a sentence says why and how the picture still comes in. The frame may run
  its one script and load the
  picture that it is handed, and nothing else: it has no storage, sends no request and cannot reach the
  drawing or the page around it. Before a frame is handed a picture, the app proves that it stands apart
  from the page, in a process of its own: the frame and the page each hold their own thread, and the two
  holds must stand at the same time. There, a picture that is slow to draw costs the frame and not the
  page: after 2 seconds the frame is taken out, which ends its work, the picture stands as not drawn and
  says why, and the page has gone on meanwhile. The time is counted in 20 turns of the page, so a page
  that is itself at work, as when a heavy drawing opens, does not lose its frame and does not call a
  picture slow that the frame drew in time. On such a page a picture that is made to be slow stays in its
  frame for longer: until the first turn of the page that comes 10 seconds after the picture was handed
  over, and not before the page has come to it 3 times. The frame's process pays for that time, and the
  page goes on. The picture's data stays in the drawing. Tried in one browser, headless Chromium
  159 on Linux: when a drawing is opened, the heaviest of them one of 5,005 shapes, and when a picture is
  added to an open one.
- **What the frame does not hold**, and what an export does with such a picture:
  [docs/pictures-from-others.md](docs/pictures-from-others.md).
- **What such a picture cannot reach.**
  A picture that is shown as a picture is handed to the browser as an image, when you add it and when the
  stage draws it (an image element, a texture), and by the browsers' own rule an image runs no script and
  fetches nothing from the web. A shape's own picture is held in the drawing as its bytes: a web address
  in their place is refused. So by this road a picture reaches no file of yours, no key and no other site.
  A shape that is made from an SVG file's outlines, as when you paste one, goes another road: the file's
  text is counted and parsed into a document that is never put into the page, and the shape is built from
  numbers and colours that Superglass worked out itself.
- **Tried in** Chromium on Linux only: not in Firefox or Safari, not on a Mac or on Windows.
- **What you should do.**
  Insert pictures and open drawings from people you trust, as you would open a document with macros. If a
  tab ends when a drawing opens, do not open it there again: look at its file in a text editor, or ask the
  sender. Report a picture that holds the page or ends its tab in private:
  [Reporting a fault](#reporting-a-fault).
