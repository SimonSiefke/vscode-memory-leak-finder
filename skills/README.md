# Skills

Skills for AI agents such as Claude Code and Codex. With the skill installed, a request like this is enough:

> Find and fix memory leaks in socketio/socket.io and axios/axios.

| Skill                                             | What it does                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [find-memory-leaks](./find-memory-leaks/SKILL.md) | Writes scenarios for a repository, measures them, fixes the leaks and proves the fixes with a new run. |

## Install

```sh
npx skills add SimonSiefke/vscode-memory-leak-finder
```

Or link a skill from a checkout, so that it stays up to date with `git pull`:

```sh
ln -s "$PWD/skills/find-memory-leaks" ~/.claude/skills/find-memory-leaks
```

The skill needs Git, Node.js 24 or newer and, for browser packages, Google Chrome.
