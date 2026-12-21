// Start the Vite dev server when installed. Offline mode serves only web/dist.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { port: { type: 'string' }, host: { type: 'string' } } })
const port = Number(values.port ?? 5173)
let vite
try { vite = import.meta.resolve('vite') } catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
}
if (vite) {
  const server = await (await import(vite)).createServer({ server: { port, host: values.host } })
  await server.listen()
  server.printUrls()
} else {
  await import('./build.mjs')
  const dir = resolve('dist')
  const types = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml' }
  createServer(async (req, res) => {
    try {
      const route = new URL(req.url, 'http://localhost').pathname
      const file = resolve(dir, route === '/' ? 'index.html' : '.' + route)
      const type = types[extname(file)]
      if (!file.startsWith(dir + sep) || !type) throw new Error('Not found')
      const data = await readFile(file)
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control':'no-store' })
      res.end(data)
    } catch { res.writeHead(404); res.end() }
  }).listen(port, '127.0.0.1', () => console.log(`Static preview: http://127.0.0.1:${port}/ (restart to rebuild)`))
}
