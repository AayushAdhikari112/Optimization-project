# OptiCore engineering roadmap

Based on the 19-page Windows Optimization Suite handoff reviewed on 15 December 2026. [The coverage matrix](COVERAGE.md) lists each inventory row in PDF order. This roadmap treats the PDF as a backlog. No downloaded optimizer, external script or third-party source code was imported.

## What changed

The previous build already had an Electron dashboard, a native memory helper, a package catalog, monitoring, a JSON power plan log and a web server. Its strongest coverage was in resource readings and application utilities. Its largest gaps were a trusted desktop boundary, reliable state capture, compatibility checks, exact rollback and evidence for legacy performance claims.

The project still uses Electron and C. The brief proposes .NET 10 and WPF or WinUI. A parallel client would duplicate the UI and delay testing of the Windows adapters. The new boundary is an isolated, sandboxed preload, sender checks, allowlisted requests and a local confirmation dialog for mutations. The desktop adapter can request UAC for fixed SFC and DISM invocations. It is not a general elevation service. Several older operations still require an elevated app. Avoid running the web server elevated.

The new preference engine is JavaScript with a constrained JSON schema enforced at runtime. All four Explorer choices affect two per-user DWORDs. It stores SQLite events in the current user's Local AppData directory. Planning reads current settings without opening the journal. Applying requires a short-lived preview and explicit approval. Each value is checked again, backed up before writing and read back. Undo works in reverse order. An external change, account switch or blocked policy stops restoration. Recovery is manual from the history view. Unfinished operations are never replayed on startup.

The web preview can inspect data, plan changes, record local measurements and export files. The desktop app handles changes. Legacy raw command cards are reference material. Existing C helpers and the separate TypeScript installer are not covered by a universal transaction or undo guarantee.

## Delivery sequence

| Milestone | Delivered | Remaining release gate |
| --- | --- | --- |
| 1. Foundation | Catalog, named probes, isolated renderer, preview, native confirmation, preference journal, exact rollback and fault tests | Sign the desktop package. Test packaged SQLite, scope checks, denied consent, cancellation and interrupted writes on disposable machines. Add schema migrations and a native broker for the remaining elevated operations. |
| 2. Windows configuration | Service and dependency inspection, scheduled tasks, startup commands, AppX, optional components, privacy policy discovery, Explorer preferences and Settings links | Add independently verified adapters for specific user-approved services and tasks. Save delayed start, triggers, task XML and original package scope. Require a recovery route before enabling destructive actions. |
| 3. Hardware and maintenance | Hardware, disk and memory probes, connectivity test, cache inventory, OS diagnostics, maintenance helpers and selected Windows tools | Validate AC and battery limits, multi-GPU systems, driver versions, managed networks, VPNs, browsers in use, linked folders and low-space failures. Add exact DNS and HOSTS backup before editing. |
| 4. Measurement and automation | Opt-in history, bounded folder activity, frame percentiles, resource median and MAD, one application power rule, local report exports and session checks | Correlate repeated boot, disk and game trials with identical workloads. Add persistent scheduling only after battery, sleep, logoff and cancellation tests. Include all operation families in the journal and reports. |
| 5. Deployment | WinGet catalog operations, driver export, answer-file locale preview and WIM/ESD inspection | Validate package publisher and signatures at install time. Validate XML in Windows System Image Manager and clean VMs. No image servicing or bootable media creation ships in this build. |

## Verification plan

1. Build in the UI directory with `node scripts/build.mjs`. Run `node --test tests/*.test.cjs tests/*.test.js`.
2. On each disposable Windows image, inventory edition, servicing channel, build, architecture, policy ownership and user SID. Check standard and elevated sessions. Include Windows 11 Home, Pro and Enterprise, and supported Windows 10 ESU or LTSC environments. Keep unknown editions and ARM64 read-only until tested.
3. Snapshot test values, including an absent value. Dry-run, cancel, apply, apply again, edit one value externally and verify the conflict. Reopen after termination between backup and verification, then restore. Compare type, existence and data to the initial snapshot.
4. Exercise UAC denial, missing SQLite support, full disks, busy journals, disabled System Protection, missing WinGet, missing PresentMon, inaccessible services and redirected user folders. Never substitute a success result for missing data.
5. Validate on an AC-powered desktop and battery laptop with integrated and discrete graphics and SSD/HDD combinations. Record workload, trial count, median, dispersion and restart state. No throughput or FPS improvement is assumed.
6. Block a release until each executable operation has an owner, reviewed source, compatibility limits, consent behavior, verified output and documented undo or irreversible status. A discovery probe or Settings link does not satisfy a requested direct mutation.

## Reference checks

- [Windows client build and lifecycle information](https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information) and [Windows Settings URI reference](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings-app)
- [Folder preferences](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-gppref/a6ca3a17-1971-4b22-bf3b-e1a5d5c50fca) and [RegistryKey methods](https://learn.microsoft.com/en-us/dotnet/api/microsoft.win32.registrykey)
- [Driver exports with PnPUtil](https://learn.microsoft.com/en-us/windows-hardware/drivers/devtest/pnputil-command-syntax), [File Locksmith](https://learn.microsoft.com/en-us/windows/powertoys/file-locksmith) and [Shell links](https://learn.microsoft.com/en-us/windows/desktop/shell/links)
- [DISM image options](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/dism-image-management-command-line-options-s14) and [International Core settings](https://learn.microsoft.com/en-us/windows-hardware/customize/desktop/unattend/microsoft-windows-international-core)
- [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) and [Node SQLite](https://nodejs.org/api/sqlite.html)

These references establish API and tool behavior. They do not establish that a tweak improves performance on a particular computer.

