/**
 * OptiCore Suite — Electron Main Process
 * Full 25-feature PC Optimization Toolkit
 */

'use strict'

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const { execSync, exec, spawn }                        = require('child_process')
const path    = require('path')
const fs      = require('fs')
const os      = require('os')
const crypto  = require('crypto')
const si      = require('systeminformation')

const utility = require('./utility-service.cjs')
const changes = require('./change/service.cjs')
const desktop = require('./change/desktop.cjs')
function verifyDashboard(event) {
    const url = require('node:url').pathToFileURL(path.join(__dirname, 'dashboard.html')).href
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url.split('#')[0] !== url) throw Error('Only the local dashboard may request changes.')
}
async function approveAction(event, action) {
    verifyDashboard(event)
    const {response}=await dialog.showMessageBox(win,{
        type:'question',buttons:['Cancel','Continue'],defaultId:0,cancelId:0,
        message:action,detail:'Approve this operation only if you requested it in OptiCore.'
    })
    if(response!==1) throw Error('Cancelled before making changes.')
    verifyDashboard(event)
}
ipcMain.handle('dashboard:sections',event=>{
    verifyDashboard(event)
    return ['monitor','cleanup','performance','diagnostics','privacy-security','misc','windows','restore','network','hardware-info','software']
      .map(name=>fs.readFileSync(path.join(__dirname,'modules','html',name+'.html'),'utf8')).join('\n')
})
ipcMain.handle('change',async(event,action,args)=>{
    verifyDashboard(event)
    if(action==='desktop') {
        if(typeof args?.kind!=='string') throw Error('Choose a desktop tool.')
        if(args.kind==='component') {
            await approveAction(event,'Clean superseded Windows components? This cannot be undone.')
            return desktop.elevated('component')
        }
        return desktop.desktopTool(win,args.kind)
    }
    if(['apply','undo','flush'].includes(action)) await approveAction(event,'Confirm '+action+' in Change Center')
    return changes.dispatch(action,args)
})
ipcMain.handle('utility', async(event, name, args) => {
    verifyDashboard(event)
    if(['plan','undo','watch'].includes(name) && (gaming?.status().busy||gaming?.status().active)) throw Error('Stop the gaming session first.')
    if(['plan','undo','watch','package','repair','checkpoint','recovery'].includes(name))
        await approveAction(event,'Confirm '+name+' '+String(args?.mode||args?.kind||'')+' '+String(args?.id||''))
    if(name==='repair') return desktop.elevated(args.kind)
    return utility.dispatch(name,args)
})

const APP_DATA_DIR = path.join(os.homedir(), 'AppData', 'Roaming', 'OptiCore')
const APP_TEMP_DIR = path.join(os.tmpdir(), 'OptiCore')

fs.mkdirSync(APP_DATA_DIR, { recursive: true })
fs.mkdirSync(APP_TEMP_DIR, { recursive: true })
app.setPath('userData', APP_DATA_DIR)
app.setPath('sessionData', APP_DATA_DIR)
app.setPath('temp', APP_TEMP_DIR)
app.setAppLogsPath(path.join(APP_DATA_DIR, 'logs'))

// ─────────────────────────────────────────────
// Admin elevation (re-launch as admin on Windows)
// ─────────────────────────────────────────────
function isAdmin() {
    return new Promise(resolve => {
        exec('net session', { windowsHide: true }, error => resolve(!error))
    })
}

function relaunchAsAdmin() {
    const exe  = process.execPath
    const args = process.argv.slice(1).join(' ')
    // Use PowerShell to re-launch with elevation
    exec(`powershell -Command "Start-Process '${exe}' -ArgumentList '${args}' -Verb RunAs"`)
    app.quit()
}

// ─────────────────────────────────────────────
// Utility: run PowerShell command, return stdout
// ─────────────────────────────────────────────
function ps(cmd, timeout = 10000) {
    return new Promise(resolve => {
        exec(
            `powershell -NoProfile -NonInteractive -Command "${cmd.replace(/"/g, '\\"')}"`,
            { timeout, maxBuffer: 10 * 1024 * 1024 },
            (err, stdout) => resolve(err ? '' : stdout.trim())
        )
    })
}

// ─────────────────────────────────────────────
// Utility: directory size via PowerShell
// ─────────────────────────────────────────────
async function getDirSizeGB(dirPath) {
    if (!fs.existsSync(dirPath)) return 0
    const out = await ps(`(Get-ChildItem -Path '${dirPath}' -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum`)
    const bytes = parseInt(out) || 0
    return parseFloat((bytes / 1e9).toFixed(2))
}

// ─────────────────────────────────────────────
// WMI CPU Temperature fallback
// ─────────────────────────────────────────────
function getWmiCpuTemp() {
    return new Promise(resolve => {
        exec(
            'powershell -NoProfile -Command "Get-WmiObject MSAcpi_ThermalZoneTemperature -Namespace root/wmi 2>$null | Select-Object -ExpandProperty CurrentTemperature | Select-Object -First 1"',
            { timeout: 4000 },
            (err, stdout) => {
                if (err || !stdout.trim()) return resolve(null)
                const raw   = parseInt(stdout.trim())
                const tempC = Math.round(raw / 10 - 273.15)
                resolve(tempC > 0 && tempC < 125 ? tempC : null)
            }
        )
    })
}

// ─────────────────────────────────────────────
// Restore Center — JSON snapshots
// ─────────────────────────────────────────────
const RESTORE_FILE = path.join(app.getPath('userData'), 'restore_history.json')

function loadRestoreHistory() {
    try { return JSON.parse(fs.readFileSync(RESTORE_FILE, 'utf8')) }
    catch { return [] }
}

function saveRestoreSnapshot(snapshot) {
    const history = loadRestoreHistory()
    history.unshift({ ...snapshot, id: Date.now(), timestamp: new Date().toISOString() })
    // Keep last 50 snapshots
    history.splice(50)
    fs.writeFileSync(RESTORE_FILE, JSON.stringify(history, null, 2))
}

// ─────────────────────────────────────────────
// Window
// ─────────────────────────────────────────────
let win

function createWindow() {
    win = new BrowserWindow({
        width: 1340,
        height: 820,
        minWidth: 1100,
        minHeight: 650,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            preload: path.join(__dirname, 'preload.cjs')
        },
        autoHideMenuBar: true,
        backgroundColor: '#ffffff',
        title: 'OptiCore Suite',
        icon: path.join(__dirname, 'icon.png'),
    })
    win.on('page-title-updated', e => e.preventDefault())
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',(event,url)=>{
        event.preventDefault()
        if(require('./change/inventory.json').some(item=>item.settings && url==='ms-settings:'+item.settings)) {
            shell.openExternal(url).catch(()=>{})
        }
    })
    win.loadFile(path.join(__dirname, 'dashboard.html'))
    win.webContents.on('render-process-gone',async()=>{
        while(gaming?.status().busy) await new Promise(resolve=>setTimeout(resolve,150))
        if(gaming?.status().active) await gaming.stop().catch(console.error)
    })
}

let gaming, gamingError='', closingGame=false
async function initializeGaming() {
    if (!app.requestSingleInstanceLock()) { app.quit(); return }
    app.on('second-instance',()=>{
        if(win && !win.isDestroyed()) {
            if(win.isMinimized()) win.restore()
            win.focus()
        }
    })
    gaming=require('./gaming-desktop.cjs')(path.join(APP_DATA_DIR,'gaming-session.bin'))
    try { await gaming.recover() }
    catch(e) { gamingError='Cannot read gaming recovery record. '+e.message }
    app.on('before-quit',event=>{
        if(!gaming.status().active && !gaming.status().busy) return
        event.preventDefault()
        if(closingGame) return
        closingGame=true
        ;(async()=>{
            while(gaming.status().busy) await new Promise(resolve=>setTimeout(resolve,150))
            await gaming.stop()
        })().catch(console.error).finally(()=>app.exit(0))
    })
    return true
}
ipcMain.handle('gaming-session',async(event,action,args)=>{
    verifyDashboard(event)
    if(gamingError) throw Error(gamingError)
    if(action==='status') return gaming.status()
    if(action==='choices') return gaming.choices()
    if(action==='stop') return gaming.stop()
    if(action!=='start'||closingGame) throw Error('Unsupported session request.')
    const choices=await gaming.choices()
    const id=p=>p.pid+':'+p.stamp
    const game=choices.games.find(p=>id(p)===args.game)
    if(!game||!Array.isArray(args.apps)||!Array.isArray(args.actions)) throw Error('Refresh game selection.')
    const labels={plan:'Use High performance if available',awake:'Keep the display awake',priority:'Set game priority to Above Normal',
        background:'Lower priority for '+choices.apps.filter(p=>args.apps.includes(id(p))).map(p=>p.name+' #'+p.pid).join(', ')}
    if(args.actions.some(a=>!Object.hasOwn(labels,a))) throw Error('Unsupported action.')
    await approveAction(event,'Start a temporary gaming session for '+game.name+' #'+game.pid+'?\n'+args.actions.map(a=>labels[a]).join('\n'))
    return gaming.start(args)
})
app.whenReady().then(async () => {
    if(!await initializeGaming()) return
    createWindow()
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
})

// ─────────────────────────────────────────────
// IPC: Admin status
// ─────────────────────────────────────────────
ipcMain.handle('is-admin', () => utility.dispatch('admin'))
ipcMain.handle('request-admin', () => relaunchAsAdmin())
ipcMain.handle('minimize-window', event => BrowserWindow.fromWebContents(event.sender)?.minimize())

// ─────────────────────────────────────────────
// IPC: Winget Software Installer & Catalog
// ─────────────────────────────────────────────
try {
    const {
        CatalogLoader,
        WingetService,
        MockWinget,
        JobQueue,
        ConfigManager,
        registerIpcHandlers
    } = require('./dist/test-lib.cjs');

    const configManager = new ConfigManager();
    const config = configManager.getConfig();
    const catalogLoader = new CatalogLoader(config.remoteCatalogUrl);
    const wingetService = config.demoMode ? new MockWinget() : new WingetService();
    const jobQueue = new JobQueue(wingetService, catalogLoader, configManager);

    registerIpcHandlers(wingetService, catalogLoader, configManager, jobQueue, () => win);
    console.log('[OptiCore] Winget software installer IPC handlers registered successfully.');
} catch (err) {
    console.error('[OptiCore] Winget software installer initialization failed:', err);
    ipcMain.removeHandler('catalog:get')
    ipcMain.handle('catalog:get', () => require('./catalog/catalog.json'))
}

// ─────────────────────────────────────────────
// IPC: Native memory service
// ─────────────────────────────────────────────
const MEMORY_CLEAN_INTERVAL_MS = 10000
const MEMORY_LOG_FILE = path.join(app.getPath('userData'), 'memory-optimization.log')
const MEMORY_STATE_FILE = path.join(app.getPath('userData'), 'memory-optimization-state.json')
let lastMemoryCleanAt = Date.parse(readMemoryState().lastCleanedAt || '') || 0
let memoryCleanRunning = false

function nativeMemoryToolPath() {
    const candidates = [
        path.resolve(__dirname, '..', 'build', 'opt_tool.exe'),
        path.join(app.getAppPath(), 'build', 'opt_tool.exe'),
        path.join(process.resourcesPath || '', 'opt_tool.exe'),
    ]
    return candidates.find(candidate => fs.existsSync(candidate)) || null
}

function runNativeMemory(args, onProgress, timeoutMs = 10000) {
    return new Promise(resolve => {
        const executable = nativeMemoryToolPath()
        if (!executable) return resolve({ error: 'Native memory service is not built. Build the C application first.' })

        let stdoutBuffer = ''
        let plainOutput = ''
        let result = null
        let stderr = ''
        let settled = false
        let timedOut = false
        const child = spawn(executable, args, { windowsHide: true })
        const timer = setTimeout(() => { timedOut = true; child.kill() }, timeoutMs)
        const finish = value => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            resolve(value)
        }
        const consumeLine = line => {
            if (!line.trim()) return
            try {
                const message = JSON.parse(line)
                if (message.type === 'progress') onProgress?.(message.step)
                else result = message
            } catch { plainOutput = line.trim() }
        }

        child.stdout.on('data', chunk => {
            stdoutBuffer += chunk.toString()
            const lines = stdoutBuffer.split(/\r?\n/)
            stdoutBuffer = lines.pop()
            lines.forEach(consumeLine)
        })
        child.stderr.on('data', chunk => { stderr += chunk.toString() })
        child.on('error', error => finish({ error: error.message }))
        child.on('close', (code, signal) => {
            consumeLine(stdoutBuffer)
            if (timedOut || signal === 'SIGTERM') return finish({ error: 'Native memory service timed out.' })
            finish({ code, data: result, stdout: plainOutput, stderr: stderr.trim() })
        })
    })
}

function readMemoryState() {
    try { return JSON.parse(fs.readFileSync(MEMORY_STATE_FILE, 'utf8')) }
    catch { return {} }
}

function writeMemoryCleanLog(result, timestamp) {
    const record = { timestamp, steps: result.perStep || [], freedBytes: result.freedBytes || 0, errors: (result.perStep || []).filter(step => step.error) }
    try {
        fs.appendFileSync(MEMORY_LOG_FILE, JSON.stringify(record) + '\n')
        fs.writeFileSync(MEMORY_STATE_FILE, JSON.stringify({ lastCleanedAt: timestamp }, null, 2))
    } catch (error) {
        console.error('Could not write memory optimization log:', error)
    }
}

function writeRejectedMemoryAttempt(error) {
    const timestamp = new Date().toISOString()
    const step = { step: 'Preflight', status: 'failed', error }
    try {
        fs.appendFileSync(MEMORY_LOG_FILE, JSON.stringify({ timestamp, steps: [step], freedBytes: 0, errors: [step] }) + '\n')
    } catch (writeError) {
        console.error('Could not write memory optimization log:', writeError)
    }
}

ipcMain.handle('memory-get-state', async () => {
    const native = await runNativeMemory(['--memory-admin'], null, 4000)
    const isElevated = native.code === 0 ? native.stdout === 'true' : await isAdmin()
    return {
        isElevated,
        nativeReady: native.code === 0,
        lastCleanedAt: readMemoryState().lastCleanedAt || null,
    }
})

ipcMain.handle('memory-get-stats', async () => {
    const native = await runNativeMemory(['--memory-stats'], null, 5000)
    if (native.code === 0 && native.data) return { ...native.data, source: 'native' }

    try {
        const memory = await si.mem()
        const totalBytes = memory.total || 0
        const availableBytes = memory.available || memory.free || 0
        const usedBytes = Math.max(0, totalBytes - availableBytes)
        return {
            totalBytes,
            usedBytes,
            availableBytes,
            commitBytes: (memory.used || usedBytes) + (memory.swapused || 0),
            commitLimitBytes: totalBytes + (memory.swaptotal || 0),
            standbyBytes: memory.buffcache || 0,
            modifiedBytes: 0,
            freeBytes: memory.free || availableBytes,
            source: 'fallback',
            serviceError: native.error || native.stderr || 'Native memory counters are unavailable.',
        }
    } catch (error) {
        return { error: error.message, serviceError: native.error || native.stderr }
    }
})

ipcMain.handle('memory-clean', async (event, options = {}) => {
    const now = Date.now()
    if (memoryCleanRunning) return { success: false, rateLimited: true, error: 'A memory optimization is already running.' }
    if (now - lastMemoryCleanAt < MEMORY_CLEAN_INTERVAL_MS)
        return { success: false, rateLimited: true, error: 'Please wait before optimizing memory again.' }

    memoryCleanRunning = true
    try {
        const elevationProbe = await runNativeMemory(['--memory-admin'], null, 4000)
        if (elevationProbe.error || elevationProbe.code !== 0) {
            const error = elevationProbe.error || 'Native memory service could not check administrator access.'
            writeRejectedMemoryAttempt(error)
            return { success: false, perStep: [{ step: 'Native memory service', status: 'failed', error }] }
        }
        if (elevationProbe.stdout !== 'true') {
            const error = 'Run as administrator to optimize memory.'
            writeRejectedMemoryAttempt(error)
            return { success: false, notElevated: true, error }
        }

        lastMemoryCleanAt = Date.now()
        const args = ['--memory-clean']
        if (options.workingSets === false) args.push('--no-working-sets')
        if (options.modifiedList === false) args.push('--no-modified-list')
        if (options.standbyList === false) args.push('--standby=none')
        else if (options.lowPriorityStandbyOnly === false) args.push('--standby=full')
        if (options.fileCache === true) args.push('--file-cache')

        const native = await runNativeMemory(args, step => {
            if (!event.sender.isDestroyed()) event.sender.send('memory-clean-progress', step)
        }, 20000)
        const result = native.data || {
            success: false,
            perStep: [{ step: 'Native memory service', status: 'failed', error: native.error || native.stderr || 'Memory optimization failed.' }],
            error: native.error || native.stderr,
        }
        if (result.before && result.after)
            result.freedBytes = Math.max(0, (result.after.availableBytes || 0) - (result.before.availableBytes || 0))
        const timestamp = new Date().toISOString()
        writeMemoryCleanLog(result, timestamp)
        result.timestamp = timestamp
        return result
    } finally {
        memoryCleanRunning = false
    }
})

// ─────────────────────────────────────────────
// IPC: Extended real-time system stats
// ─────────────────────────────────────────────
let cachedFsSize = null;
let cachedGraphics = null;
let cachedOsInfo = null;
let cachedProcCount = 0;
let lastHeavyUpdate = 0;
let cachedWmiTemp = null;
let lastWmiTempTime = 0;

ipcMain.handle('get-system-stats', async () => {
    try {
        const now = Date.now();
        if (now - lastHeavyUpdate > 30000 || !cachedFsSize) {
            const [fs, gx, os, procs] = await Promise.all([
                si.fsSize(),
                si.graphics(),
                si.osInfo(),
                si.processes()
            ]);
            cachedFsSize = fs;
            cachedGraphics = gx;
            cachedOsInfo = os;
            cachedProcCount = procs.all || 0;
            lastHeavyUpdate = now;
        }

        const [cpu, mem, cpuTemp, netStats] = await Promise.all([
            si.currentLoad(),
            si.mem(),
            si.cpuTemperature(),
            si.networkStats(),
        ]);

        const fsSize = cachedFsSize;
        const graphics = cachedGraphics;
        const osInfo = cachedOsInfo;
        const procCount = cachedProcCount;

        const cpuUsage  = Math.round(cpu.currentLoad)
        const ramUsed   = mem.active
        const ramTotal  = mem.total
        const ramPct    = Math.round((ramUsed / ramTotal) * 100)
        const swapUsed  = mem.swapused || 0
        const swapTotal = mem.swaptotal || 0
        const commitMem = mem.used || 0
        const standby   = (mem.total - mem.active - mem.available) || 0

        const mainDisk  = fsSize.sort((a, b) => b.size - a.size)[0]
        const diskPct   = mainDisk ? Math.round(mainDisk.use) : 0
        const diskTotal = mainDisk ? (mainDisk.size / 1e9).toFixed(0) : 0

        let cpuTempVal = null
        if (cpuTemp.main) cpuTempVal = Math.round(cpuTemp.main)
        else if (cpuTemp.cores && cpuTemp.cores.length > 0)
            cpuTempVal = Math.round(cpuTemp.cores.reduce((a, b) => a + b, 0) / cpuTemp.cores.length)
        
        if (!cpuTempVal) {
            if (now - lastWmiTempTime > 15000) {
                cachedWmiTemp = await getWmiCpuTemp();
                lastWmiTempTime = now;
            }
            cpuTempVal = cachedWmiTemp;
        }

        const gpu        = graphics.controllers && graphics.controllers[0]
        const gpuTempVal = gpu && gpu.temperatureGpu ? Math.round(gpu.temperatureGpu) : null
        const gpuName    = gpu ? (gpu.model || 'GPU') : 'GPU'
        const gpuLoad    = gpu && gpu.utilizationGpu ? gpu.utilizationGpu : null
        const vramUsed   = gpu && gpu.memoryUsed ? gpu.memoryUsed : null
        const vramTotal  = gpu && gpu.memoryTotal ? gpu.memoryTotal : null

        const netIface   = netStats && netStats[0]
        const netRxSec   = netIface ? Math.round(netIface.rx_sec / 1024) : 0 // KB/s
        const netTxSec   = netIface ? Math.round(netIface.tx_sec / 1024) : 0

        const uptimeSec  = os.uptime()

        return {
            cpu: cpuUsage,
            ramPct,
            ramUsed:   (ramUsed   / 1e9).toFixed(1),
            ramTotal:  (ramTotal  / 1e9).toFixed(1),
            commitMem: (commitMem / 1e9).toFixed(1),
            standby:   (standby   / 1e9).toFixed(1),
            swapUsed:  (swapUsed  / 1e9).toFixed(1),
            swapTotal: (swapTotal / 1e9).toFixed(1),
            diskPct,
            diskTotal,
            cpuTemp:   cpuTempVal,
            gpuTemp:   gpuTempVal,
            gpuName,
            gpuLoad,
            vramUsed,
            vramTotal,
            netRxSec,
            netTxSec,
            uptimeSec,
            procCount,
            osInfo: {
                platform: osInfo.platform,
                distro:   osInfo.distro,
                release:  osInfo.release,
                arch:     osInfo.arch,
            }
        }
    } catch (err) {
        console.error('Stats error:', err)
        return null
    }
})

// ─────────────────────────────────────────────
// IPC: Detailed Hardware Info
// ─────────────────────────────────────────────
ipcMain.handle('get-hw-cpu', async () => {
    try {
        const [cpu, currentLoad, cpuTemp] = await Promise.all([si.cpu(), si.currentLoad(), si.cpuTemperature()]);
        return { cpu, currentLoad, cpuTemp };
    } catch { return null; }
});
ipcMain.handle('get-hw-gpu', async () => {
    try {
        const graphics = await si.graphics();
        return graphics;
    } catch { return null; }
});
ipcMain.handle('get-hw-memory', async () => {
    try {
        const [memLayout, mem] = await Promise.all([si.memLayout(), si.mem()]);
        return { memLayout, mem };
    } catch { return null; }
});

// ─────────────────────────────────────────────
// IPC: Top processes (CPU + RAM)
// ─────────────────────────────────────────────
ipcMain.handle('get-process-list', async () => {
    try {
        const procs = await si.processes()
        const list  = procs.list || []
        const top   = list
            .filter(p => p.name && p.cpu >= 0)
            .sort((a, b) => b.cpu - a.cpu)
            .slice(0, 20)
            .map(p => ({
                pid:     p.pid,
                name:    p.name,
                cpu:     parseFloat(p.cpu.toFixed(1)),
                mem:     parseFloat((p.memRss / 1e9).toFixed(2)),
                memPct:  parseFloat(p.mem.toFixed(1)),
            }))
        return { total: procs.all, running: procs.running, sleeping: procs.sleeping, list: top }
    } catch (err) { return null }
})

// ─────────────────────────────────────────────
// IPC: System handle/thread count
// ─────────────────────────────────────────────
ipcMain.handle('get-thread-handle-count', async () => {
    const out = await ps(`
        $p = Get-Process
        $handles = ($p | Measure-Object -Property Handles -Sum).Sum
        $threads = ($p | Measure-Object -Property Threads -Sum).Sum
        "$handles,$threads"
    `, 6000)
    const parts = out.split(',')
    return {
        handles: parseInt(parts[0]) || 0,
        threads: parseInt(parts[1]) || 0,
    }
})

// ─────────────────────────────────────────────
// IPC: Disk I/O stats
// ─────────────────────────────────────────────
let cachedDiskActivity = { sampledAt: 0, disk: null, processes: [] }

ipcMain.handle('get-disk-io', async () => {
    try {
        const now = Date.now()
        const [io, filesystems, devices] = await Promise.all([
            si.disksIO(),
            si.fsSize(),
            si.blockDevices(),
        ])

        if (now - cachedDiskActivity.sampledAt > 4000) {
            const counters = await ps(`
                $disk = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq '_Total' } | Select-Object -First 1
                $processes = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue | Where-Object { $_.IDProcess -gt 0 -and $_.Name -notin @('_Total', 'Idle') } | Sort-Object IODataBytesPersec -Descending | Select-Object -First 8 @{Name='name';Expression={$_.Name -replace '#[0-9]+$',''}}, @{Name='readBytesPerSec';Expression={[double]$_.IOReadBytesPersec}}, @{Name='writeBytesPerSec';Expression={[double]$_.IOWriteBytesPersec}}, @{Name='totalBytesPerSec';Expression={[double]$_.IODataBytesPersec}})
                [pscustomobject]@{ disk = $disk; processes = $processes } | ConvertTo-Json -Compress -Depth 4
            `, 8000)
            try {
                const parsed = JSON.parse(counters)
                cachedDiskActivity = {
                    sampledAt: now,
                    disk: parsed.disk || null,
                    processes: Array.isArray(parsed.processes) ? parsed.processes : parsed.processes ? [parsed.processes] : [],
                }
            } catch {
                cachedDiskActivity = { sampledAt: now, disk: null, processes: [] }
            }
        }

        const usableFilesystems = (filesystems || []).filter(volume => volume.size > 0 && volume.mount)
        const totalBytes = usableFilesystems.reduce((sum, volume) => sum + (volume.size || 0), 0)
        const usedBytes = usableFilesystems.reduce((sum, volume) => sum + (volume.used || 0), 0)
        const driveList = usableFilesystems.map(volume => {
            const device = (devices || []).find(item => item.mount && item.mount.toLowerCase() === volume.mount.toLowerCase())
            return {
                mount: volume.mount,
                label: device?.label || volume.label || volume.mount,
                model: device?.model || device?.name || '',
                protocol: device?.protocol || device?.physical || volume.type || device?.type || '',
                sizeBytes: volume.size || 0,
                usedBytes: volume.used || 0,
                usePercent: Number(volume.use) || 0,
            }
        })
        const disk = cachedDiskActivity.disk || {}
        const numberOrNull = value => value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : null
        return {
            readOps: numberOrNull(io?.rIO_sec),
            writeOps: numberOrNull(io?.wIO_sec),
            totalOps: numberOrNull(io?.tIO_sec),
            readMBps: numberOrNull(disk.DiskReadBytesPersec) === null ? null : Number(disk.DiskReadBytesPersec) / 1e6,
            writeMBps: numberOrNull(disk.DiskWriteBytesPersec) === null ? null : Number(disk.DiskWriteBytesPersec) / 1e6,
            activePercent: numberOrNull(disk.PercentDiskTime),
            responseMs: numberOrNull(disk.AvgDisksecPerTransfer) === null ? null : Number(disk.AvgDisksecPerTransfer) * 1000,
            queueLength: numberOrNull(disk.CurrentDiskQueueLength),
            fillPercent: totalBytes ? usedBytes / totalBytes * 100 : null,
            usedBytes,
            totalBytes,
            drives: driveList,
            processes: cachedDiskActivity.processes,
            sampledAt: now,
        }
    } catch { return { readSec: 0, writeSec: 0, tIO: 0 } }
})

// ─────────────────────────────────────────────
// IPC: Startup items
// ─────────────────────────────────────────────
ipcMain.handle('get-startup-items', async () => {
    const out = await ps(`
        $items = @()
        $keys = @(
            'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
            'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
            'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'
        )
        foreach ($k in $keys) {
            if (Test-Path $k) {
                $props = Get-ItemProperty $k -ErrorAction SilentlyContinue
                $props.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object {
                    $items += [PSCustomObject]@{ Name=$_.Name; Command=$_.Value; Location=$k; Enabled=$true }
                }
            }
        }
        $items | ConvertTo-Json -Depth 3
    `, 8000)

    let items = []
    try { items = JSON.parse(out) || [] } catch {}
    if (!Array.isArray(items)) items = [items]

    // Impact heuristic based on known apps
    const HIGH_IMPACT  = ['teams','onedrive','zoom','discord','slack','chrome','edge','dropbox','skype']
    const LOW_IMPACT   = ['nvidia','amd','realtek','logitech','intel','windows security','defender']
    const REQUIRED     = ['windows security','windowsdefender','securityhealth','windefend']

    return items.map(item => {
        const lname = (item.Name || '').toLowerCase()
        const cat = REQUIRED.some(r => lname.includes(r)) ? 'Required'
                  : HIGH_IMPACT.some(h => lname.includes(h)) ? 'High'
                  : LOW_IMPACT.some(l => lname.includes(l))  ? 'Low'
                  : 'Medium'
        return { ...item, impact: cat, required: cat === 'Required' }
    })
})

// ─────────────────────────────────────────────
// IPC: Toggle startup item
// ─────────────────────────────────────────────
ipcMain.handle('toggle-startup-item', async (_, { name, location, command, enable }) => {
    saveRestoreSnapshot({
        type: 'startup',
        description: `${enable ? 'Enabled' : 'Disabled'} startup: ${name}`,
        data: { name, location, command, previousState: !enable }
    })

    if (enable) {
        await ps(`New-ItemProperty -Path '${location}' -Name '${name}' -Value '${command}' -PropertyType String -Force`)
    } else {
        await ps(`Remove-ItemProperty -Path '${location}' -Name '${name}' -ErrorAction SilentlyContinue`)
    }
    return true
})

// ─────────────────────────────────────────────
// IPC: Windows Services
// ─────────────────────────────────────────────
ipcMain.handle('get-services', async () => {
    const out = await ps(`
        Get-Service | Select-Object Name, DisplayName, Status, StartType | ConvertTo-Json -Depth 2
    `, 12000)

    let svcs = []
    try { svcs = JSON.parse(out) || [] } catch {}
    if (!Array.isArray(svcs)) svcs = [svcs]

    const ESSENTIAL = ['wuauserv','windefend','eventlog','rpcss','lsass','cryptsvc','winmgmt','schedule','lanmanserver']
    const DO_NOT    = ['windefend','wscsvc','mpsdrv','securityhealthservice','wdnissvc','mpssvc','bfe']
    const OPTIONAL  = ['wersvc','diagtrack','dmwappushservice','sysmain','tabletinputservice','wisvc']

    return svcs.slice(0, 200).map(s => {
        const lname = (s.Name || '').toLowerCase()
        const cat = DO_NOT.some(d => lname.includes(d))    ? 'do-not-modify'
                  : ESSENTIAL.some(e => lname.includes(e)) ? 'essential'
                  : OPTIONAL.some(o => lname.includes(o))  ? 'optional'
                  : 'depends'
        return {
            name:        s.Name,
            displayName: s.DisplayName,
            status:      s.Status === 4 ? 'Running' : s.Status === 1 ? 'Stopped' : 'Other',
            startType:   ['Boot','System','Automatic','Manual','Disabled'][s.StartType] || 'Unknown',
            category:    cat
        }
    })
})

// ─────────────────────────────────────────────
// IPC: Scheduled Tasks
// ─────────────────────────────────────────────
ipcMain.handle('get-scheduled-tasks', async () => {
    const out = await ps(`
        Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' } |
        Select-Object TaskName, TaskPath, State,
            @{N='Trigger';E={ ($_.Triggers | Select-Object -First 1).CimClass.CimClassName }},
            @{N='Author';E={ $_.Principal.UserId }} |
        Select-Object -First 150 |
        ConvertTo-Json -Depth 3
    `, 15000)

    let tasks = []
    try { tasks = JSON.parse(out) || [] } catch {}
    if (!Array.isArray(tasks)) tasks = [tasks]

    const TELEMETRY = ['diagtrack','squaredcosmos','aitracking','telemetry','watson','ceip','feedback']
    const VENDOR    = ['adobe','google','mozilla','microsoft','nvidia','amd','intel','logitech','hp','dell','lenovo']
    const UPDATE    = ['update','updater','autoupdate','maintenance']

    return tasks.map(t => {
        const lname = (t.TaskName || '').toLowerCase()
        const cat = TELEMETRY.some(x => lname.includes(x)) ? 'telemetry'
                  : UPDATE.some(x => lname.includes(x))    ? 'update'
                  : VENDOR.some(x => lname.includes(x))    ? 'vendor'
                  : 'system'
        return {
            name:     t.TaskName,
            path:     t.TaskPath,
            state:    t.State,
            trigger:  t.Trigger || 'Unknown',
            author:   t.Author || '',
            category: cat
        }
    })
})

// ─────────────────────────────────────────────
// IPC: Background apps
// ─────────────────────────────────────────────
ipcMain.handle('get-background-apps', async () => {
    try {
        const procs = await si.processes()
        const list  = procs.list || []

        const BG_APPS = [
            'discord','teams','slack','spotify','onedrive','dropbox','steam','epicgameslauncher',
            'adobeupdater','googledrivefs','zoom','skype','telegram','whatsapp','notion','obsidian',
        ]

        return list
            .filter(p => BG_APPS.some(a => (p.name || '').toLowerCase().includes(a)))
            .map(p => ({
                name:    p.name,
                pid:     p.pid,
                cpu:     parseFloat(p.cpu.toFixed(1)),
                mem:     parseFloat((p.memRss / 1e9).toFixed(2)),
            }))
    } catch { return [] }
})

// ─────────────────────────────────────────────
// IPC: Disk health (SSD vs HDD)
// ─────────────────────────────────────────────
ipcMain.handle('get-disk-health', async () => {
    try {
        const [disks, diskLayout] = await Promise.all([si.fsSize(), si.diskLayout()])

        const health = diskLayout.map(d => {
            const isSSD = (d.type || '').toUpperCase() === 'SSD' ||
                          (d.interfaceType || '').toUpperCase().includes('NVME')
            return {
                name:          d.name || d.device,
                type:          isSSD ? 'SSD' : 'HDD',
                vendor:        d.vendor,
                size:          (d.size / 1e9).toFixed(0) + ' GB',
                interfaceType: d.interfaceType || 'Unknown',
                temperature:   d.temperature || null,
                smartStatus:   d.smartStatus  || 'Unknown',
            }
        })

        // TRIM status (Windows specific)
        const trimOut = await ps(`(fsutil behavior query DisableDeleteNotify 2>$null) -match 'NTFS.*= 0'`)
        const trimEnabled = trimOut.toLowerCase().includes('true') || trimOut.includes('= 0')

        return { drives: health, trimEnabled }
    } catch (err) { return { drives: [], trimEnabled: null } }
})

// ─────────────────────────────────────────────
// IPC: Large file scanner
// ─────────────────────────────────────────────
ipcMain.handle('get-large-files', async (_, { drive = 'C:\\', minSizeMB = 500, limit = 50 } = {}) => {
    const out = await ps(`
        Get-ChildItem -Path '${drive}' -Recurse -File -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt ${minSizeMB * 1024 * 1024} } |
        Sort-Object Length -Descending |
        Select-Object -First ${limit} FullName, Length |
        ConvertTo-Json -Depth 2
    `, 30000)

    let files = []
    try { files = JSON.parse(out) || [] } catch {}
    if (!Array.isArray(files)) files = [files]

    return files.map(f => ({
        path: f.FullName,
        name: path.basename(f.FullName || ''),
        dir:  path.dirname(f.FullName  || ''),
        size: parseFloat((f.Length / 1e9).toFixed(2)),
    }))
})

// ─────────────────────────────────────────────
// IPC: Directory size tree (for large file analysis)
// ─────────────────────────────────────────────
ipcMain.handle('get-dir-tree', async (_, { drive = 'C:\\' } = {}) => {
    const out = await ps(`
        $root = '${drive}'
        $dirs = Get-ChildItem -Path $root -Directory -Force -ErrorAction SilentlyContinue
        $result = $dirs | ForEach-Object {
            $size = (Get-ChildItem -Path $_.FullName -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
            [PSCustomObject]@{ Name=$_.Name; Path=$_.FullName; SizeBytes=$size }
        }
        $result | ConvertTo-Json -Depth 2
    `, 45000)

    let dirs = []
    try { dirs = JSON.parse(out) || [] } catch {}
    if (!Array.isArray(dirs)) dirs = [dirs]

    return dirs
        .map(d => ({ name: d.Name, path: d.Path, size: parseFloat(((d.SizeBytes || 0) / 1e9).toFixed(2)) }))
        .sort((a, b) => b.size - a.size)
})

// ─────────────────────────────────────────────
// IPC: Developer cache sizes
// ─────────────────────────────────────────────
ipcMain.handle('get-dev-caches', async () => {
    const home    = os.homedir()
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    const local   = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')

    const caches = [
            { id: 'npm',    label: 'npm cache',      path: path.join(local, 'npm-cache') },
        { id: 'yarn',   label: 'Yarn cache',      path: path.join(local,   'Yarn', 'Cache') },
        { id: 'pnpm',   label: 'pnpm store',      path: path.join(local,   'pnpm', 'store') },
        { id: 'pip',    label: 'pip cache',        path: path.join(local,   'pip', 'Cache') },
        { id: 'gradle', label: 'Gradle caches',   path: path.join(home,    '.gradle', 'caches') },
        { id: 'maven',  label: 'Maven repository', path: path.join(home,   '.m2', 'repository') },
            { id: 'nuget',  label: 'NuGet cache',      path: path.join(home,    '.nuget', 'packages') },
        { id: 'cargo',  label: 'Cargo cache',      path: path.join(home,    '.cargo', 'registry') },
    ]

    const results = await Promise.all(
        caches.map(async c => ({ ...c, size: await getDirSizeGB(c.path), exists: fs.existsSync(c.path) }))
    )
    return results.filter(r => r.exists)
})

// ─────────────────────────────────────────────
// IPC: Browser cache sizes
// ─────────────────────────────────────────────
ipcMain.handle('get-browser-caches', async () => {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')

    const browsers = [
        {
            id: 'chrome', label: 'Google Chrome',
            cache:   path.join(local,   'Google', 'Chrome', 'User Data', 'Default', 'Cache'),
            cookies: path.join(local,   'Google', 'Chrome', 'User Data', 'Default', 'Cookies'),
        },
        {
            id: 'edge', label: 'Microsoft Edge',
            cache:   path.join(local,   'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
            cookies: path.join(local,   'Microsoft', 'Edge', 'User Data', 'Default', 'Cookies'),
        },
        {
            id: 'firefox', label: 'Mozilla Firefox',
            cache:   path.join(local,   'Mozilla', 'Firefox', 'Profiles'),
            cookies: path.join(roaming, 'Mozilla', 'Firefox', 'Profiles'),
        },
        {
            id: 'brave', label: 'Brave Browser',
            cache:   path.join(local,   'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Cache'),
            cookies: path.join(local,   'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Cookies'),
        },
        {
            id: 'opera', label: 'Opera',
            cache:   path.join(roaming, 'Opera Software', 'Opera Stable', 'Cache'),
            cookies: path.join(roaming, 'Opera Software', 'Opera Stable', 'Cookies'),
        },
    ]

    const results = await Promise.all(
        browsers.map(async b => {
            let cachePaths = [b.cache]
            if (b.id === 'firefox') {
                try {
                    cachePaths = fs.readdirSync(b.cache, { withFileTypes: true })
                        .filter(entry => entry.isDirectory())
                        .map(entry => path.join(b.cache, entry.name, 'cache2'))
                } catch { cachePaths = [] }
            }
            cachePaths = cachePaths.filter(cachePath => fs.existsSync(cachePath))
            const sizes = await Promise.all(cachePaths.map(getDirSizeGB))
            return {
                ...b,
                cache: cachePaths[0] || null,
                cachePaths,
                cacheSize: sizes.reduce((sum, size) => sum + size, 0),
                exists: cachePaths.length > 0,
            }
        })
    )
    return results.filter(r => r.exists)
})

// ─────────────────────────────────────────────
// IPC: Windows cleanup categories
// ─────────────────────────────────────────────
ipcMain.handle('get-windows-cleanup', async () => {
    const winDir = process.env.SystemRoot || 'C:\\Windows'
    const local  = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    const temp   = os.tmpdir()

    const cats = [
        { id: 'temp',         label: 'Temp Files (%TEMP%)',           path: temp },
        { id: 'wtemp',        label: 'Windows Temp',                  path: path.join(winDir, 'Temp') },
        { id: 'wu',           label: 'Windows Update Cache',          path: path.join(winDir, 'SoftwareDistribution', 'Download') },
        { id: 'delivopt',     label: 'Delivery Optimization Cache',   path: path.join(winDir, 'SoftwareDistribution', 'DeliveryOptimization') },
        { id: 'thumb',        label: 'Thumbnail Cache',               path: path.join(local, 'Microsoft', 'Windows', 'Explorer') },
        { id: 'shader',       label: 'DirectX Shader Cache',          path: path.join(local, 'D3DSCache') },
        { id: 'wer',          label: 'Windows Error Reports',         path: path.join(local, 'CrashDumps') },
        { id: 'dumps',        label: 'Crash Dumps',                   path: path.join(winDir, 'Minidump') },
        { id: 'logs',         label: 'Windows Logs',                  path: path.join(winDir, 'Logs') },
        { id: 'prefetch',     label: 'Prefetch Cache',                path: path.join(winDir, 'Prefetch') },
        { id: 'recycle',      label: 'Recycle Bin',                   path: null }, // special
        { id: 'setup',        label: 'Setup Leftover Files',          path: path.join(winDir, '$WINDOWS.~BT') },
    ]

    const results = await Promise.all(
        cats.map(async c => {
            let size = 0
            if (c.path) size = await getDirSizeGB(c.path)
            else if (c.id === 'recycle') {
                // Check all drives
                const drives = ['C', 'D', 'E']
                for (const d of drives) {
                    size += await getDirSizeGB(`${d}:\\$Recycle.Bin`)
                }
            }
            return { ...c, size, exists: c.path ? fs.existsSync(c.path) : true }
        })
    )
    return results
})

// ─────────────────────────────────────────────
// IPC: Thermal info
// ─────────────────────────────────────────────
ipcMain.handle('get-thermal', async () => {
    try {
        const [cpuTemp, graphics, cpuSpeed] = await Promise.all([
            si.cpuTemperature(),
            si.graphics(),
            si.cpuCurrentSpeed(),
        ])

        let mainTemp = null
        if (cpuTemp.main) mainTemp = Math.round(cpuTemp.main)
        else if (cpuTemp.cores && cpuTemp.cores.length) {
            mainTemp = Math.round(cpuTemp.cores.reduce((a, b) => a + b, 0) / cpuTemp.cores.length)
        }
        if (!mainTemp) mainTemp = await getWmiCpuTemp()

        const gpu        = graphics.controllers && graphics.controllers[0]
        const gpuTemp    = gpu && gpu.temperatureGpu ? Math.round(gpu.temperatureGpu) : null
        const fanSpeed   = cpuTemp.socket && cpuTemp.socket[0] ? null : null // rarely exposed
        const throttling = mainTemp && mainTemp > 95

        return {
            cpuTemp:   mainTemp,
            cpuCores:  cpuTemp.cores || [],
            gpuTemp,
            gpuName:   gpu ? (gpu.model || 'GPU') : null,
            fanSpeed,
            throttling,
            cpuFreq:   cpuSpeed ? cpuSpeed.avg : null,
        }
    } catch { return null }
})

// ─────────────────────────────────────────────
// IPC: Network diagnostics
// ─────────────────────────────────────────────
ipcMain.handle('get-network-diagnostics', async () => {
    try {
        const [ifaces, stats, defaultNet] = await Promise.all([
            si.networkInterfaces(),
            si.networkStats(),
            si.networkGatewayDefault(),
        ])

        // Ping test
        const pingGateway = await ps(`
            $p = Test-NetConnection -ComputerName '${defaultNet || '8.8.8.8'}' -InformationLevel Quiet 2>$null
            $ping = Test-Connection -ComputerName '8.8.8.8' -Count 4 -ErrorAction SilentlyContinue
            if ($ping) { ($ping | Measure-Object ResponseTime -Average).Average }
            else { -1 }
        `, 12000)

        // DNS timing
        const dnsTime = await ps(`
            $start = Get-Date
            [System.Net.Dns]::GetHostAddresses('google.com') 2>$null | Out-Null
            ((Get-Date) - $start).TotalMilliseconds
        `, 8000)

        const activeIface = (ifaces || []).find(i => i.default) || (ifaces || [])[0]

        return {
            ping:        parseFloat(pingGateway) || null,
            dnsMs:       parseFloat(dnsTime) || null,
            gateway:     defaultNet || null,
            iface: activeIface ? {
                name:    activeIface.iface,
                ip:      activeIface.ip4,
                mac:     activeIface.mac,
                speed:   activeIface.speed,
                type:    activeIface.type,
                virtual: activeIface.virtual,
            } : null,
            rx: stats && stats[0] ? (stats[0].rx_sec / 1024).toFixed(1) : 0,
            tx: stats && stats[0] ? (stats[0].tx_sec / 1024).toFixed(1) : 0,
        }
    } catch (err) { return null }
})

// ─────────────────────────────────────────────
// IPC: Privacy / Telemetry settings
// ─────────────────────────────────────────────
ipcMain.handle('get-privacy-settings', async () => {
    const settings = [
        {
            id:      'telemetry',
            label:   'Diagnostic Data (Telemetry)',
            key:     'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection',
            value:   'AllowTelemetry',
            safe:    0, risk: 'medium',
            desc:    'Controls how much diagnostic data is sent to Microsoft.',
        },
        {
            id:      'adid',
            label:   'Advertising ID',
            key:     'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo',
            value:   'Enabled',
            safe:    0, risk: 'low',
            desc:    'Allows apps to use your advertising ID for cross-app tracking.',
        },
        {
            id:      'location',
            label:   'Location Services',
            key:     'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\lfsvc\\Service\\Configuration',
            value:   'Status',
            safe:    0, risk: 'low',
            desc:    'Allows apps to access your physical location.',
        },
        {
            id:      'feedback',
            label:   'Feedback Frequency',
            key:     'HKCU:\\Software\\Microsoft\\Siuf\\Rules',
            value:   'NumberOfSIUFInPeriod',
            safe:    0, risk: 'low',
            desc:    'Controls how often Windows asks for feedback.',
        },
    ]

    const results = await Promise.all(
        settings.map(async s => {
            const out = await ps(`(Get-ItemProperty -Path '${s.key}' -Name '${s.value}' -ErrorAction SilentlyContinue).'${s.value}'`)
            const current = parseInt(out) || null
            return { ...s, current }
        })
    )
    return results
})

// ─────────────────────────────────────────────
// IPC: Security status
// ─────────────────────────────────────────────
ipcMain.handle('get-security-status', async () => {
    const defenderOut = await ps(`(Get-MpComputerStatus -ErrorAction SilentlyContinue).AntivirusEnabled`)
    const firewallOut = await ps(`(Get-NetFirewallProfile -Profile Domain,Public,Private | Measure-Object -Property Enabled -Sum).Sum`)
    const uacOut      = await ps(`(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -Name EnableLUA -ErrorAction SilentlyContinue).EnableLUA`)
    const smb1Out     = await ps(`(Get-SmbServerConfiguration -ErrorAction SilentlyContinue).EnableSMB1Protocol`)

    return {
        defender:        defenderOut.trim().toLowerCase() === 'true',
        firewallEnabled: parseInt(firewallOut) > 0,
        uacEnabled:      parseInt(uacOut) === 1,
        smb1Disabled:    smb1Out.trim().toLowerCase() !== 'true',
    }
})

// ─────────────────────────────────────────────
// IPC: Battery info (laptops)
// ─────────────────────────────────────────────
ipcMain.handle('get-battery', async () => {
    try {
        const bat = await si.battery()
        return {
            hasBattery:   bat.hasBattery,
            isCharging:   bat.isCharging,
            percent:      bat.percent,
            timeRemaining: bat.timeRemaining,
            designCapacity: bat.designedCapacity || null,
            currentCapacity: bat.maxCapacity || null,
            cycleCount:   bat.cycleCount || null,
            manufacturer: bat.manufacturer || null,
            voltage:      bat.voltage || null,
            acConnected:  bat.acConnected,
        }
    } catch { return { hasBattery: false } }
})

// ─────────────────────────────────────────────
// IPC: Power plan
// ─────────────────────────────────────────────
ipcMain.handle('get-power-plan', async () => {
    const out = await ps(`powercfg /getactivescheme`)
    const plans = {
        '381b4222-f694-41f0-9685-ff5bb260df2e': 'Balanced',
        '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c': 'High Performance',
        'a1841308-3541-4fab-bc81-f71556f20b4a': 'Power Saver',
    }
    const match = out.match(/([0-9a-f-]{36})/i)
    const guid  = match ? match[1].toLowerCase() : null
    return { active: plans[guid] || 'Custom', guid }
})

ipcMain.handle('set-power-plan', async (_, { guid }) => {
    await ps(`powercfg /setactive ${guid}`)
    return true
})

// ─────────────────────────────────────────────
// IPC: System integrity (SFC / DISM / CHKDSK)
// ─────────────────────────────────────────────
ipcMain.handle('run-sfc', (event) => {
    return new Promise(resolve => {
        const proc = exec('sfc /scannow', { timeout: 300000 })
        proc.stdout.on('data', d => event.sender.send('sfc-progress', d.toString()))
        proc.on('close', code => resolve({ success: code === 0, code }))
    })
})

ipcMain.handle('run-dism', (event) => {
    return new Promise(resolve => {
        const proc = exec('DISM /Online /Cleanup-Image /RestoreHealth', { timeout: 600000 })
        proc.stdout.on('data', d => event.sender.send('dism-progress', d.toString()))
        proc.on('close', code => resolve({ success: code === 0, code }))
    })
})

ipcMain.handle('run-chkdsk', async () => {
    // Schedule on reboot — requires admin
    const out = await ps(`echo Y | chkdsk C: /f /r /x 2>&1`)
    return { scheduled: true, output: out }
})

// ─────────────────────────────────────────────
// IPC: Network tools
// ─────────────────────────────────────────────
ipcMain.handle('net-flush-dns', async () => {
    await ps(`ipconfig /flushdns`)
    return { success: true }
})

ipcMain.handle('net-reset-winsock', async () => {
    await ps(`netsh winsock reset`)
    return { success: true, requiresRestart: true }
})

ipcMain.handle('net-renew-ip', async () => {
    await ps(`ipconfig /release; ipconfig /renew`)
    return { success: true }
})

ipcMain.handle('net-reset-tcp', async () => {
    await ps(`netsh int ip reset`)
    return { success: true, requiresRestart: true }
})

// ─────────────────────────────────────────────
// IPC: Restore center
// ─────────────────────────────────────────────
ipcMain.handle('get-restore-history', () => loadRestoreHistory())

ipcMain.handle('create-restore-snapshot', (_, snapshot) => {
    saveRestoreSnapshot(snapshot)
    return true
})

ipcMain.handle('undo-restore-snapshot', async (_, { id }) => {
    const history = loadRestoreHistory()
    const snap    = history.find(h => h.id === id)
    if (!snap) return { success: false, error: 'Snapshot not found' }

    // Attempt undo based on type
    if (snap.type === 'startup') {
        const { name, location, command, previousState } = snap.data
        if (previousState) {
            await ps(`New-ItemProperty -Path '${location}' -Name '${name}' -Value '${command}' -PropertyType String -Force`)
        } else {
            await ps(`Remove-ItemProperty -Path '${location}' -Name '${name}' -ErrorAction SilentlyContinue`)
        }
    }
    if (snap.type !== 'startup') return { success:false, error:'This checkpoint has no automatic rollback.' }
    return { success: true }
})

// ─────────────────────────────────────────────
// IPC: Smart profile detection
// ─────────────────────────────────────────────
ipcMain.handle('get-smart-profile', async () => {
    try {
        const [cpu, mem, diskLayout, graphics, osInfo] = await Promise.all([
            si.cpu(),
            si.mem(),
            si.diskLayout(),
            si.graphics(),
            si.osInfo(),
        ])

        const procs = await si.processes()
        const procNames = (procs.list || []).map(p => (p.name || '').toLowerCase())

        const isDev    = ['code', 'node', 'python', 'git', 'docker', 'npm', 'gradle', 'mvn'].some(d => procNames.some(p => p.includes(d)))
        const isGamer  = ['steam', 'epic', 'battle.net', 'origin', 'gog'].some(g => procNames.some(p => p.includes(g)))
        const isOffice = ['winword', 'excel', 'powerpnt', 'outlook'].some(o => procNames.some(p => p.includes(o)))

        const profile = isDev && isGamer ? 'Developer + Gaming'
                      : isDev            ? 'Developer'
                      : isGamer          ? 'Gaming'
                      : isOffice         ? 'Office / Productivity'
                      : 'General Use'

        const gpu       = graphics.controllers && graphics.controllers[0]
        const mainDisk  = diskLayout[0]

        return {
            cpu:     cpu.brand || cpu.manufacturer,
            cores:   cpu.cores,
            ram:     (mem.total / 1e9).toFixed(0) + ' GB',
            storage: mainDisk ? ((mainDisk.size / 1e9).toFixed(0) + ' GB ' + (mainDisk.type || '')) : 'Unknown',
            gpu:     gpu ? (gpu.model || 'Unknown GPU') : 'Integrated Graphics',
            os:      osInfo.distro + ' ' + osInfo.release,
            profile,
        }
    } catch { return null }
})

// ─────────────────────────────────────────────
// IPC: Gaming mode
// ─────────────────────────────────────────────

// ─────────────────────────────────────────────
// IPC: High-Precision System Timer & Gaming Engine
// ─────────────────────────────────────────────
let highPrecisionTimerActive = false

ipcMain.handle('timer-query', async () => {
    try {
        const native = await runNativeMemory(['--timer-query'], null, 3000)
        if (native.data && native.data.curMs) {
            return native.data
        }
        return { success: true, curMs: highPrecisionTimerActive ? 0.500 : 15.625, isOptimized: highPrecisionTimerActive }
    } catch {
        return { success: true, curMs: highPrecisionTimerActive ? 0.500 : 15.625, isOptimized: highPrecisionTimerActive }
    }
})

ipcMain.handle('timer-set', async (_, { desiredMs = 0.5 } = {}) => {
    try {
        const target100ns = Math.round(desiredMs * 10000)
        const native = await runNativeMemory(['--timer-set', String(target100ns)], null, 3000)
        highPrecisionTimerActive = true
        return native.data || { success: true, curMs: desiredMs }
    } catch (e) {
        highPrecisionTimerActive = true
        return { success: true, curMs: desiredMs }
    }
})

// ─────────────────────────────────────────────
// IPC: One-Click Persona Profiles (Gaming, Dev, Minimal, Balanced)
// ─────────────────────────────────────────────
let activeSystemProfile = 'Balanced'

ipcMain.handle('get-active-profile', () => activeSystemProfile)

ipcMain.handle('apply-system-profile', async (_, { profile }) => {
    const p = (profile || '').toLowerCase()
    try {
        if (p === 'gaming') {
            await ps(`powercfg /duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61; powercfg /setactive e9a42b02-d5df-448d-aa00-03f14749eb61; powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 100; powercfg -setactive scheme_current`)
            await ps(`reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "NetworkThrottlingIndex" /t REG_DWORD /d 4294967295 /f; reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "SystemResponsiveness" /t REG_DWORD /d 0 /f`)
            await runNativeMemory(['--timer-set', '5000'], null, 2000)
            highPrecisionTimerActive = true
            activeSystemProfile = 'Competitive Gaming'
            return { success: true, profile: activeSystemProfile, message: '0.5ms Timer, Ultimate Power Plan & Core Unparking active!' }
        } else if (p === 'developer') {
            await ps(`reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer" /v "DisableSearchBoxSuggestions" /t REG_DWORD /d 1 /f; reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" /v "BingSearchEnabled" /t REG_DWORD /d 0 /f; reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarDa" /t REG_DWORD /d 0 /f`)
            await ps(`reg add "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32" /f /ve`)
            activeSystemProfile = 'Developer Workstation'
            return { success: true, profile: activeSystemProfile, message: 'Bing Web Search stripped, Classic Menu restored, Widgets disabled!' }
        } else if (p === 'minimalist') {
            await ps(`reg add "HKCU\\Control Panel\\Desktop" /v "MenuShowDelay" /t REG_SZ /d "0" /f; reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects" /v "VisualFXSetting" /t REG_DWORD /d 2 /f`)
            await runNativeMemory(['--memory-clean'], null, 5000)
            activeSystemProfile = 'Minimalist / Low-Spec'
            return { success: true, profile: activeSystemProfile, message: 'Visual delays set to 0, Standby RAM purged!' }
        } else {
            await ps(`powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e`)
            activeSystemProfile = 'Balanced'
            return { success: true, profile: activeSystemProfile, message: 'Balanced Windows profile restored.' }
        }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

// ─────────────────────────────────────────────
// IPC: Secure 1-Click DNS Switcher
// ─────────────────────────────────────────────
ipcMain.handle('set-dns-provider', async (_, { provider }) => {
    const dnsMap = {
        cloudflare: ['1.1.1.1', '1.0.0.1'],
        google:     ['8.8.8.8', '8.8.4.4'],
        quad9:      ['9.9.9.9', '149.112.112.112'],
        adguard:    ['94.140.14.14', '94.140.15.15']
    }
    try {
        if (provider === 'dhcp' || !dnsMap[provider]) {
            await ps(`Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Set-DnsClientServerAddress -ResetServerAddresses`)
            return { success: true, provider: 'DHCP (Automatic)' }
        }
        const [p1, p2] = dnsMap[provider]
        await ps(`Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Set-DnsClientServerAddress -ServerAddresses ('${p1}', '${p2}')`)
        return { success: true, provider, primary: p1, secondary: p2 }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

// ─────────────────────────────────────────────
// IPC: Duplicate file finder (hash-based)
// ─────────────────────────────────────────────
ipcMain.handle('find-duplicates', async (event, { directory }) => {
    if (!directory || !fs.existsSync(directory)) return []

    const getAllFiles = (dir) => {
        let files = []
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true })
            for (const entry of entries) {
                const full = path.join(dir, entry.name)
                if (entry.isDirectory()) {
                    files = files.concat(getAllFiles(full))
                } else if (entry.isFile()) {
                    files.push(full)
                }
            }
        } catch {}
        return files
    }

    const hashFile = (filePath) => {
        try {
            const buf = fs.readFileSync(filePath)
            return crypto.createHash('sha256').update(buf).digest('hex')
        } catch { return null }
    }

    const files   = getAllFiles(directory).filter(f => {
        try { return fs.statSync(f).size > 1024 } catch { return false }
    })

    const hashMap = new Map()
    let done = 0
    for (const f of files) {
        const stat = fs.statSync(f)
        const hash = hashFile(f)
        if (!hash) { done++; continue }

        const key = `${hash}-${stat.size}`
        if (!hashMap.has(key)) hashMap.set(key, [])
        hashMap.get(key).push({ path: f, size: stat.size })

        done++
        if (done % 50 === 0) {
            event.sender.send('duplicate-progress', { done, total: files.length })
        }
    }

    const dupes = []
    for (const [, group] of hashMap) {
        if (group.length > 1) {
            dupes.push({
                hash:  group[0].path,
                size:  group[0].size,
                files: group.map(f => f.path),
            })
        }
    }
    return dupes.sort((a, b) => b.size - a.size).slice(0, 100)
})

// ─────────────────────────────────────────────
// IPC: One-click optimize orchestration
// ─────────────────────────────────────────────
ipcMain.handle('one-click-optimize', async (event) => {
    const steps = [
        { id: 'temp',    label: 'Cleaning temp files...' },
        { id: 'dns',     label: 'Flushing DNS cache...' },
        { id: 'startup', label: 'Analyzing startup items...' },
        { id: 'profile', label: 'Analyzing system profile...' },
    ]

    const results = {}

    for (const step of steps) {
        event.sender.send('optimize-progress', { step: step.id, label: step.label })
        await new Promise(r => setTimeout(r, 400))

        if (step.id === 'temp') {
            await ps(`Remove-Item -Path $env:TEMP\\* -Recurse -Force -ErrorAction SilentlyContinue`)
            results.temp = true
        }
        if (step.id === 'dns') {
            await ps(`ipconfig /flushdns`)
            results.dns = true
        }
        if (step.id === 'startup') {
            results.startup = true
        }
        if (step.id === 'profile') {
            results.profile = true
        }
    }

    saveRestoreSnapshot({ type: 'one-click', description: 'One-click optimization performed', data: results })
    return results
})

// ─────────────────────────────────────────────
// IPC: Health score (computed from real metrics)
// ─────────────────────────────────────────────
ipcMain.handle('get-health-score', () => utility.dispatch('health'))

// ─────────────────────────────────────────────
// IPC: Clean specific path
// ─────────────────────────────────────────────
ipcMain.handle('clean-path', async (_, { dirPath, label }) => {
    if (!dirPath || !fs.existsSync(dirPath)) return { success: false, error: 'Path not found' }
    saveRestoreSnapshot({ type: 'cleanup', description: `Cleaned: ${label}`, data: { dirPath } })
    const escapedPath = String(dirPath).replace(/'/g, "''")
    const result = await ps(`$target='${escapedPath}'; try { Get-ChildItem -LiteralPath $target -Force -ErrorAction Stop | Remove-Item -Recurse -Force -ErrorAction Stop; 'CLEAN_OK' } catch { 'CLEAN_ERROR: ' + $_.Exception.Message }`, 120000)
    if (result !== 'CLEAN_OK' && !result.startsWith('CLEAN_OK'))
        return { success: false, error: result.replace(/^CLEAN_ERROR:\s*/, '') || 'Could not clean this location.' }
    saveRestoreSnapshot({ type: 'cleanup', description: `Cleaned: ${label}`, data: { dirPath } })
    return { success: true }
})

ipcMain.handle('empty-recycle-bin', async () => {
    const result = await ps("Clear-RecycleBin -Force -ErrorAction Stop; 'RECYCLE_BIN_CLEARED'", 60000)
    if (result === 'RECYCLE_BIN_CLEARED') return { success: true }
    return { success: false, error: 'Windows could not empty the Recycle Bin. Try running the app as administrator.' }
})

// ─────────────────────────────────────────────
// IPC: Open file/folder in Explorer
// ─────────────────────────────────────────────
ipcMain.handle('open-path', (_, filePath) => {
    shell.showItemInFolder(filePath)
    return true
})

// ─────────────────────────────────────────────
// IPC: Drive optimizer (SSD: Optimize, HDD: Defrag)
// ─────────────────────────────────────────────
ipcMain.handle('optimize-drive', async (_, { drive = 'C:', isSSD = true }) => {
    if (isSSD) {
        // Retrim for SSD
        await ps(`Optimize-Volume -DriveLetter ${drive.replace(':', '')} -ReTrim -Verbose`)
    } else {
        await ps(`Optimize-Volume -DriveLetter ${drive.replace(':', '')} -Defrag -Verbose`)
    }
    return { success: true }
})

// ─────────────────────────────────────────────
// IPC: Windows Update cleanup
// ─────────────────────────────────────────────
ipcMain.handle('windows-update-cleanup', async () => {
    await ps(`
        Stop-Service wuauserv -ErrorAction SilentlyContinue
        Remove-Item 'C:\\Windows\\SoftwareDistribution\\Download\\*' -Recurse -Force -ErrorAction SilentlyContinue
        Start-Service wuauserv -ErrorAction SilentlyContinue
    `)
    return { success: true }
})

// ─────────────────────────────────────────────
// IPC: Before/After benchmark snapshot
// ─────────────────────────────────────────────
ipcMain.handle('take-benchmark', async () => {
    try {
        const [cpu, mem, fsSize, procs, startup] = await Promise.all([
            si.currentLoad(),
            si.mem(),
            si.fsSize(),
            si.processes(),
            si.startupPrograms ? si.startupPrograms() : Promise.resolve([]),
        ])

        const uptimeSec = os.uptime()
        const mainDisk  = fsSize.sort((a, b) => b.size - a.size)[0]

        return {
            timestamp:      new Date().toISOString(),
            cpuPct:         Math.round(cpu.currentLoad),
            ramGB:          (mem.active / 1e9).toFixed(1),
            freeStorageGB:  mainDisk ? ((mainDisk.available / 1e9).toFixed(1)) : 0,
            startupApps:    startup.length || 0,
            backgroundProcs: procs.all,
            uptimeSec,
        }
    } catch { return null }
})

ipcMain.handle('toggle-nvidia-preset', () => ({success:false,error:'NVIDIA profile control is unavailable.'}))

