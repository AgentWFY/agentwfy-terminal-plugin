module.exports = {
  activate(api) {
    const path = require('path')
    const tty = require('tty')
    const { StringDecoder } = require('string_decoder')

    const bindings = {
      'darwin-arm64': 'ruspty.darwin-arm64.node',
      'darwin-x64': 'ruspty.darwin-x64.node',
      'linux-x64': 'ruspty.linux-x64-gnu.node',
    }
    const key = process.platform + '-' + process.arch
    const file = bindings[key]
    if (!file) throw new Error('Terminal plugin: unsupported platform ' + key)

    const native = require(path.join(api.assetsDir, file))
    const NativePty = native.Pty
    const nativeResize = native.ptyResize

    class Pty {
      #pty
      #fd
      #socket
      #closed = false
      #fdDropped = false
      read
      write

      constructor(options) {
        const realExit = options.onExit
        let exitResolve
        const exitPromise = new Promise(r => { exitResolve = r })

        this.#pty = new NativePty({
          ...options,
          onExit: (error, code) => {
            setTimeout(() => this.#dropFd(), 1000)
            exitResolve({ error, code })
          }
        })

        this.#fd = this.#pty.takeControllerFd()
        this.#socket = new tty.ReadStream(this.#fd)
        this.read = this.#socket
        this.write = this.#socket

        const handleError = (err) => {
          if (err.code === 'EINTR' || err.code === 'EAGAIN') return
          if (err.code && err.code.indexOf('EIO') !== -1) {
            this.#socket.off('error', handleError)
            this.#socket.emit('end')
            return
          }
        }

        this.#socket.on('error', handleError)
        this.#socket.once('close', async () => {
          const result = await exitPromise
          realExit(result.error, result.code)
        })
      }

      #dropFd() {
        if (this.#fdDropped) return
        this.#fdDropped = true
        try { this.#pty.dropUserFd() } catch (e) {}
      }

      resize(size) {
        if (this.#closed) return
        try { nativeResize(this.#fd, size) } catch (e) {}
      }

      get pid() { return this.#pty.pid }

      close() {
        this.#closed = true
        this.#socket.end()
        this.#dropFd()
      }
    }

    const ptys = new Map()
    let nextId = 1

    api.registerFunction('pty', async (params) => {
      const { action } = params

      if (action === 'spawn') {
        const command = params.command || process.env.SHELL || '/bin/bash'
        const args = params.args || []
        const cwd = params.cwd || api.agentRoot
        const cols = params.cols || 80
        const rows = params.rows || 24
        const id = String(nextId++)

        const entry = {
          pty: null,
          buffer: Buffer.alloc(0),
          decoder: new StringDecoder('utf8'),
          exited: false,
          exitCode: null,
          waiter: null,
        }

        const pty = new Pty({
          command,
          args,
          dir: cwd,
          envs: Object.assign({}, process.env, {
            TERM: 'xterm-256color',
            COLORTERM: 'truecolor',
          }),
          size: { rows, cols },
          onExit: (err, code) => {
            entry.exited = true
            entry.exitCode = err ? 1 : code
            if (entry.waiter) { entry.waiter(); entry.waiter = null }
          },
        })

        entry.pty = pty
        pty.read.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          entry.buffer = Buffer.concat([entry.buffer, buf])
          if (entry.waiter) { entry.waiter(); entry.waiter = null }
        })

        ptys.set(id, entry)
        return { id }
      }

      if (action === 'read') {
        const { id, timeoutMs = 100 } = params
        const entry = ptys.get(id)
        if (!entry) throw new Error('Unknown PTY: ' + id)

        if (entry.buffer.length === 0 && !entry.exited) {
          await new Promise((resolve) => {
            entry.waiter = resolve
            setTimeout(resolve, timeoutMs)
          })
        }

        const data = entry.decoder.write(entry.buffer)
        entry.buffer = Buffer.alloc(0)
        return { data, exited: entry.exited, exitCode: entry.exitCode }
      }

      if (action === 'write') {
        const { id, data } = params
        const entry = ptys.get(id)
        if (!entry) throw new Error('Unknown PTY: ' + id)
        if (entry.exited) throw new Error('PTY exited')
        entry.pty.write.write(data)
        return {}
      }

      if (action === 'resize') {
        const { id, cols, rows } = params
        const entry = ptys.get(id)
        if (!entry || entry.exited) return {}
        try { entry.pty.resize({ cols, rows }) } catch (e) {}
        return {}
      }

      if (action === 'destroy') {
        const { id } = params
        const entry = ptys.get(id)
        if (!entry) return {}
        ptys.delete(id)
        if (!entry.exited) {
          try { process.kill(entry.pty.pid, 'SIGTERM') } catch (e) {}
          setTimeout(() => {
            if (!entry.exited) {
              try { process.kill(entry.pty.pid, 'SIGKILL') } catch (e) {}
            }
            try { entry.pty.close() } catch (e) {}
          }, 2000)
        } else {
          try { entry.pty.close() } catch (e) {}
        }
        return {}
      }

      throw new Error('Unknown pty action: ' + action)
    })

    return {
      deactivate() {
        for (const [, entry] of ptys) {
          if (!entry.exited) {
            try { process.kill(entry.pty.pid, 'SIGTERM') } catch (e) {}
          }
          try { entry.pty.close() } catch (e) {}
        }
        ptys.clear()
      },
    }
  },
}
