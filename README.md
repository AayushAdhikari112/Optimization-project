# OptiCore

## UI development

The web preview and main Electron dashboard share [dashboard.html](ui/dashboard.html)
and [dashboard-v5.css](ui/dashboard-v5.css). Register a new section fragment once
in [sections.js](ui/modules/js/sections.js). Keep markup in `ui/modules/html`,
behavior in `ui/modules/js`, and styles in `ui/modules/css`. Shared sidebar and
tab behavior lives in [navigation.js](ui/modules/js/navigation.js). The standalone
installer has its own [responsive layout](ui/src/renderer/responsive.css).

Run `npm run test:layout` from `ui` to build the installer and check the
dashboard, login and installer in an isolated Electron window. The check uses
fixtures, blocks external HTTP requests and tests five viewport sizes. It
reports duplicate IDs, horizontal overflow, button clipping and overlapping
controls. Tables can scroll inside their own containers. Set `LAYOUT_SHOTS=1`
to save selected screenshots under `ui/dist` for visual review.

## Extreme Gaming

Open Extreme Gaming in the sidebar or visit `/#gaming` in the web preview.
Choose a running game and a preset. Save a preferred profile by executable
name if desired. Auto-selection recognizes common game names while this page
is open. It never starts a session without desktop confirmation.

| Preset | Temporary actions |
| --- | --- |
| Balanced | Keep the system and display awake |
| Gaming | Balanced plus the installed High performance plan |
| Extreme | Gaming plus Above Normal game priority and opt-in Below Normal app priorities |
| Esports | Extreme with the current power plan |
| Custom | Select any combination of the four actions |

Only Normal priority processes are eligible. Choose specific background
processes each time. The desktop app checks the process ID, name and start
time and leaves external priority and power changes in place. Stop manually
or exit the game to restore. The engine checks approximately every eight
seconds. Temperature telemetry can be cached for 30 seconds or unavailable.
AC power is required. The 90 °C CPU and 85 °C GPU cutoffs are profile
policies, independent of the manufacturer's thermal protection.

The desktop app permits one instance to own the encrypted recovery record.
After a full crash, reopen OptiCore to retry restoration. Keep the app open
until Stop & restore finishes. Use Retry restore if a change remains pending.

The Review tab contains 141 reference items plus 20 optional experimental
items. No registry, service, security, driver or anti-cheat changes are made
by the session engine. Compare matched PresentMon CSV captures in Benchmark
or configure PresentMon Console through `OPTICORE_PRESENTMON` for live capture.
Reports stay in the current window. Missing metrics display a dash.

## Change Center

[Specification coverage](docs/COVERAGE.md) · [Delivery roadmap](docs/ROADMAP.md)

The Change Center indexes 112 requirements. Filter by area or risk to find a
read-only inspection, a supported tool or a Windows Settings link. Availability
depends on Windows build, hardware and permissions. A listed feature does not
necessarily have an automatic operation.

Open **Preferences** to import or create a selection and preview exact changes.
Only the desktop app can apply supported per-user Explorer preferences. The
preview expires after two minutes. **History & undo** shows preference events,
including interrupted writes, and supports rollback and local exports.
The journal is stored in `%LOCALAPPDATA%\OptiCore\preferences.sqlite`.
Each action restores its original value or original absence. A conflicting
external change requires manual review.

Use Node 22.13 or later with built-in SQLite available. Run `npm run dev` in
the UI directory for the desktop client. The web preview restricts writes
to Windows. Restart existing servers when upgrading the backend.

## Utility Center

Run `npm run web` from `ui` to start the local dashboard. The default port is
4317. Set `$env:PORT = '4318'` in PowerShell to use another port. Restart
the server after changing the backend. For Electron, run `npm run dev`.

Open **Utility Center** from the sidebar. The web server binds to loopback.
Use a normal Windows account for everyday monitoring. Repairs and creating
Windows restore points require elevation. Avoid running an elevated service
when it is not needed.

- **PC Doctor** scores CPU, memory and system drive utilization using the
  thresholds shown in the panel. An incomplete reading has no score.
- **Processes** displays a searchable, sortable inventory with parent PIDs.
  **Startup** lists registered commands and opens Windows Startup Apps for changes.
- **History** is opt-in and keeps up to seven days of local samples while the dashboard
  is running. Browser storage is separate for each port and Electron.
  **Benchmark** reports median and median absolute deviation across five readings for each of two runs. Keep the workload
  consistent and the panel open. Results describe resource use, not causation.
- **Storage** ranks files and folders within one personal folder without
  deleting files. A scan stops at 25,000 entries or approximately 20 seconds.
  Redirected folders and inaccessible paths may be unavailable.
- **Software** uses the WinGet source and the bundled catalog. Package actions
  require confirmation. Source or installer agreements requiring interaction
  may need to be handled separately in WinGet.
- **Gaming** accepts a PresentMon CSV up to 24 MB. For optional direct capture,
  install PresentMon Console and set `OPTICORE_PRESENTMON` to its absolute
  executable path before launching OptiCore. The recorder also detects
  `PresentMon.exe` on PATH. No recorder is bundled.
- **Repair** offers SFC verification and repair, and DISM image scanning and
  restoration. Check the command output for the result.
- **Power profiles** monitors one application name while the service runs.
  A manual Windows plan change overrides the rule during an active session.
  Stop the rule before shutting down. Reopen this panel after a restart to
  resume monitoring. Plan changes are journaled in
  `%USERPROFILE%\AppData\Local\OptiCore\plans.json`.
- **Recovery** can undo the latest matching power plan change. Windows restore
  points require System Protection and remain subject to Windows frequency
  limits. They are separate from the power plan journal. Package operations,
  file deletions and system repairs have no general one-click undo.

Run `node scripts/build.mjs` and `node --test tests/*.test.cjs tests/*.test.js`
from `ui` to build and test. Automated tests use temporary files and simulated
power plans. They do not install applications or repair Windows.

## RAM Memory Optimization

The RAM Analysis screen polls Windows memory counters only while that screen is visible. The native service uses `GlobalMemoryStatusEx` and `GetPerformanceInfo` for physical and commit totals, and queries `SystemMemoryListInformation` for free, modified, and standby page counts. If that query is unavailable, it falls back to Windows Performance Data Helper memory counters.

Memory cleaning requires an elevated process. The default action enables and verifies the required token privileges, flushes the modified page list, empties system working sets, then purges only low-priority standby pages. Aggressive mode is opt-in; it purges the full standby list and calls `SetSystemFileCacheSize` to reset cache limits. This may cause brief slowdowns while applications reload data. Windows may deny individual operations; each result is reported and later operations stop after the first hard failure. Working-set trimming can cause apps to reload memory pages. No processes are terminated.

The native CLI is built by the root Makefile and packaged as an Electron extra resource. Build the C target before packaging the Windows app. Automatic purging is disabled. The RAM screen requires explicit consent for manual troubleshooting. Clean attempts are recorded in the app's user-data `memory-optimization.log`.

Run the helper tests from `ui` with `npm test`.
