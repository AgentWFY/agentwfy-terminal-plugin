# Terminal Plugin

Terminal emulator for AgentWFY. Uses [xterm.js](https://xtermjs.org/) for rendering and [@replit/ruspty](https://github.com/replit/ruspty) (Rust-based PTY via N-API) for native process management with full resize support.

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

Single `pty` function with an `action` parameter:

- `pty({ action: 'spawn', command?, args?, cwd?, cols?, rows? })` — Spawn a PTY process. Returns `{ id }`.
- `pty({ action: 'read', id, timeoutMs? })` — Read buffered output. Returns `{ data, exited, exitCode }`.
- `pty({ action: 'write', id, data })` — Write to PTY stdin.
- `pty({ action: 'resize', id, cols, rows })` — Resize the PTY natively.
- `pty({ action: 'destroy', id })` — Kill process and clean up.

## Platform support

Prebuilt native binaries are included for:

- macOS ARM64 (Apple Silicon)
- macOS x64 (Intel)
- Linux x64 (glibc)
