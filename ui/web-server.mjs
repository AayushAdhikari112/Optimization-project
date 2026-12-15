import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { exec, execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import utility from './utility-service.cjs'
import changes from './change/service.cjs'
import {randomBytes} from 'node:crypto'
const sessionKey=randomBytes(32).toString('hex')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 4317

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
}

function findOptTool() {
  const candidates = [
    path.resolve(__dirname, '..', 'build', 'opt_tool.exe'),
    path.join(__dirname, 'build', 'opt_tool.exe'),
    path.join(__dirname, 'release', 'OptiCore-win32-x64', 'resources', 'opt_tool.exe')
  ]
  return candidates.find(p => fs.existsSync(p)) || null
}

function runOptTool(args) {
  return new Promise(resolve => {
    const exe = findOptTool()
    if (!exe) return resolve({ error: 'Native memory service is not built.' })
    execFile(exe, args, { windowsHide: true, timeout: 15000 }, (err, stdout, stderr) => {
      if (err) return resolve({ error: stderr || err.message })
      try {
        resolve(JSON.parse(stdout))
      } catch {
        resolve({ output: stdout.trim() })
      }
    })
  })
}

// Injected Web Bridge for Electron IPC
const BRIDGE_SCRIPT = `
<script>
window.__IS_WEB_MODE__ = true;
window.ipcRenderer = {
  invoke: async (channel, ...args) => {
    try {
      const res = await fetch('/api/ipc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json','X-Opticore': '${sessionKey}' },
        body: JSON.stringify({ channel, args })
      });
      const value = await res.json();
      if (!res.ok) throw new Error(value.error);
      return value;
    } catch(e) {
      if (channel === 'utility'||channel === 'change') throw e;
      console.warn('[IPC Error]', channel, e);
      return null;
    }
  },
  on: (event, handler) => {},
  removeListener: (event, handler) => {}
};
window.require = function(mod) {
  if (mod === 'electron') {
    return {
      ipcRenderer: window.ipcRenderer,
      shell: { openExternal: (url) => window.open(url, '_blank') }
    };
  }
  if (mod === 'child_process') {
    return {
      exec: (_, cb) => cb?.(new Error('This operation requires the desktop app.'))
    };
  }
  return {};
};
</script>
`

async function request(channel, args) {
  const [arg, options] = args
  switch(channel) {
    case 'change':
      if(['apply','undo','flush'].includes(arg)) throw Error('Use the desktop app to confirm this operation.')
      return changes.dispatch(arg,options)
    case 'utility':
      if(!['plans','stats','processes','admin','health','storage','startup','startupSettings','winget','packages','recorder','capture','points'].includes(arg)) throw Error('Use the desktop app for system changes.')
      if(arg==='plans') return utility.dispatch('plans',{preview:true})
      return utility.dispatch(arg,options)
    case 'system:is-admin':
    case 'is-admin': return utility.dispatch('admin')
    case 'get-system-stats': return utility.dispatch('stats')
    case 'get-health-score': return utility.dispatch('health')
    case 'get-process-list': return utility.dispatch('processes')
    case 'get-startup-items': return utility.dispatch('startup')
    case 'catalog:get': return JSON.parse(fs.readFileSync(path.join(__dirname,'catalog/catalog.json'),'utf8'))
    case 'winget:detect': return {installed:true,version:await utility.dispatch('winget')}
    case 'memory-get-stats': return runOptTool(['--memory-stats'])
    case 'memory-clean': return {success:false,error:'Use the desktop app for a manual cleanup.'}
    case 'get-restore-history': return []
    default: throw Error('Unavailable in web mode.')
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const pathname = url.pathname
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(!['localhost:'+PORT,'127.0.0.1:'+PORT].includes(req.headers.host)) {
    res.writeHead(403); res.end();return
  }

  // Block cross-site requests: any website could otherwise POST to localhost
  if (req.method === 'POST' && pathname.startsWith('/api/')) {
    const allowed = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]
    const origin = req.headers.origin
    if (!origin || !allowed.includes(origin) || req.headers['x-opticore']!==sessionKey) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Forbidden origin' }))
      return
    }
  }

  if (req.method === 'POST') {
    res.setHeader('Content-Type','application/json')
    try {
      if(pathname !== '/api/ipc' || !req.headers['content-type']?.startsWith('application/json')) throw Error('Unsupported request.')
      let body=''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body+=chunk
        if(body.length>16384) throw Error('Request too large.')
      }
      const {channel,args=[]}=JSON.parse(body)
      res.end(JSON.stringify((await request(channel,args)) ?? null))
    } catch(e) {
      res.statusCode=400
      res.end(JSON.stringify({error:e.message}))
    }
    return
  }

  // Static files
  let safePath = pathname === '/' ? '/dashboard.html' : pathname
  if (safePath === '/dashboard') safePath = '/dashboard.html'
  if (safePath === '/login') safePath = '/index.html'

  const filePath = path.join(__dirname, safePath)
  if (!/^\/(?:dashboard\.html|index\.html|[\w-]+\.css|modules\/(?:css|html|js)\/[\w-]+\.(?:css|html|js)|catalog\/catalog\.json)$/.test(safePath) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('404 Not Found')
    return
  }

  const ext = path.extname(filePath).toLowerCase()
  const mimeType = MIME_TYPES[ext] || 'application/octet-stream'

  if (ext === '.html') {
    let content = fs.readFileSync(filePath, 'utf8')
    content = content.replace('<head>', `<head>${BRIDGE_SCRIPT}`)
    res.writeHead(200, { 'Content-Type': mimeType })
    res.end(content)
  } else {
    res.writeHead(200, { 'Content-Type': mimeType })
    fs.createReadStream(filePath).pipe(res)
  }
})

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`
  console.log(`[OptiCore Web] Server running at ${url}`)
  
  // Launch default browser on Windows
  if (!process.env.OPTICORE_NO_OPEN) exec(`start ${url}`)
})

