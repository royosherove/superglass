# Work and code

The work a software factory takes in and the code it changes: issues, tasks, pull requests, reviews, repos, artifacts.

**When to use it.** When you want to show the work itself and the code it changes: what comes in, what is changed and what ships. The event that starts a run is
in Triggers.

**How the shapes go together.** A customer need or a production issue becomes a task item on a task board. The change is a pull request to a repository: it
passes code review and waits in the merge queue. An artifact is what ships. Source control keeps the repositories.

- Pack `work-and-code`: 16 shapes, all in the category Work and code (`superglass catalogue --group "Work and code"`). `--group` lists a whole category, from
  every pack.
- In the simple UI: the button "Shape…", under Work and code.
- In the advanced UI: the Library, under Work and code.
- From a terminal: `superglass catalogue --pack work-and-code` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept production-issue`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"production-issue"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "work-and-code"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Production issue** (`production-issue`): Something broke in production and needs fixing.
  - Outline: rounded box. Starts work when a diagram runs. Also found by: bug incident outage alert.
- **Customer need** (`customer-need`): Something a customer asked for.
  - Outline: rounded box. Starts work when a diagram runs. Also found by: request feature ask.
- **Task item** (`task-item`): A ticket in Jira, Linear, GitHub Issues or similar.
  - Outline: rounded box. Label: Task. Also found by: story issue backlog.
- **Pull request** (`pull-request`): A proposed change waiting for review and checks.
  - Outline: rounded box. Also found by: pr merge mr.
- **Code review** (`code-review`): A person or an agent reads the change before it merges.
  - Outline: rounded box. Ends as approved or changed when a diagram runs. Also found by: approve.
- **Source control** (`source-control`): Where the code lives: GitHub, GitLab, Azure DevOps…
  - Outline: box. Also found by: git vcs scm.
- **GitHub** (`github`): Source control on GitHub.
  - Outline: box. Also found by: git.
- **GitLab** (`gitlab`): Source control on GitLab.
  - Outline: box. Also found by: git.
- **Azure DevOps** (`azure-devops`): Source control and boards on Azure DevOps.
  - Outline: box. Also found by: ado git.
- **Repository** (`repo`): One repository the factory works on.
  - Outline: box. Label: Repo. Also found by: git source.
- **Artifact** (`artifact`): What the factory ships: a build, a release or a report.
  - Outline: parallelogram. Also found by: deliverable output.
- **Task board** (`task-board`): The shared list of tasks that a team or a swarm claims from.
  - Outline: box. Also found by: kanban backlog.
- **GitHub Issues** (`github-issues`): Tasks and bugs tracked in GitHub Issues.
  - Outline: box.
- **Jira** (`jira`): Tickets a team keeps in Jira.
  - Outline: box.
- **Linear** (`linear`): Tickets a team keeps in Linear.
  - Outline: box.
- **Merge queue** (`merge-queue`): Finished changes waiting their turn to land, each tested on top of those ahead.
  - Outline: pipe. Ends as passed or failed when a diagram runs. Also found by: train.

Jira, Linear and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files;
the pictures of Jira and Linear recall the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a
logo that you have the right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
