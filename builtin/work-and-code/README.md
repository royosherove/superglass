# Work and code

The work a software factory takes in and the code it changes: issues, tasks, pull requests, reviews, repos, artifacts.

**When to use it.** When you want to show the work itself and the code it changes: what comes in, what is changed and what ships. The event that starts a run is
in Triggers.

**How the shapes go together.** A customer need or a production issue becomes a task item on a task board. The change is a pull request to a repository: it
passes code review and waits in the merge queue. An artifact is what ships. Source control keeps the repositories.

- Pack `work-and-code`: 14 shapes, all in the category Work and code (`superglass catalogue --group "Work and code"`).
- In the app: the Library, under Work and code.
- From a terminal: `superglass catalogue --pack work-and-code` prints this page.
- By id: `superglass add-shape <diagram> --concept production-issue`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "production-issue" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Production issue** (`production-issue`): Something broke in production and needs fixing.
  - Outline: rounded box. Starts work when a diagram runs. Also found in the app by: bug incident outage alert.
- **Customer need** (`customer-need`): Something a customer asked for.
  - Outline: rounded box. Starts work when a diagram runs. Also found in the app by: request feature ask.
- **Task item** (`task-item`): A ticket in Jira, Linear, GitHub Issues or similar.
  - Outline: rounded box. Label: Task. Also found in the app by: story issue backlog.
- **Pull request** (`pull-request`): A proposed change waiting for review and checks.
  - Outline: rounded box. Also found in the app by: pr merge mr.
- **Code review** (`code-review`): A person or an agent reads the change before it merges.
  - Outline: rounded box. Ends as approved or changed when a diagram runs. Also found in the app by: approve.
- **Source control** (`source-control`): Where the code lives: GitHub, GitLab, Azure DevOps…
  - Outline: box. Also found in the app by: git vcs scm.
- **GitHub** (`github`): Source control on GitHub.
  - Outline: box. Also found in the app by: git.
- **GitLab** (`gitlab`): Source control on GitLab.
  - Outline: box. Also found in the app by: git.
- **Azure DevOps** (`azure-devops`): Source control and boards on Azure DevOps.
  - Outline: box. Also found in the app by: ado git.
- **Repository** (`repo`): One repository the factory works on.
  - Outline: box. Label: Repo. Also found in the app by: git source.
- **Artifact** (`artifact`): What the factory ships: a build, a release or a report.
  - Outline: parallelogram. Also found in the app by: deliverable output.
- **Task board** (`task-board`): The shared list of tasks that a team or a swarm claims from.
  - Outline: box. Also found in the app by: kanban backlog.
- **GitHub Issues** (`github-issues`): Tasks and bugs tracked in GitHub Issues.
  - Outline: box.
- **Merge queue** (`merge-queue`): Finished changes waiting their turn to land, each tested on top of those ahead.
  - Outline: pipe. Ends as passed or failed when a diagram runs. Also found in the app by: train.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
