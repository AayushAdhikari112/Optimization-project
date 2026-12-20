'use strict'

const preferenceDefaults = {
    theme: 'dark',
    density: 'comfortable',
    motion: 'false',
    confirmChanges: 'false',
    language: 'en',
    appMode: 'simple',
    startPage: 'dashboard',
    startWithWindows: 'false',
    minimizeToTray: 'false',
    autoUpdateCheck: 'true',
    restoreBeforeChanges: 'true',
    confirmDelete: 'true',
    backupLocation: 'Documents\\OptiCore\\Backups',
    backupRetention: '30',
    riskyActionsWarn: 'true',
    exclusionList: 'Windows Defender, Microsoft Store, Steam',
    cleanupLevel: 'safe',
    silentUninstall: 'true',
    recycleBinLeftovers: 'true',
    uninstallQueueMode: 'ask',
    scheduledScan: 'weekly',
    scheduledAutoCleanup: 'weekly',
    scanWhenIdle: 'true',
    scanOnACPower: 'true',
    scanApps: 'true',
    scanStartup: 'true',
    scanTemp: 'true',
    scanStoreApps: 'true',
    notificationsEnabled: 'true',
    alertLowDisk: 'true',
    alertNewStartup: 'true',
    alertBloatware: 'true',
    alertUpdates: 'true',
    quietHours: '22:00-07:00',
    notificationStyle: 'popup',
    appUpdateBehavior: 'notify',
    updateSource: 'winget',
    includePrerelease: 'false',
    anonymousUsage: 'false',
    crashReports: 'true',
    listView: 'comfortable',
    fontSize: 'normal',
    highContrast: 'false',
    showSystemApps: 'false',
    sortOrder: 'name',
    runAsAdmin: 'false',
    logging: 'basic',
    developerMode: 'false',
    proxySettings: 'Use system proxy',
    aboutVersion: '2.0.0',
}

function applyAppearancePreferences() {
    const root = document.documentElement
    const get = key => localStorage.getItem(`opticore.${key}`) || preferenceDefaults[key]
    const theme = get('theme')

    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme

    // Each of these is a real, visible effect (see css/settings-plus.css).
    if (get('density') === 'compact') root.dataset.density = 'compact'
    else delete root.dataset.density

    // "Reduce motion" is a checkbox, so it stores 'true'/'false'. Older builds stored 'reduce'.
    const motion = get('motion')
    if (motion === 'true' || motion === 'reduce') root.dataset.motion = 'reduce'
    else delete root.dataset.motion

    if (get('fontSize') === 'large') root.dataset.fontsize = 'large'
    else delete root.dataset.fontsize

    if (get('highContrast') === 'true') root.dataset.contrast = 'high'
    else delete root.dataset.contrast
}

function notify(message, kind) {
    if (typeof window.ocToast === 'function') window.ocToast(message, kind)
    else console.info(message)
}

function askConfirm(message, confirmLabel) {
    if (typeof window.ocConfirm === 'function') return window.ocConfirm(message, confirmLabel)
    return Promise.resolve(window.confirm(message))
}

function readStoredBool(key, fallback) {
    const value = localStorage.getItem(key)
    if (value === null) return fallback
    return value === 'true'
}

function bindSettings() {
    const existing = document.getElementById('settingsTheme')
    if (!existing || existing.dataset.bound) return
    existing.dataset.bound = 'true'

    const controls = {
        theme: document.getElementById('settingsTheme'),
        density: document.getElementById('settingsDensity'),
        motion: document.getElementById('settingsMotion'),
        confirmChanges: document.getElementById('settingsConfirm'),
        language: document.getElementById('settingsLanguage'),
        appMode: document.getElementById('settingsMode'),
        startPage: document.getElementById('settingsStartPage'),
        startWithWindows: document.getElementById('settingsStartWithWindows'),
        minimizeToTray: document.getElementById('settingsMinimizeToTray'),
        autoUpdateCheck: document.getElementById('settingsAutoUpdateCheck'),
        restoreBeforeChanges: document.getElementById('settingsRestoreBeforeChanges'),
        confirmDelete: document.getElementById('settingsConfirmDelete'),
        backupLocation: document.getElementById('settingsBackupLocation'),
        backupRetention: document.getElementById('settingsBackupRetention'),
        riskyActionsWarn: document.getElementById('settingsRiskyActionsWarn'),
        exclusionList: document.getElementById('settingsExclusionList'),
        cleanupLevel: document.getElementById('settingsCleanupLevel'),
        silentUninstall: document.getElementById('settingsSilentUninstall'),
        recycleBinLeftovers: document.getElementById('settingsRecycleBinLeftovers'),
        uninstallQueueMode: document.getElementById('settingsUninstallQueueMode'),
        scheduledScan: document.getElementById('settingsScheduledScan'),
        scheduledAutoCleanup: document.getElementById('settingsScheduledAutoCleanup'),
        scanWhenIdle: document.getElementById('settingsScanWhenIdle'),
        scanOnACPower: document.getElementById('settingsScanOnACPower'),
        scanApps: document.getElementById('settingsScanApps'),
        scanStartup: document.getElementById('settingsScanStartup'),
        scanTemp: document.getElementById('settingsScanTemp'),
        scanStoreApps: document.getElementById('settingsScanStoreApps'),
        notificationsEnabled: document.getElementById('settingsNotificationsEnabled'),
        alertLowDisk: document.getElementById('settingsAlertLowDisk'),
        alertNewStartup: document.getElementById('settingsAlertNewStartup'),
        alertBloatware: document.getElementById('settingsAlertBloatware'),
        alertUpdates: document.getElementById('settingsAlertUpdates'),
        quietHours: document.getElementById('settingsQuietHours'),
        notificationStyle: document.getElementById('settingsNotificationStyle'),
        appUpdateBehavior: document.getElementById('settingsAppUpdateBehavior'),
        updateSource: document.getElementById('settingsUpdateSource'),
        includePrerelease: document.getElementById('settingsIncludePrerelease'),
        anonymousUsage: document.getElementById('settingsAnonymousUsage'),
        crashReports: document.getElementById('settingsCrashReports'),
        clearHistoryBtn: document.getElementById('settingsClearHistoryBtn'),
        listView: document.getElementById('settingsListView'),
        fontSize: document.getElementById('settingsFontSize'),
        highContrast: document.getElementById('settingsHighContrast'),
        showSystemApps: document.getElementById('settingsShowSystemApps'),
        sortOrder: document.getElementById('settingsSortOrder'),
        runAsAdmin: document.getElementById('settingsRunAsAdmin'),
        logging: document.getElementById('settingsLogging'),
        developerMode: document.getElementById('settingsDeveloperMode'),
        proxySettings: document.getElementById('settingsProxySettings'),
        openLogFolderBtn: document.getElementById('settingsOpenLogFolderBtn'),
        exportSettingsBtn: document.getElementById('settingsExportBtn'),
        importSettingsBtn: document.getElementById('settingsImportBtn'),
        resetSettingsBtn: document.getElementById('resetSettingsBtn'),
        clearCacheBtn: document.getElementById('settingsClearCacheBtn'),
        versionLabel: document.getElementById('settingsVersionLabel'),
    }

    const setFromStorage = (key, fallback, control) => {
        const val = localStorage.getItem(`opticore.${key}`)
        if (!control) return
        if (control.type === 'checkbox') {
            control.checked = val === null ? fallback === 'true' : val === 'true'
            return
        }
        control.value = val === null ? fallback : val
    }

    Object.entries(preferenceDefaults).forEach(([key, fallback]) => {
        const control = controls[key]
        if (!control) return
        setFromStorage(key, fallback, control)
    })

    if (controls.versionLabel) {
        controls.versionLabel.textContent = localStorage.getItem('opticore.aboutVersion') || preferenceDefaults.aboutVersion
    }

    const assignChange = (key, control) => {
        if (!control) return
        const handler = () => {
            const value = control.type === 'checkbox' ? String(control.checked) : control.value
            localStorage.setItem(`opticore.${key}`, value)
            if (['theme', 'density', 'motion', 'fontSize', 'highContrast'].includes(key)) {
                applyAppearancePreferences()
            }
            if (key === 'appMode') {
                localStorage.setItem('opticore.mode', control.value)
            }
        }
        control.addEventListener('change', handler)
        control.addEventListener('input', handler)
    }

    Object.entries(preferenceDefaults).forEach(([key, fallback]) => {
        const control = controls[key]
        if (!control) return
        assignChange(key, control)
    })

    controls.resetSettingsBtn?.addEventListener('click', async () => {
        if (!(await askConfirm('Restore all preferences to their defaults?', 'Reset'))) return
        Object.entries(preferenceDefaults).forEach(([key, value]) => {
            localStorage.setItem(`opticore.${key}`, value)
        })
        applyAppearancePreferences()
        Object.entries(preferenceDefaults).forEach(([key, fallback]) => {
            const control = controls[key]
            if (!control) return
            if (control.type === 'checkbox') control.checked = fallback === 'true'
            else control.value = fallback
        })
        if (controls.versionLabel) controls.versionLabel.textContent = preferenceDefaults.aboutVersion
        localStorage.setItem('opticore.mode', preferenceDefaults.appMode)
        document.dispatchEvent(new CustomEvent('opticore:settings-imported'))
        notify('Preferences restored to defaults')
    })

    controls.clearHistoryBtn?.addEventListener('click', () => {
        const history = localStorage.getItem('opticore.history') || '[]'
        localStorage.setItem('opticore.history', '[]')
        notify('History and logs cleared')
        console.info('OptiCore history cleared', history)
    })

    controls.clearCacheBtn?.addEventListener('click', () => {
        localStorage.removeItem('opticore.cache')
        localStorage.removeItem('opticore.history')
        notify('Local cache cleared')
    })

    controls.exportSettingsBtn?.addEventListener('click', () => {
        const payload = {}
        Object.keys(preferenceDefaults).forEach(key => {
            payload[key] = localStorage.getItem(`opticore.${key}`) || preferenceDefaults[key]
        })
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'opticore-settings.json'
        a.click()
        URL.revokeObjectURL(url)
    })

    controls.importSettingsBtn?.addEventListener('click', () => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'application/json'
        input.onchange = () => {
            const file = input.files?.[0]
            if (!file) return
            const reader = new FileReader()
            reader.onload = () => {
                try {
                    const payload = JSON.parse(String(reader.result || '{}'))
                    let applied = 0
                    Object.entries(payload).forEach(([key, value]) => {
                        if (!Object.prototype.hasOwnProperty.call(preferenceDefaults, key)) return
                        const control = controls[key]
                        // Reject values a select no longer offers, so a stale export cannot blank a control.
                        if (control && control.tagName === 'SELECT' && ![...control.options].some(o => o.value === String(value))) return
                        localStorage.setItem(`opticore.${key}`, String(value))
                        if (control) setFromStorage(key, preferenceDefaults[key], control)
                        applied++
                    })
                    applyAppearancePreferences()
                    localStorage.setItem('opticore.mode', localStorage.getItem('opticore.appMode') || 'simple')
                    document.dispatchEvent(new CustomEvent('opticore:settings-imported'))
                    notify(applied + ' settings imported')
                } catch {
                    notify('That file is not a valid OptiCore settings export', 'error')
                }
            }
            reader.readAsText(file)
        }
        input.click()
    })

    controls.openLogFolderBtn?.addEventListener('click', () => {
        notify('Log folder is only available in the desktop app', 'warn')
    })

    initSettingsNav()
}

function initSettingsNav() {
    const navBar = document.getElementById('settingsNavBar')
    const grid = document.querySelector('#section-settings .settings-grid')
    if (!navBar || !grid) return

    if (navBar.dataset.bound) return
    navBar.dataset.bound = 'true'
    const tabs = navBar.querySelectorAll('.settings-nav-tab')
    const panels = grid.querySelectorAll('.settings-panel')
    const searchInput = document.getElementById('settingsQuickSearch')

    let activeCategory = 'all'

    function filterSettings() {
        const query = searchInput ? searchInput.value.trim().toLowerCase() : ''

        panels.forEach(panel => {
            const matchesCategory = (activeCategory === 'all' || panel.dataset.category === activeCategory)

            if (!matchesCategory) {
                panel.style.display = 'none'
                return
            }

            const rows = panel.querySelectorAll('.setting-row')
            let panelHasMatch = false

            rows.forEach(row => {
                const text = row.textContent.toLowerCase()
                if (!query || text.includes(query)) {
                    row.style.display = ''
                    panelHasMatch = true
                } else {
                    row.style.display = 'none'
                }
            })

            if (query && !panelHasMatch) {
                panel.style.display = 'none'
            } else {
                panel.style.display = ''
                panel.classList.remove('fade-in')
                void panel.offsetWidth
                panel.classList.add('fade-in')
            }
        })

        if (activeCategory === 'all' && !query) {
            grid.classList.remove('single-view')
        } else {
            grid.classList.add('single-view')
        }
    }

    tabs.forEach(tab => {
        tab.onclick = () => {
            tabs.forEach(t => {
                t.classList.remove('active')
                t.setAttribute('aria-selected', 'false')
            })
            tab.classList.add('active')
            tab.setAttribute('aria-selected', 'true')
            activeCategory = tab.dataset.tab || 'all'
            filterSettings()
            tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
        }
    })

    if (searchInput) {
        searchInput.oninput = () => {
            filterSettings()
        }
    }
}

applyAppearancePreferences()
document.addEventListener('DOMContentLoaded', () => {
    bindSettings()
    initSettingsNav()
}, { once: true })
document.addEventListener('sectionsLoaded', () => {
    bindSettings()
    initSettingsNav()
})
