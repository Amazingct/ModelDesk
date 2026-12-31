# ModelDesk repository instructions

For installation, follow [agent_readme.md](agent_readme.md). Read that guide and the versioned [ModelDesk skill](skills/modeldesk/SKILL.md) before operating the app or changing the repository. Use the CLI and renderer feedback for routine control. Keep personal models, projects, print exports, runtime tokens, screenshots and packaged binaries out of Git. Do not start a physical print from a model import.

## Keep agent instructions and tools current

When changing commands, API behavior, renderer feedback, agent-visible UI, project storage, prerequisites or workflows, update `skills/modeldesk/SKILL.md` in the same change. Include commands, verification steps and limitations. Update `agent_readme.md`, `README.md` and relevant documentation as needed. Purely internal changes need no skill edits.

Run `npm run install:agent-tools` on the development Mac to synchronize the CLI and skills for Codex and Claude Code. The repository skill is the source of truth. Use `bash install.sh` to refresh a standalone app. Verify commands against the implementation and check live behavior with `modeldesk feedback`. Report any installation or verification that could not be completed.
