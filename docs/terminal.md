# Terminal Plugin

Embeds a terminal emulator in an agent view using ghostty-web (Ghostty's terminal parser compiled to WASM). The PTY backend uses Python's `pty` module — no native addons required.

## Opening a terminal

```js
// Default shell
openTab({ viewName: 'plugin.terminal.terminal', title: 'Terminal' })

// Specific command
openTab({
  viewName: 'plugin.terminal.terminal',
  title: 'Claude Code',
  params: { command: 'claude' }
})

// With arguments and working directory
openTab({
  viewName: 'plugin.terminal.terminal',
  title: 'Dev Server',
  params: { command: 'npm', args: 'run,dev', cwd: '/path/to/project' }
})
```

## Registered functions

- `ptySpawn({ command?, args?, cwd?, cols?, rows? })` — Spawn a PTY process. Returns `{ id }`. Defaults to `$SHELL` if no command is given.
- `ptyRead({ id, timeoutMs? })` — Read buffered output. Returns `{ data, exited, exitCode }`. Long-polls up to `timeoutMs` (default 100ms) when no data is available.
- `ptyWrite({ id, data })` — Write to PTY stdin.
- `ptyResize({ id, cols, rows })` — Resize the PTY and send SIGWINCH to the child process.
- `ptyDestroy({ id })` — Kill process and clean up.

## Theme

The terminal automatically detects dark/light mode via `prefers-color-scheme` and applies matching ANSI color palettes.

## Requirements

- **python3** must be on PATH (preinstalled on macOS and most Linux distros)
- **macOS and Linux only** — uses `pty.openpty()` and `os.fork()`, which are Unix-only
- **ghostty-web from CDN** — the WASM bundle is loaded from esm.sh at runtime
