# Atom build conventions

Applies to every session in this repo. Kept short on purpose: this file is always in context.

## Load the spec lazily — do not read the whole thing

The canonical spec is large (requirements.md ~217 KB, design.md ~90 KB). Reading either in full burns context and credits. Instead:

- See the module map with `python tools/atom.py spec list` (defined in `docs/spec/modules.json`).
- Load one area with `python tools/atom.py spec show <selector>`, where the selector is a module (`meetings`), a requirement (`R12`), a range (`R5-6`), or a fragment id (`security-architecture`). A module loads in 16-46 KB instead of 307 KB.
- Or open a single fragment under `docs/spec/requirements/` or `docs/spec/design/`.
- The monolith under `.kiro/specs/atom-assistant/` stays the source of truth. After editing it, run `python tools/atom.py spec split`; `python tools/atom.py spec check` must pass (it enforces byte-identical reassembly).

## Never let client data reach git

- Anything under a `.local/` directory (e.g. `.kiro/.local/Clients/`) is client-confidential. It must never be committed or pushed.
- `python tools/atom.py guard check` must pass. It is wired into the `pre-commit` and `pre-push` hooks. Do not bypass with `--no-verify` and do not change `core.hooksPath`.
- Create client folders only with `python tools/atom.py onboard` or `add-project`, never by hand.

## Track the work

- Backlog board: `docs/backlog/BACKLOG.md`. Stories: `docs/backlog/stories/`. Shipped changes: `CHANGELOG.md`.
- Lint the board and stories with `python tools/atom.py backlog check`.
