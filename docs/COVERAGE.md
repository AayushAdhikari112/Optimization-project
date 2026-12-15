# OptiCore coverage against the Windows Optimization Suite brief

The 112 rows follow pages 2–15 in order. Related code means a module or handler existed before this pass. It may have been simulated, limited or unverified. Gap means no corresponding workflow was identified in that review.

| Delivery | Rows | Meaning |
| --- | ---: | --- |
| Implemented | 19 | A named workflow exists for the stated scope. Device validation remains separate. |
| Partial | 33 | A narrower workflow is available. See limitations below. |
| Inspect | 46 | Related read-only data is available. This does not enable a change. |
| Windows | 14 | A Windows Settings page provides the entry point. Availability depends on the OS. |

[Roadmap and release gates](ROADMAP.md) · [Machine-readable catalog](../ui/change/inventory.json) · [Preference metadata](../ui/change/preferences.json)

## 01 System dashboard & diagnostics

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 1 | Hardware inventory | Related code | Implemented | Low | CIM CPU, board, memory, GPU and OS with physical drive inventory. |
| 2 | Live resource dashboard | Related code | Implemented | Low | Local samples. Sensor availability varies by device. |
| 3 | System health & pending restart | Related code | Implemented | Low | Registry reboot indicators, recent hotfixes and drive health. |
| 4 | Process inspection | Related code | Partial | Low | Process paths and I/O counters. Publisher verification remains open. |
| 5 | Optimization history | Related code | Partial | Low | SQLite for Explorer changes only. Other histories remain separate. |

## 02 CPU, power & responsiveness

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 6 | Power plan selection | Related code | Implemented | Conditional | Available Windows plans with active-plan readback and a separate undo log. |
| 7 | CPU power states & EPP | Related code | Inspect | Conditional | Inspect power · ms-settings:powersleep |
| 8 | Core parking & boost | Gap | Inspect | Advanced | Inspect power |
| 9 | Process priority & affinity | Related code | Partial | Conditional | Inspect priority |
| 10 | Power throttling | Gap | Inspect | Conditional | Inspect power · ms-settings:batterysaver |
| 11 | SysMain / prefetch | Related code | Implemented | Conditional | SysMain state and start mode only. No blanket disable. |
| 12 | Service host splitting | Gap | Inspect | Advanced | Inspect system |
| 13 | Shutdown and hung-app timeouts | Gap | Inspect | Advanced | Inspect system |
| 14 | Timer / HPET / boot CPU settings | Related code | Implemented | Advanced | BCD display only. No boot flags are changed. |
| 15 | Visual effects & animation | Related code | Windows | Conditional | ms-settings:easeofaccess-visualeffects |

## 03 GPU & gaming

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 16 | Game Mode | Related code | Windows | Conditional | ms-settings:gaming-gamemode |
| 17 | Game Bar and background recording | Related code | Windows | Conditional | ms-settings:gaming-gamedvr |
| 18 | Hardware-accelerated GPU scheduling | Related code | Inspect | Conditional | Inspect hardware · ms-settings:display-advancedgraphics-default |
| 19 | Fullscreen optimization | Related code | Inspect | Conditional | Inspect hardware · ms-settings:display-advancedgraphics |
| 20 | GPU vendor-specific settings | Related code | Inspect | Advanced | Inspect hardware · ms-settings:display-advanced |
| 21 | Multi-Plane Overlay | Gap | Inspect | Advanced | Inspect hardware · ms-settings:display |
| 22 | Per-app GPU preference | Related code | Inspect | Conditional | Inspect hardware · ms-settings:display-advancedgraphics |
| 23 | Mouse acceleration & input settings | Related code | Windows | Conditional | ms-settings:mousetouchpad |
| 24 | Per-game profile | Related code | Partial | Conditional | One executable name can switch power plans. No per-game multi-setting transaction. |
| 25 | FPS and frame-time monitoring | Related code | Implemented | Low | PresentMon CSV or optional console capture. Includes percentile frame times. |
| 26 | GPU clocks, voltage & fans | Related code | Inspect | Low | Inspect hardware |

## 04 RAM & memory

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 27 | Physical and committed memory | Related code | Implemented | Low | Physical usage and Windows memory counters. |
| 28 | RAM cleaning | Related code | Implemented | Advanced | Manual desktop native action needs the compiled helper and elevation. |
| 29 | Working-set trimming | Related code | Inspect | Advanced | Inspect memory |
| 30 | Standby cache analysis | Related code | Implemented | Low | Standby, committed and cache counters. |
| 31 | Pagefile configuration | Related code | Implemented | Conditional | Read pagefile properties and automatic management status. |
| 32 | Memory compression & leaks | Gap | Partial | Low | Snapshot of compression and paging. No per-process leak classification. |

## 05 Storage & cleanup

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 33 | Temporary file cleanup | Related code | Partial | Conditional | Bounded estimates of top-level files only. No direct deletion. |
| 34 | Recycle Bin | Related code | Inspect | Advanced | Inspect trash · ms-settings:storagesense |
| 35 | Browser cache | Related code | Inspect | Conditional | Browser profile store discovery. No cache deletion. |
| 36 | Browser history, cookies & sessions | Gap | Inspect | Advanced | Only names of known stores are checked. No cookie or password content is read. |
| 37 | Shader cache cleanup | Related code | Inspect | Conditional | Inspect cache · ms-settings:storagerecommendations |
| 38 | Crash dumps & error reports | Related code | Inspect | Conditional | Inspect cache · ms-settings:storagerecommendations |
| 39 | Windows Update leftovers | Related code | Windows | Conditional | ms-settings:storagerecommendations |
| 40 | Old Windows installation | Gap | Windows | Advanced | ms-settings:storagerecommendations |
| 41 | SSD TRIM and HDD optimize | Related code | Inspect | Conditional | Inspect disks · ms-settings:disksandvolumes |
| 42 | Indexing & NTFS timestamps | Gap | Windows | Conditional | ms-settings:search |
| 43 | SMART, disk space & benchmarks | Related code | Partial | Low | Reliability counters and bounded folder scans. No direct throughput test. |

## 06 Network & DNS

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 44 | DNS provider selection | Related code | Inspect | Conditional | Inspect network · ms-settings:network-advancedsettings |
| 45 | DNS flush | Related code | Implemented | Low | Confirmed resolver cache flush on desktop. |
| 46 | Ping and connectivity | Related code | Partial | Low | Four ping attempts and one lookup. Localized output may be unmeasurable. |
| 47 | HOSTS file editor | Gap | Inspect | Conditional | Inspect hosts |
| 48 | Network adapter settings | Gap | Inspect | Conditional | Inspect network · ms-settings:network-advancedsettings |
| 49 | Network throttling & multimedia scheduling | Related code | Inspect | Advanced | Inspect multimedia |
| 50 | Network reset | Related code | Inspect | Advanced | Inspect network · ms-settings:network-status |
| 51 | DNS latency, bandwidth & jitter | Related code | Partial | Low | System resolver and interface counters only. No provider comparison. |

## 07 Services, startup & tasks

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 52 | Service manager | Related code | Implemented | Low | Service state, startup mode and dependencies. |
| 53 | Service changes | Related code | Partial | Advanced | Windows Services console. No service configuration rollback. |
| 54 | Search, print, fax, Xbox & sharing services | Related code | Partial | Advanced | Dependency inventory and manual console access. |
| 55 | Startup manager | Related code | Partial | Conditional | Startup entries, logon tasks and RunOnce names. Changes through Windows. |
| 56 | Startup impact & signatures | Gap | Inspect | Low | Boot events if available. No per-item startup signature attribution. |
| 57 | Scheduled task manager | Related code | Partial | Conditional | Windows Task Scheduler handoff. No task XML snapshot. |
| 58 | Task/service dependency protection | Gap | Partial | Low | Dependencies and OS task classification. No automated service or task changes. |

## 08 Debloating & app management

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 59 | Installed AppX/UWP packages | Gap | Inspect | Low | Inspect apps |
| 60 | Selective app removal | Related code | Inspect | Advanced | Inspect apps · ms-settings:appsfeatures |
| 61 | Provisioned packages | Gap | Inspect | Advanced | Inspect provisioning |
| 62 | Reinstall or re-register apps | Gap | Partial | Conditional | Installed apps and the WinGet catalog. No arbitrary re-registration. |
| 63 | Optional Windows features | Gap | Inspect | Advanced | Inspect features · ms-settings:optionalfeatures |
| 64 | Windows capabilities | Gap | Inspect | Advanced | Inspect capabilities · ms-settings:optionalfeatures |
| 65 | OneDrive management | Gap | Inspect | Advanced | Inspect cloud · ms-settings:appsfeatures |
| 66 | Widgets, Teams, Xbox, Cortana & legacy apps | Related code | Inspect | Advanced | Inspect apps · ms-settings:appsfeatures |

## 09 Privacy, AI & security boundaries

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 67 | Windows telemetry and diagnostics | Related code | Inspect | Conditional | Inspect policies · ms-settings:privacy-feedback |
| 68 | Advertising, activity & location | Related code | Inspect | Conditional | Inspect policies · ms-settings:privacy-location |
| 69 | Clipboard, typing & inking | Related code | Inspect | Conditional | Inspect policies · ms-settings:clipboard |
| 70 | Browser and Office telemetry | Gap | Inspect | Conditional | Inspect policies · ms-settings:privacy-general |
| 71 | Developer tool telemetry | Gap | Inspect | Conditional | Inspect developer |
| 72 | Recall, Click to Do & AI Actions | Related code | Inspect | Conditional | Inspect ai · ms-settings:privacy |
| 73 | Copilot and application AI | Related code | Inspect | Conditional | Inspect ai · ms-settings:appsfeatures |
| 74 | Copilot key remapping | Gap | Windows | Conditional | ms-settings:personalization-textinput-copilot-hardwarekey |
| 75 | Security and update settings | Related code | Partial | Low | Defender, firewall, UAC, SmartScreen value and update service. No protection changes. |

## 10 Windows customization

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 76 | Taskbar controls | Related code | Windows | Conditional | ms-settings:taskbar |
| 77 | Start menu & notifications | Related code | Windows | Conditional | ms-settings:personalization-start |
| 78 | Explorer customization | Related code | Partial | Conditional | Two Explorer preferences with exact rollback. Other shell features remain manual. |
| 79 | Desktop appearance | Related code | Windows | Conditional | ms-settings:personalization |
| 80 | Legacy UI options | Related code | Windows | Conditional | Default apps only. No legacy shell patches. |
| 81 | Accessibility & input preferences | Related code | Windows | Conditional | ms-settings:easeofaccess-keyboard |
| 82 | Regional and time settings | Related code | Windows | Conditional | ms-settings:regionlanguage |
| 83 | Context menu & custom commands | Gap | Partial | Conditional | User-selected EXE shortcut on desktop. No context-menu command registration. |

## 11 Maintenance, repair & utilities

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 84 | SFC and DISM repair | Related code | Partial | Conditional | Named SFC and DISM operations with exit code and Windows log locations. |
| 85 | Component store cleanup | Related code | Partial | Conditional | DISM analysis and separately confirmed component cleanup. No reset-base option. |
| 86 | Performance counter repair | Gap | Inspect | Conditional | Inspect events · ms-settings:troubleshoot |
| 87 | Administrative tool repair | Related code | Inspect | Advanced | Inspect policies · ms-settings:workplace |
| 88 | Event and crash diagnostics | Gap | Implemented | Low | Up to 75 recent system and application errors. |
| 89 | File activity monitor | Gap | Implemented | Low | One folder for 60 seconds. Up to 100 volatile events. |
| 90 | File lock inspection | Gap | Implemented | Low | Requires installed Microsoft-signed File Locksmith. No process termination. |
| 91 | Environment variables | Gap | Inspect | Conditional | Inspect environment |

## 12 Drivers, audio & laptop

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 92 | Driver inventory | Related code | Implemented | Low | PnP signed driver inventory. Signature flag comes from Windows. |
| 93 | Driver backup & installation | Gap | Partial | Advanced | Export third-party driver packages. Installation through Windows Update. |
| 94 | GPU driver cleanup | Gap | Inspect | Advanced | Inspect drivers · ms-settings:windowsupdate |
| 95 | Audio configuration | Related code | Inspect | Conditional | Inspect audio · ms-settings:sound |
| 96 | Audio latency diagnostics | Gap | Inspect | Low | Inspect events · ms-settings:troubleshoot |
| 97 | Battery health & energy reports | Related code | Partial | Low | Battery inventory and HTML report. SleepStudy remains open. |
| 98 | Hibernation & standby | Related code | Inspect | Conditional | Inspect sleep · ms-settings:powersleep |
| 99 | USB selective suspend | Related code | Inspect | Conditional | Inspect usb · ms-settings:usb |

## 13 Software, deployment & automation

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 100 | Software manager | Related code | Partial | Conditional | Catalog ID restriction. Independent per-installer publisher checking remains open. |
| 101 | Configuration profiles | Gap | Partial | Conditional | Only version 1 profiles containing known Explorer preference IDs. |
| 102 | Unattended Windows setup | Gap | Partial | Advanced | Locale-only x64 OOBE XML. VM validation is pending. |
| 103 | Custom installation media | Gap | Partial | Advanced | Read-only DISM image metadata. No image building. |
| 104 | Scheduled maintenance | Gap | Partial | Conditional | Session-only checks. No persisted task, idle gate or AC check. |
| 105 | Adaptive optimization | Related code | Implemented | Conditional | Threshold suggestions for CPU, RAM and storage. No automated application. |
| 106 | Optimization reports | Gap | Partial | Low | JSON snapshot and CSV preference events. Other operations have separate logs. |

## 14 Backup, verification & benchmarking

| ID | Feature | Before | Delivery | Risk | Current scope and remaining work |
| ---: | --- | --- | --- | --- | --- |
| 107 | Original-state backup | Related code | Partial | Low | Original DWORD type, value and absence. No service or task backups. |
| 108 | Individual and batch rollback | Related code | Partial | Conditional | One preference or a batch. Separate plan restoration. |
| 109 | System restore point | Related code | Implemented | Conditional | Requires System Protection and elevation. Windows frequency rules apply. |
| 110 | Compatibility and conflict checks | Related code | Partial | Low | Fixed compatibility gates for Explorer operations only. |
| 111 | Benchmark suite | Related code | Partial | Low | Five timed resource samples per run and separate frame analysis. No standardized workload runner. |
| 112 | Audit and recovery | Related code | Partial | Low | SQLite preference events, crash-state review and manual rollback. |
