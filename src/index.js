const PTY_HELPER = `
import pty, os, sys, select, struct, fcntl, termios, signal

master, slave = pty.openpty()

cols = int(os.environ.get('COLUMNS', '80'))
rows = int(os.environ.get('LINES', '24'))
fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))

pid = os.fork()
if pid == 0:
    os.close(master)
    try: os.close(3)
    except: pass
    os.setsid()
    fcntl.ioctl(slave, termios.TIOCSCTTY, 0)
    os.dup2(slave, 0)
    os.dup2(slave, 1)
    os.dup2(slave, 2)
    if slave > 2: os.close(slave)
    os.execvp(sys.argv[1], sys.argv[1:])
    os._exit(127)

os.close(slave)
stdin_open = True
ctrl_open = True

def has_fd(fd):
    try:
        os.fstat(fd)
        return True
    except: return False

ctrl_open = has_fd(3)

try:
    while True:
        watch = [master]
        if stdin_open: watch.append(0)
        if ctrl_open: watch.append(3)

        ready = select.select(watch, [], [], 0.05)[0]

        for fd in ready:
            try:
                data = os.read(fd, 16384)
                if not data:
                    if fd == master: raise OSError
                    if fd == 0: stdin_open = False
                    if fd == 3: ctrl_open = False
                    continue

                if fd == master:
                    sys.stdout.buffer.write(data)
                    sys.stdout.buffer.flush()
                elif fd == 0:
                    os.write(master, data)
                elif fd == 3:
                    for line in data.decode().strip().split('\\n'):
                        parts = line.split(' ')
                        if parts[0] == 'RESIZE' and len(parts) == 3:
                            c, r = int(parts[1]), int(parts[2])
                            fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', r, c, 0, 0))
                            os.kill(pid, signal.SIGWINCH)
            except OSError:
                if fd == master: raise
                if fd == 0: stdin_open = False
                if fd == 3: ctrl_open = False

        r = os.waitpid(pid, os.WNOHANG)
        if r[0]:
            while True:
                rl = select.select([master], [], [], 0.05)[0]
                if not rl: break
                try:
                    d = os.read(master, 16384)
                    if not d: break
                    sys.stdout.buffer.write(d)
                    sys.stdout.buffer.flush()
                except OSError: break
            sys.exit(os.WEXITSTATUS(r[1]) if os.WIFEXITED(r[1]) else 1)
except (OSError, KeyboardInterrupt): pass
finally:
    try: os.close(master)
    except: pass

try:
    _, st = os.waitpid(pid, 0)
    sys.exit(os.WEXITSTATUS(st) if os.WIFEXITED(st) else 1)
except: sys.exit(0)
`

module.exports = {
  activate(api) {
    const { spawn } = require('child_process')
    const ptys = new Map()
    let nextId = 1

    api.registerFunction('ptySpawn', async (params) => {
      const p = params || {}
      const command = p.command || process.env.SHELL || '/bin/bash'
      const args = p.args || []
      const cwd = p.cwd || api.agentRoot
      const cols = p.cols || 80
      const rows = p.rows || 24
      const id = String(nextId++)

      const proc = spawn('python3', ['-c', PTY_HELPER, command, ...args], {
        stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
        cwd,
        env: {
          ...process.env,
          TERM: 'xterm-256color',
          COLUMNS: String(cols),
          LINES: String(rows),
        },
      })

      const entry = { proc, buffer: '', exited: false, exitCode: null, waiter: null }

      const onData = (chunk) => {
        entry.buffer += chunk.toString()
        if (entry.waiter) { entry.waiter(); entry.waiter = null }
      }

      proc.stdout.on('data', onData)
      proc.stderr.on('data', onData)
      proc.on('close', (code) => {
        entry.exited = true
        entry.exitCode = code
        if (entry.waiter) { entry.waiter(); entry.waiter = null }
      })

      ptys.set(id, entry)
      return { id }
    })

    api.registerFunction('ptyRead', async (params) => {
      const { id, timeoutMs = 100 } = params || {}
      const entry = ptys.get(id)
      if (!entry) throw new Error('Unknown PTY: ' + id)

      if (!entry.buffer && !entry.exited) {
        await new Promise((resolve) => {
          entry.waiter = resolve
          setTimeout(resolve, timeoutMs)
        })
      }

      const data = entry.buffer
      entry.buffer = ''
      return { data, exited: entry.exited, exitCode: entry.exitCode }
    })

    api.registerFunction('ptyWrite', async (params) => {
      const { id, data } = params || {}
      const entry = ptys.get(id)
      if (!entry) throw new Error('Unknown PTY: ' + id)
      if (entry.exited) throw new Error('PTY exited')
      entry.proc.stdin.write(data)
      return {}
    })

    api.registerFunction('ptyResize', async (params) => {
      const { id, cols, rows } = params || {}
      const entry = ptys.get(id)
      if (!entry || entry.exited) return {}
      const ctrl = entry.proc.stdio[3]
      if (ctrl && ctrl.writable) {
        ctrl.write(`RESIZE ${cols} ${rows}\n`)
      }
      return {}
    })

    api.registerFunction('ptyDestroy', async (params) => {
      const { id } = params || {}
      const entry = ptys.get(id)
      if (!entry) return {}
      if (!entry.exited) {
        entry.proc.kill('SIGTERM')
        setTimeout(() => { if (!entry.exited) entry.proc.kill('SIGKILL') }, 2000)
      }
      ptys.delete(id)
      return {}
    })

    return {
      deactivate() {
        for (const [, entry] of ptys) {
          if (!entry.exited) entry.proc.kill('SIGTERM')
        }
        ptys.clear()
      },
    }
  },
}
