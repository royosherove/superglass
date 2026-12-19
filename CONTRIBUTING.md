# Contributing to Superglass

How a change comes in:

1. **Open an issue first.** Say what went wrong or what is missing, and how to see it. Issues are open to
   everyone.
2. **Run it from the sources**: `npm install`, then `npm run dev`. That shows the page with no API and no
   agent behind it. For those, run `npm run build:server` once, then `npx superglass serve` in a second
   terminal, in this repository's folder. After a change in `cli/`, `mcp/`, `server/` or `src/api/`, run
   `npm run build:server` again, and start the server and MCP server again: until then they run the old
   build. `docs/ARCHITECTURE.md` says how the code is laid out.
3. **Keep a change small and give it a test.** `npm run check` must pass: it runs the type check, the linter,
   the tests and the guard, which reads the tracked files for text that looks private. When `npm run guard`
   fails, it names each place and what to do. The unit tests need about fourteen minutes. In the
   output, `[THREE_CJS_DEPRECATED]`, `localStorage is not available` and the linter's warnings are no
   faults. While you work, `npm test -- src/<path>` runs the tests under one path, and `npm run guards`
   the tests that read the whole tree (20 seconds). The tests need a newer Node than the app:
   22.22.2 or newer of 22, 24.15 or newer of 24, or 26 and newer. They pass on Linux with Node 22.22, 24.22
   and 26. The server's tests may ask an agent program that is installed on your computer for its version
   (`claude --version` and the like, and `kiro-cli whoami`); they send no message to one.
4. **The browser tests** are not part of `npm run check`. Run `npm run e2e:install` once: it downloads
   Chromium for Playwright, and on Linux also installs system libraries and may ask for your password. Then
   `npm run e2e:smoke` runs the tests that walk every part of the app once, in about twelve minutes on a
   machine with no graphics card; a pull request runs them too. `npm run e2e` runs the whole suite, which
   takes hours there. `npm run test:mcp` is separate too, and needs `npm run build` first.
5. **Send a pull request.** It is read. A change that is taken lands through the same checks; a maintainer
   may bring it in as a commit of their own and close the request, without the Merge button.
6. **Never report a security fault in an issue or a pull request**: [SECURITY.md](SECURITY.md) says how.
7. Superglass is under the MIT licence ([LICENSE](LICENSE)). Send only work that you may give under it.

To change the product's name: [The product's name](docs/ARCHITECTURE.md#the-products-name).
To add your own shapes, icons, views or rules: [extend.md](skills/superglass/extend.md).

The main branch takes a commit only after its check is green: small commits from the maintainers' own work
and from pull requests that were taken.

Comments in the code name sections of design papers under `docs/design/`. Those are unpublished working
notes: `docs/ARCHITECTURE.md` says what each part does.
