// Replaces the running portable exe with a verified new one. A hidden PowerShell helper waits until this app (and the
// portable launcher that holds the exe open) has exited, keeps the old file as <exe>.old, moves the new file into
// place and starts it. The new version then has to report itself healthy (updater/healthy-<version>, written by
// desktop/main.js once its first window has loaded). If it does not within the health time (90 s), or exits without
// reporting, the helper stops it, puts the previous exe back, starts that one and leaves updater/failed-<version>, so
// the old version tells the user and does not offer the same update again.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const log = require('./log');

const SCRIPT = String.raw`param([Parameter(Mandatory = $true)][string]$Config)
$ErrorActionPreference = 'Stop'
$WorkDir = Split-Path -Parent $Config
try { Set-Content -LiteralPath (Join-Path $WorkDir 'started.flag') -Value ([string]$PID) -Encoding ASCII } catch {}
$cfg = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$WaitPids = [string]$cfg.waitPids
$Target = [string]$cfg.target
$NewFile = [string]$cfg.newFile
$Log = [string]$cfg.log
$Version = [string]$cfg.version
$HealthSeconds = [int]$cfg.healthSeconds
if ($HealthSeconds -lt 5) { $HealthSeconds = 90 }
$old = $Target + '.old'
$healthy = Join-Path $WorkDir ('healthy-' + $Version)
$failedMark = Join-Path $WorkDir ('failed-' + $Version)
function Note([string]$m) {
  if ($Log) { try { Add-Content -LiteralPath $Log -Value ('[' + (Get-Date).ToString('o') + '] SWAP ' + $m) -Encoding UTF8 } catch {} }
}
# Puts the previous exe back when the target is missing. Retries: antivirus may hold a just-renamed file for a moment.
# Never deletes anything. -> $true when the target exists afterwards.
function Restore-Old {
  for ($k = 0; $k -lt 20; $k++) {
    if (Test-Path -LiteralPath $Target) { return $true }
    if (-not (Test-Path -LiteralPath $old)) { return $false }
    try { Move-Item -LiteralPath $old -Destination $Target -Force; Note 'rolled back to the previous version'; return $true }
    catch { Note ('rollback attempt failed: ' + $_); Start-Sleep -Milliseconds 500 }
  }
  return (Test-Path -LiteralPath $Target)
}
# Stops every process started from the target (the portable launcher) together with its children (the unpacked app).
function Stop-Target {
  try {
    Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $Target } | ForEach-Object {
      try { & taskkill.exe /F /T /PID $_.ProcessId | Out-Null } catch {}
    }
  } catch {}
}
function Start-Target { try { Start-Process -FilePath $Target -WorkingDirectory (Split-Path -Parent $Target) | Out-Null } catch { Note ('could not start: ' + $_) } }
try {
  Note ('waiting for ' + $WaitPids + ' to exit')
  foreach ($p in ($WaitPids -split ',')) {
    if ($p -match '^\d+$') { try { Wait-Process -Id ([int]$p) -Timeout 90 -ErrorAction Stop } catch {} }
  }
  if (-not (Test-Path -LiteralPath $NewFile)) { Note 'no new file to install; nothing changed'; exit 0 }
  if (Test-Path -LiteralPath $healthy) { try { Remove-Item -LiteralPath $healthy -Force } catch {} }
  # A backup left over from an earlier update: remove it only while the current exe is in place.
  if ((Test-Path -LiteralPath $old) -and (Test-Path -LiteralPath $Target)) { try { Remove-Item -LiteralPath $old -Force } catch { Note ('old backup kept: ' + $_) } }
  Note 'replacing'
  $swapped = $false
  for ($i = 0; $i -lt 60 -and -not $swapped; $i++) {
    try {
      if (-not (Test-Path -LiteralPath $Target)) {
        if (-not (Restore-Old)) { Start-Sleep -Milliseconds 500; continue }
      }
      if (Test-Path -LiteralPath $old) {
        # Both exist only when a backup could not be removed above; the target is in place, so the backup may go.
        Remove-Item -LiteralPath $old -Force
      }
      Move-Item -LiteralPath $Target -Destination $old -Force
      try {
        Move-Item -LiteralPath $NewFile -Destination $Target -Force
        $swapped = $true
      } catch {
        Note ('could not move the new file into place: ' + $_)
        Restore-Old | Out-Null
        throw
      }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $swapped) {
    Note 'the exe stayed locked; keeping the current version'
    Restore-Old | Out-Null
    try { Remove-Item -LiteralPath $NewFile -Force } catch {}
    Start-Target
    exit 0
  }
  Note ('replaced ' + $Target + ' (previous version kept as ' + $old + ')')
  $proc = Start-Process -FilePath $Target -WorkingDirectory (Split-Path -Parent $Target) -PassThru
  $deadline = (Get-Date).AddSeconds($HealthSeconds)
  $ok = $false
  while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $healthy) { $ok = $true; break }
    if ($proc.HasExited) { Start-Sleep -Seconds 2; $ok = Test-Path -LiteralPath $healthy; break }
    Start-Sleep -Milliseconds 400
  }
  if ($ok) {
    Note ('healthy: version ' + $Version + ' started')
    Note 'relaunched'
    try { Remove-Item -LiteralPath $healthy -Force } catch {}
  } else {
    Note ('version ' + $Version + ' did not start correctly within ' + $HealthSeconds + ' s; restoring the previous one')
    Stop-Target
    Start-Sleep -Seconds 1
    for ($k = 0; $k -lt 20 -and (Test-Path -LiteralPath $Target); $k++) {
      try { Move-Item -LiteralPath $Target -Destination ($Target + '.failed') -Force } catch { Start-Sleep -Milliseconds 500 }
    }
    if (Restore-Old) {
      try { Set-Content -LiteralPath $failedMark -Value $Version -Encoding ASCII } catch {}
      Start-Target
      Note 'previous version restarted'
    } else { Note 'rollback failed: the previous version could not be put back' }
  }
} catch {
  Note ('error: ' + $_)
  if (Restore-Old) { Start-Target }
}
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// -> Promise<boolean>: true once the helper has really started (it writes started.flag first). The caller quits the
// app right after. The helper is started through "cmd /c start /b": PowerShell spawned straight into a new detached
// console exits at once on some systems, while one started by cmd inside cmd's (hidden) console keeps running after
// cmd and this app have exited. No path is put on the command line: cmd expands %NAME% even inside quotes, so a
// user-data folder containing "%USERNAME%" would be rewritten. The folder travels in the LAWHA_SWAP_DIR variable
// (cmd expands it once and never re-expands its value) and every other path in swap.json.
async function start({ target, newFile, waitPids, workDir, logFile, version, healthSeconds, flagTimeoutMs = 10000 }) {
  const flag = path.join(workDir, 'started.flag');
  try {
    fs.mkdirSync(workDir, { recursive: true });
    try { fs.unlinkSync(flag); } catch (_) { /* none */ }
    // UTF-8 with BOM so Windows PowerShell 5.1 reads non-ASCII text correctly.
    fs.writeFileSync(path.join(workDir, 'swap.ps1'), '\ufeff' + SCRIPT.replace(/\r?\n/g, '\r\n'), 'utf8');
    fs.writeFileSync(path.join(workDir, 'swap.json'), JSON.stringify({
      waitPids: waitPids.filter(Boolean).join(','), target, newFile, log: logFile || '', version: String(version || ''), healthSeconds: healthSeconds || 90
    }), 'utf8');
    const sys = process.env.SystemRoot || 'C:\\Windows';
    const cmd = path.join(sys, 'System32', 'cmd.exe');
    const line = 'start "" /b "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "%LAWHA_SWAP_DIR%\\swap.ps1" -Config "%LAWHA_SWAP_DIR%\\swap.json"';
    const child = spawn(fs.existsSync(cmd) ? cmd : 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
      detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
      env: { ...process.env, SystemRoot: sys, LAWHA_SWAP_DIR: workDir }
    });
    let spawnError = null;
    child.on('error', (err) => { spawnError = err; log.error('swap helper failed to start', err); });
    child.unref();
    const t0 = Date.now();
    while (Date.now() - t0 < flagTimeoutMs && !spawnError) {
      if (fs.existsSync(flag)) {
        log.info('swap helper started', { target, newFile, waitPids, version, ms: Date.now() - t0 });
        return true;
      }
      await sleep(100);
    }
    log.error('swap helper did not start', spawnError ? String(spawnError.message) : `no started.flag after ${flagTimeoutMs} ms`);
    return false;
  } catch (err) {
    log.error('swap helper', err);
    return false;
  }
}

// The new version's side of the health handshake. Called once its first window has loaded (or it handed its start
// over to a running instance): writes updater/healthy-<version> when an update to this version is in progress.
function reportHealthy(workDir, version) {
  try {
    const expect = path.join(workDir, 'expect.json');
    const e = JSON.parse(fs.readFileSync(expect, 'utf8'));
    if (!e || e.version !== version) return false;
    fs.writeFileSync(path.join(workDir, 'healthy-' + version), String(Date.now()));
    fs.unlinkSync(expect);
    log.info('update health reported', version);
    return true;
  } catch (_) { return false; }
}
// Before quitting for the swap: which version must report healthy.
function expect(workDir, version, from) {
  fs.mkdirSync(workDir, { recursive: true });
  fs.writeFileSync(path.join(workDir, 'expect.json'), JSON.stringify({ version, from, at: Date.now() }));
}
// At start: an update that was rolled back. -> the failed version, or null. The marker is removed.
function takeFailed(workDir) {
  try {
    const f = fs.readdirSync(workDir).find((n) => /^failed-\d+\.\d+\.\d+$/.test(n));
    if (!f) return null;
    fs.unlinkSync(path.join(workDir, f));
    return f.slice('failed-'.length);
  } catch (_) { return null; }
}

module.exports = { start, reportHealthy, expect, takeFailed, SCRIPT };
