# AgentWFY Terminal Plugin

Terminal emulator plugin for [AgentWFY](https://github.com/AgentWFY). Uses [xterm.js](https://xtermjs.org/) for rendering and [@replit/ruspty](https://github.com/replit/ruspty) for native PTY management.

## Features

- **Native PTY** — Rust-based via `@replit/ruspty`, not a Python/script wrapper
- **Real resize** — `ioctl(TIOCSWINSZ)` + `SIGWINCH`, full-screen TUI apps work correctly
- **xterm.js** — Mature terminal emulator with scrollback, links, and selection
- **Adaptive theme** — Follows system light/dark mode
- **Safe UTF-8** — `StringDecoder` prevents garbled multi-byte characters at read boundaries
- **Clean lifecycle** — Proper fd cleanup on tab close and app exit

## Platforms

| Platform | Binary |
|---|---|
| macOS ARM64 (Apple Silicon) | `ruspty.darwin-arm64.node` |
| macOS x64 (Intel) | `ruspty.darwin-x64.node` |
| Linux x64 (glibc) | `ruspty.linux-x64-gnu.node` |

## Build

```bash
node build.mjs
```

Downloads prebuilt ruspty binaries (cached in `.binaries/`) and packages everything into `dist/terminal.plugins.awfy`.

## Install

Open AgentWFY → Command Palette → Install Plugin → select `dist/terminal.plugins.awfy`.

## Usage

Open a terminal from the command palette, or programmatically:

```js
openTab({ viewName: 'plugin.terminal.terminal', title: 'Terminal' })

// Run a specific command
openTab({
  viewName: 'plugin.terminal.terminal',
  params: { command: 'claude' }
})
```

## API

The plugin registers a single `pty` function:

```js
pty({ action: 'spawn', command?, args?, cwd?, cols?, rows? })  // → { id }
pty({ action: 'read', id, timeoutMs? })                        // → { data, exited, exitCode }
pty({ action: 'write', id, data })
pty({ action: 'resize', id, cols, rows })
pty({ action: 'destroy', id })
```

## License

MIT
