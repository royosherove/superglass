# Running Superglass on your own computer

`npx superglass start`, typed in the repository's folder, runs Superglass on your own computer: the server in
the background, the app in your browser.

- [The road](#the-road)
- [A release: no install, no build](#a-release-no-install-no-build)
- [Does it work](#does-it-work)
- [Which command keeps diagrams where](#which-command-keeps-diagrams-where)
- [Stop it, start it again](#stop-it-start-it-again)
- [Update it, remove it](#update-it-remove-it)
- [What is kept where](#what-is-kept-where)
- [Move a workspace](#move-a-workspace)
- [A folder in git, or from somebody else](#a-folder-in-git-or-from-somebody-else)
- [The agent](#the-agent)
- [Pictures](#pictures)
- [Who can reach it](#who-can-reach-it)

---

## The road

You need [Node.js](https://nodejs.org) 22.12 or newer, and this repository: clone it as
[Quick start](../README.md#quick-start) says. In its folder:

```bash
npm install              # once: fetches what the app is built from
npm run build            # once, and after every update: builds the page and the server
npx superglass start     # every time you want the app
```

`start` runs the server in the background, opens the app in your browser and prints where everything is:

```text
Superglass is running at http://127.0.0.1:4317 in the background (process 41873)
  Workspace  /home/ada/superglass-diagrams (3 diagrams)
  Log        /tmp/superglass-serve-1795707146830.log
  Stop it with: npx superglass stop
Opening http://127.0.0.1:4317 in your browser. If no window comes, open that address yourself.
```

and under it one more line: who can reach the app. If something the app needs is missing or not known, or
pictures cannot be taken yet, lines that begin `no` or `?` say so above that line; [`doctor`](#does-it-work)
prints the whole report. The workspace is the folder your diagrams are kept in:
`superglass-diagrams` in your home, whichever folder you ran `start` from. With `--no-open` (or the variable
`SUPERGLASS_NO_BROWSER=1`) no browser is opened and `start` prints the address to open; on a computer with no
desktop no window comes, and that line says what to do.

Open the app in a browser tab: it cannot be shown inside another page, so an editor's preview pane that
frames it stays empty.

Typed a second time, `start` says `Superglass is already running at …`, names the same workspace, says how to
stop it and opens the page. It never starts a second, empty app; typed twice at once, one of the two starts
the app and the other says that it is already running.

**Where the command can be typed.** `npx superglass …` works in the repository's folder and in the folders
under it: that is where npx finds this app (but for a folder under it that holds a `package.json` of its
own: npx takes that for another project). In any other folder npx asks the npm registry for a package
named `superglass`, which is not this app: do not type it there. The release workflow
(`.github/workflows/release.yml`) publishes the app to npm under the name `@inceptionstack/superglass`. To have
the command in every folder, run `npm link` once in the repository's folder; from then on type `superglass start`,
`superglass doctor`, `superglass stop` wherever you are (without the link,
`node <the repository's folder>/cli/bin.js start` does the same). If you ran `npm link` before the name
changed, lay the link again: `npm uninstall -g` with the old command's name, then `npm link`. A release is
typed `./superglass` in its own folder and by its whole path from another. Every line to copy that a command
prints is written for the folder you typed the command in, and runs there as it stands (as
`Stop it with: npx superglass stop`, in the repository's folder; after `npm link`, in another folder,
the same line says `superglass stop`).

Tried on Linux with Node 26 only: not on a Mac, not on Windows. With Node 22.22 and 24.22 it builds and its
tests pass, but the app was not started there.

## A release: no install, no build

A release is ONE file, `superglass-<version>.tgz`, that holds the built app with everything it needs. A computer
that has Node 22.12 or newer and nothing else runs it: no `npm install`, no build, no network.

**It is published nowhere.** Whoever has the repository makes the file, and you copy it to the computer that
should run the app.

**To make it**, in the repository, after `npm run build`:

```bash
npm run release
```

It writes `release/superglass-<version>.tgz` and `release/superglass-<version>.tgz.sha256` (about 36 MB; 142 MB
unpacked) and says what the file holds. It never builds: it takes `dist/` and `dist-server/` as they are, or
the folders you name (`node scripts/pack-release.mjs --app <dist> --server <dist-server> --out <folder>`).
Before it writes the file it proves that the release stands alone: every import of its code resolves to a
file inside it, and every package those packages need is inside it. `node scripts/pack-release.mjs --check
<folder>` proves the same of a release you have unpacked.

**To run it**, on the other computer, in an empty folder that holds the file:

```bash
sha256sum -c superglass-0.1.0.tgz.sha256     # optional: the file is the one that was made (on a Mac: shasum -a 256 -c)
tar -xzf superglass-0.1.0.tgz
cd superglass-0.1.0
./superglass start
```

On Windows the last line is `.\superglass start` (it runs `superglass.cmd`). In a release `./superglass`
stands in the place of `npx superglass`, the line of the repository's folder: `./superglass doctor`,
`./superglass stop`. Type it in the
release's folder, by its whole path from anywhere, or through a link to it laid in a folder of your PATH
(`ln -s "$PWD/superglass" <that folder>/superglass`, typed in the release's folder). The command's own sentences
give the line as it works where you typed: `./superglass` in the release's folder, the launcher's whole path in
every other.

**What it holds**: the page, the server and the command line, the two launchers `superglass` and `superglass.cmd`,
the agent's skill, the pages of `docs/`, the licence, the third-party notices, and the four packages the
server loads (the MCP kit, zod, pptxgenjs, and playwright-core, which starts Chromium) with everything they
need. `RELEASE.json` in it says which version it is, when it was made and
which packages it carries: nothing of the computer that made it. It holds no library of the page's sources,
no source maps (unless it was made with `--maps`), and **no Chromium**, which draws the pictures: see
[Pictures](#pictures).
A release holds the README, but not four pages that the README links: `SECURITY.md`, `CONTRIBUTING.md`,
`docs/README.md` and the notice of the AWS icons. They are in the repository.

**To update**: unpack the new release beside the old one. In the new folder: `./superglass stop` (it stops the
app whichever release started it), then `./superglass start`. Your diagrams are in the workspace, not in the
release's folder.

Tried on Linux with Node 26 only: not on a Mac, not on Windows (`superglass.cmd` is not tried),
not with Node 22.

## Does it work

In the repository's folder:

```bash
npx superglass doctor
```

One line a thing. `ok`: it is there. `no`: it is missing, and where there is something to do the line ends
with it. `?`: it cannot be known from here.

```text
ok   Superglass 0.1.0 on Node 22.12.0
ok   The server answers at http://127.0.0.1:4317
ok   The page is built and served
ok   Workspace: /home/ada/superglass-diagrams (3 diagrams)
ok   The workspace can be written
ok   Open tabs: 2
ok   The agent's tools (the MCP server) are here
ok   Agent: Claude Code is installed, version 2.1.0. The chat starts with this one; one agent is enough.
no   Agent: Kiro CLI is not installed. Install Kiro CLI (kiro.dev), then run "kiro-cli login".
ok   Pictures (PNG, PDF, video): Chromium is here

Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.
```

The app is whole when the server, the page, the workspace and the agent's tools say `ok`. An agent that is
not installed, or pictures that cannot be made, do not stop you from drawing: one agent is enough, and you
can add either later. Before a server runs, `doctor` already says whether pictures can be made. It only looks:
it starts no agent, writes no file and changes no setting.

For a script: it exits with 0 when the app is whole, 5 when no server answers, 1 when a needed part is
missing. `npx superglass doctor --json` prints the same facts as JSON.

To see whether the agent really answers, ask for it:

```bash
npx superglass doctor --try-agent
```

This is the one time `doctor` does more than look. It asks the running server to start the agent that the
chat starts with, once, for one short question, and says so first:

```text
Asking Claude Code of the server at http://127.0.0.1:4317 one short question. This starts the agent whole for one word: it uses the subscription or the tokens of whoever runs that server, as one message of theirs would. Waiting up to 90 seconds.
```

The report then has one line more:

```text
ok   Claude Code answers
```

or why not, for example `no   Claude Code does not answer: nobody is signed in to it.` With the app whole it
exits with 0 when the agent answers and with 1 when it does not. Where the line ends with `It said:` and
words in quotation marks, those are the words of the agent program. They may name a folder of your computer:
read the line before you paste it elsewhere.

When no server answers, the second line says so and gives the line that starts the app:

```text
no   No server answers at http://127.0.0.1:4317. To start the app on this computer: npx superglass start
```

## Which command keeps diagrams where

| Command | Workspace | For |
| --- | --- | --- |
| `superglass start` | `--dir <folder>`, else the variable `SUPERGLASS_DIR`, else `superglass-diagrams` in your home: the same folder wherever you run it | using the app |
| `superglass serve` | `--dir <folder>`, else `SUPERGLASS_DIR`, else `./diagrams` of the folder you run it in | a project that keeps its diagrams beside its code, scripts, agents |

`serve` is for a project's own folder. There the command is typed `superglass …` after `npm link`, or
`node <the repository's folder>/cli/bin.js …` without the link; `npx superglass …` is for the repository's
folder alone ([The road](#the-road)).

Two things `start` does for a person who has used `serve`:

- **In a folder that has diagrams in `./diagrams`** it says so, and how to run the app on them:

  ```text
  This folder has 2 diagrams of its own in ./diagrams. To run the app on those: superglass stop, then superglass start --dir ./diagrams. Then a diagram is shown by: superglass open <diagram>
  ```

  It looks and counts. It never moves or copies a diagram. The line stops the app first because one is
  showing another folder whenever this is said (the one `start` has just started in your home, too).
  The app's page opens on what your browser last drew, whichever workspace it runs on. A browser that has
  never opened the app opens the diagram of the workspace that was changed last, or an empty diagram where
  the workspace has none. `superglass open <diagram>` shows any diagram of the workspace (`superglass list`
  names them), and so does the app's address with `?doc=<id>` after it.

- **Where an app already runs and shows another folder** (a `serve` you left running, say) it starts nothing.
  It says which folder that app shows, opens that app, and gives the line that runs this workspace in its place:

  ```text
  Superglass is already running at http://127.0.0.1:4317 with the diagrams of /home/ada/project/diagrams: that is the app that opens now.
  To run /home/ada/superglass-diagrams instead: superglass stop, then superglass start
  ```

To always use a folder of your own, set `SUPERGLASS_DIR` to it once (in your shell's profile); `start`, `serve`
and every other command then use that folder.

## Stop it, start it again

In the repository's folder:

```bash
npx superglass stop      # the diagrams stay, as files in the workspace
npx superglass start     # the same workspace again
npx superglass status    # is it running, where, on which folder
```

The app does not start by itself when the computer starts: type `npx superglass start` when you want it.

Another program on port 4317? `npx superglass start --port 5000` (or any free port; `--port 0` picks one), and
`start` prints the address, and the line that stops that app with its address in it
(`npx superglass stop --server http://127.0.0.1:5000`). At every start, `start` notes the address
in the workspace (the file `.superglass-started.json`), and every command that is given no address finds the app by
it when nothing answers on the usual port: `stop`, `doctor`, `status`, `open`, `list` and the rest, and a
second `start`. Which app a command means, in order: `--server`; `SUPERGLASS_SERVER`; the usual port (4317, or the
one `SUPERGLASS_PORT` names) when an app answers there; then the note in `./diagrams` of the folder you are in (or
in the folder `--dir` or `SUPERGLASS_DIR` names); then the note in the workspace `start` uses (`superglass-diagrams` in
your home). A note whose app no longer answers, or whose address is not one of this computer, is passed over, and
so is a note that is a link or larger than 4 kB. Set `SUPERGLASS_PORT` to make yours the port every command looks
at first. If the app of the same workspace is already
running, on the usual port or where an earlier `start` put it, `start --port 5000` starts nothing: it says
where that app is, opens it and exits with 4, because one folder is never given a second server.

Known:

- `start` sees the app on the usual port (4317, or the one `SUPERGLASS_PORT` names), on the port you name, and
  where an earlier `start` put the app of the same workspace. An app that `serve` started on a third port
  is not seen: do not start two on one folder that way.
- Ctrl+C while `start` is still starting can leave the app running with nothing said: the server is a
  process of its own by then. `npx superglass start` typed again says that it is running and how to stop it.
- A server started with `--host <an address other than 0.0.0.0>` does not answer on 127.0.0.1, and
  `stop` does not stop it: `npx superglass stop` and the stop line `start` printed both answer that it "is not a
  process this command can stop from here". End it with
  `kill <process>` (the number `start` printed; `taskkill /PID <process>` on Windows). `stop` stops only
  a server it can ask on this computer's own address, which is what keeps it from stopping a process
  that is not Superglass's. This is one more reason not to use `--host` (see [Who can reach it](#who-can-reach-it)).

## Update it, remove it

When a newer version is out, a card in the app says so. Where the app can install it, the card has the button **Update
and restart**: it installs that version, starts the app again at the same address and loads the page again. Your
drawings and chats are kept; a run that plays stops. The button is not there for an app that `superglass serve` or an agent started, that
others on your network can reach, or that runs as root, nor for a copy that the command below would not install: the card
then has the line to type.

A copy that npm installed also updates itself when you type:

```bash
superglass stop          # if the app runs
superglass update        # asks once, then installs the newest version
superglass start
```

(In a project where you ran `npm install @inceptionstack/superglass`, type `npx superglass update` in its folder.) The
new version is fetched into a folder in your home and tried there first, then npm installs it in the place of
your copy, and it is tried once more. At its end the command says one of three things: the new version is installed;
it failed and nothing was changed; or it failed and the copy may be broken, with the one line that repairs it. If
the computer loses its power while npm installs, that line is the one the command printed just before.

- In a project, `package.json` and the lock file change. npm also removes from `node_modules` every package that
  `package.json` does not ask for, such as one that you linked or copied there. If `package.json` names one exact
  version, it names the new one exactly.
- The command installs nothing, and says why, if git has changes to those two files that are not committed, or if the
  project uses yarn, pnpm or bun. It is the same for a member of a workspace: there it gives the line to type in the
  project, for the tool that keeps the workspace.
- Your own settings of npm, such as a proxy, are not used. Where only a proxy reaches the network, type the npm
  line that `superglass update --dry-run` shows.
- The skill of your agents is written again where it is the one that came with your version. A copy that differs is
  left, and so is one where you keep a file under a name that the new version brings. The command then says what to
  do.
- An agent session that was open keeps the old tools. In Claude Code, type `/mcp` and choose Reconnect. In other
  agents, start a new session.
- While an agent works, a file is written or a video is recorded, the button installs nothing and says why.
- If you stop the command or the app while npm installs, npm puts your copy back first. That can take a minute: let
  it finish. The last line of the command, or of the app's log, says how the copy stands, with the line that repairs
  it where it is needed.
- If the new version does not start after the button, the old one goes on. The card says so, with the line that goes
  back to the version you had. The command says that line at its end too.
- The command and the button were tried on Linux, and not yet on a Mac or on Windows.

To update a clone, in the repository's folder: `git pull`, then `npm install` and `npm run build` again,
then `npx superglass stop` and `npx superglass start`.

After `npm run build`, start the app and your agents' sessions again: a running server and a running MCP
server stay the old build.

A running server keeps the version it started as. When the files of the app are updated under it, its pages say so
once, and `superglass status` says both versions, until you stop it and start it again.

To remove Superglass, stop the app (`npx superglass stop`) and delete the repository's folder. What stays
behind, each yours to delete: the workspace with your diagrams, the chats, the history and the files; what
the app kept in your browser's storage; its logs in the system's temporary folder; the skill, if you
installed it; the link, if you ran `npm link`; Chromium, if you added it, which Playwright keeps in a folder
of its own; and your agent's own record of each chat. [SECURITY.md](../SECURITY.md) names each place under
"What it writes, and where".

## What is kept where

Everything of yours is in the workspace folder (`W` in the table). Back that folder up, and you have backed
up the app.

| Where | What |
| --- | --- |
| `W/<id>.superglass.json` | one diagram a file, with its scenarios and the runs you kept. This is your work. |
| `W/.history/` | the last 50 states of each diagram, for undo; a state that was too long to undo lies there as `too-long-to-undo-<number>.json.aside` (how to get it back: [api.md](api.md), "POST /api/diagrams/:id/undo") |
| `W/.copies.json` | which diagram holds a copy of which, by the names (ids) of the diagrams. By it the app says that a copy is behind its original, and `superglass apply --all` knows which copies to bring up to date. Safe to delete: both start again for a copy once it is brought up to date by itself. Delete one that came with somebody else's folder ([below](#a-folder-in-git-or-from-somebody-else)). |
| `W/.superglass-started.json` | 32 bytes: the address of the app `start` last started for this folder, by which the other commands find an app on another port. Written at every start, and again under the file's earlier name so that an older copy of the app finds it. `superglass stop` takes both away; one that is left behind when the app ends another way harms nothing. Safe to delete. |
| `W/extensions/` | views and icon sets you added (File, Extensions) |
| `W/packs/` | the packs you copy in or install, each a folder of its own ([api.md](api.md), "Packs"). The folder is made with the first pack: by you when you copy one in, by the install otherwise. Only `superglass pack install`, `superglass pack remove` and a request of the app's own page that installs packs from GitHub (`POST /api/pack-install`) write there. A pack that you replace or remove is moved to `W/packs/.removed/`, not deleted. |
| `W/open-factory/` | the factory folders (Open Factory Spec) that you copy in to open them in the app (File, Open a factory folder). You make the folder when you copy the first one in; Superglass writes nothing into it ([open-factory.md](open-factory.md)). |
| `W/.chats/` | what was said in each chat with the agent, as it was typed. Do not share this folder: a key pasted into a chat is in its file until the chat is deleted. |
| `W/.linked/` | the copies of the linked diagrams you downloaded, each under the SHA-256 of its address, with a small file that says its host, when it came, what it weighed, two SHA-256 hashes and what the host said of the file's version (its entity tag and its date of change), and nothing else of the address. After a check found a change: the changed file too (`<hash>.next.json`), and after an update the copy from before it (`<hash>.previous.json`). While a file here is written or moved it has a temporary name, `.<name>.<12 hex>.tmp`. If the app says that the files of a linked diagram could not be put back, or the server was stopped in the middle of an update, nothing was removed: the copy lies there whole as `<hash>.json`, as `<hash>.previous.json` or as `.<hash>.json.<12 hex>.tmp`. It is the file whose SHA-256 the small file `<hash>.meta.json` names in its first `written`; rename that file to `<hash>.json` and the diagram opens again. If another file lies at `<hash>.json` by then, it is the changed file or the earlier copy (the small file names their SHA-256 under `next` and `previous`): give it its own name first, `<hash>.next.json` or `<hash>.previous.json`. Where the copy itself lies at `<hash>.previous.json`, move the copy to a spare name before that, so that no rename writes over a file. The earlier copy may lie as `.<hash>.previous.json.<12 hex>.tmp`. Bring the copy back before you download the address anew: a new download is written over what lies at `<hash>.json`. At an update Superglass removes the file at `<hash>.previous.json` only where it is the copy that the small file names under `previous`; any other file there is moved to `.<hash>.previous.json.<12 hex>.tmp` and stays. 200 addresses and 500 MB at the most. Where Superglass made the folder it is your user's alone and out of git; one that came with the workspace is made so the first time a copy is kept in it, and what git already tracks of it stays tracked. Safe to delete, and “Forget the copy of the linked diagram” in the app removes the files of one address: a linked diagram is then asked for again. |
| `W/agent.json` | only if you write it: more agents for the chat ([agent.md](agent.md)). Never put a key in it. |
| the system's temporary folder | the log of `start` (`superglass-serve-<time>.log`: where the server answers and, for each linked diagram it downloaded or checked for changes, the host and what came of it; nothing of your diagrams), a new file at every start and your user's alone; each chat's working folder, removed when the server stops; the empty folder of a server that `superglass export` starts for one export (`superglass-render-…`), removed when the export ends; and the exports of an MCP server whose app runs on another computer (`superglass-exports-…`), which stay until you or the system remove them |
| your browser | how the window looks (theme, interface, recent diagrams) and drawings you have not saved to the workspace |
| your agent's own folder | its login and its own transcripts (Claude Code: under `.claude` in your home). Superglass does not read or write it. |

## Move a workspace

A workspace is a plain folder. Stop the app, move or copy the folder, and name the new place (the two
`npx superglass` lines are typed in the repository's folder):

```bash
npx superglass stop
mv ~/superglass-diagrams ~/factory-diagrams
npx superglass start --dir ~/factory-diagrams
```

To have the diagrams of an old `serve` folder in the one workspace of `start`, copy its diagram files
into `superglass-diagrams` in your home while the app is stopped, or simply run `superglass stop`, then
`superglass start --dir ./diagrams` in that folder.

One app works on a folder at a time: do not point two running apps at the same folder.

## A folder in git, or from somebody else

A workspace can be a folder in git, or one that you give to somebody. `.copies.json` goes with it unless you leave it
out, and it holds the names of your diagrams, also of some that are not in the folder any more. To leave it out of git,
with the chats, type this in the folder:

```bash
printf '%s\n' .copies.json .chats/ >> .gitignore
```

Delete the `.copies.json` that came with a folder of somebody else before you start the app on it: it says which
diagrams take changes from which, and that is yours to say.

## The agent

The Agent tab is a chat with a coding agent that draws in the diagram you have open. The agent is a program
of your own on this computer; Superglass starts it for you, as you, with your login. One is enough.

| Agent | Install it | Sign in |
| --- | --- | --- |
| Claude Code (the chat starts with it) | `npm install -g @anthropic-ai/claude-code` | run `claude` once |
| Kiro CLI | from [kiro.dev](https://kiro.dev) | `kiro-cli login` |
| Codex CLI | `npm install -g @openai/codex` | `codex login` |
| Gemini CLI | `npm install -g @google/gemini-cli` | run `gemini` once |

In the repository's folder, `npx superglass doctor` has one line for each: installed and which version, or the
line that installs it, or that nobody is signed in where the app can know it. Only Claude Code is tried with
whole conversations; [the other three](agent.md#harnesses) are not. [agent.md](agent.md) says what is sent to
the agent's provider with each message, and how to add an agent of your own.

**Where a key goes.** Most people need none: the agent's own login is enough. If you use a key instead, it
goes into the terminal that starts the app, and nowhere else:

```bash
npx superglass stop      # only if the app is running: a running app does not see a variable set after it started
export ANTHROPIC_API_KEY=<your key>
npx superglass start
```

Never into `agent.json`, never into a diagram, never into the chat's message box (what is typed there is
kept in `.chats`). `doctor` and `start` print no variable's value.

Every message to the agent uses your subscription or your tokens, exactly as if you had typed it into the
agent yourself. `doctor` never sends one unless you ask it to: `npx superglass doctor --try-agent` sends one
short question ([Does it work](#does-it-work)). In the app, **Try it** in Settings, under **Agent**,
**Connections**, asks the same one question.

Speech: the app's server passes what a person says to a Whisper server you run beside it; it starts none.
Set SUPERGLASS_HEAR_URL to its address: whisper.cpp's `whisper-server` (…/inference) or a server with OpenAI's
route (…/v1/audio/transcriptions, with SUPERGLASS_HEAR_MODEL for its model, as speaches takes). Unset, it is
http://127.0.0.1:8080/inference; a server started with `--host` on another address then hears nothing. A
large Whisper wants a graphics card (speaches' real-time needs CUDA).

Read aloud: a server started with SUPERGLASS_ELEVENLABS_API_KEY set to your own key for ElevenLabs can have a
line of text spoken by ElevenLabs ([api.md](api.md#speech)). The app asks for it only when you run “Have
ElevenLabs read the last answer” from the list of commands ([agent.md](agent.md)). Unset, nothing
is sent. SUPERGLASS_ELEVENLABS_URL names another server of ElevenLabs or a port of this computer
(http://127.0.0.1:<port>); unset, it is https://api.elevenlabs.io.
SUPERGLASS_CARTESIA_API_KEY set to your own key for Cartesia does the same with Cartesia; unset, nothing is
sent to it. SUPERGLASS_CARTESIA_URL names a port of this computer; unset, it is https://api.cartesia.ai.
A server with both keys lists both services, ElevenLabs first. Each service has its own command in the
app: “Have ElevenLabs read the last answer” and “Have Cartesia read the last answer”. A command whose
service has no key is greyed and names the variable to set.
[SECURITY.md](../SECURITY.md#what-it-calls-outside-your-computer) says what is sent and what each service keeps.

## Pictures

SVG, PowerPoint and JSON exports work as soon as the app runs. Pictures (PNG, PDF), videos and 3D models are
drawn by a browser without a window, Chromium. The package that starts it, `playwright-core`, comes with the
install; Chromium does not. `doctor` says what is missing and gives the line for your copy and for the folder
you are in, also before a server runs. In the folder where you installed Superglass, with npm or from source:

```bash
npx playwright-core install chromium
```

A server that runs need not be started again. Where the package is missing, for example because npm was told to
leave out optional packages, `doctor` says so and gives the line that adds it too, with its version: another
version asks for another Chromium.

**Several at once, by hand.** File, "Export as", "Several diagrams…" lists the diagrams of your workspace with a
tick each and makes one file: a web page with all of them live, a picture of each in a .zip, or one picture with all of
them. The page needs nothing of the above. The pictures are drawn by the server in that Chromium, so the window
says what is missing where it cannot draw.

(Not tried: Chromium was already there.)

**A release you unpacked** carries the package too. In the release's folder:

```bash
node node_modules/playwright-core/cli.js install chromium
```

A release that was made before the package came with it draws no pictures: `doctor` says so, and SVG, PowerPoint
and JSON exports work in it.

## Who can reach it

Only programs and pages of this computer. The server listens on `127.0.0.1`, and `doctor` ends with that fact
every time:

```text
Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.
```

Nothing asks who a person is. So whoever can run a program on this computer, as any user, can, through that
port:

- read, change and delete every diagram of the workspace, and every kept chat;
- start your agent on your login, with a message of their choosing, in a folder of their choosing among the
  ones the server allows, and read what it answers: that spends your subscription or tokens, and with Claude
  Code the agent can read the files of that folder ([agent.md](agent.md), "The folder the agent works in");
- start the browser that draws pictures, and fill the disk with diagrams;
- by writing the headers a browser sends, have the server download a diagram from any public `https`
  address, with no question, six times a minute and sixty an hour at the most
  ([SECURITY.md](../SECURITY.md), "Who can reach it").
- by writing the headers a browser sends, have the server download the zip file of any public repository
  on GitHub and say what installing a pack from it would do, one at a time, 6 times a minute and 60 an hour
  at the most, and then install packs from it into `W/packs/` ([SECURITY.md](../SECURITY.md), "Who can reach
  it").

That is right for a computer that is yours alone, and wrong for anything else. So:

- **Do not open the port to a network.** `--host 0.0.0.0` is not a way to share the app: from another
  computer the page loads and cannot save, and everyone on the network can do all of this with a program.
  A web page can then read too: a server started so answers under any name, so a page that points a name of
  its own at it lists and reads the kept chats and the pictures of their messages (it can start, change and
  delete nothing).
  `doctor` then no longer says "this computer only": its last line says that the server was started with
  `--host`, and gives the line that runs it for this computer alone.
- **To use it from another computer of yours**, bring the port to that computer and open
  `http://127.0.0.1:4317` there:

  ```bash
  ssh -L 4317:127.0.0.1:4317 <the computer that runs Superglass>
  ```

  `npx superglass doctor`, typed in the Superglass folder of that other computer where it has one, then reports the
  app at the far end: what that server says, and
  `?` for what only its own disk could tell.
- **To show it to a room**, share your screen.
