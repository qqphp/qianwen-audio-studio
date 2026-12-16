param(
    [Parameter(Mandatory = $true)][ValidateSet('Start', 'Stop')][string]$Action,
    [ValidateRange(1024, 65535)][int]$Port = 3001,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$entryPath = Join-Path $projectRoot 'server\index.js'
$dataPath = Join-Path $projectRoot 'data'
$statePath = Join-Path $dataPath "service-$Port.json"
$serviceUrl = "http://127.0.0.1:$Port"
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Open-ServiceBrowser {
    try { Start-Process $serviceUrl } catch { Write-Warning "Could not open a browser. Open $serviceUrl manually." }
}

function Get-ProjectService {
    try {
        $health = Invoke-RestMethod -Uri "$serviceUrl/api/health" -TimeoutSec 2
        if ($health.app -ne 'qianwen-audio-studio' -or $health.root -ne $projectRoot) { return $null }
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($health.pid)"
        $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
            Where-Object { $_.OwningProcess -eq $health.pid }
        if ($processInfo.Name -eq 'node.exe' -and $listener) { return $processInfo }
    } catch { }
    return $null
}

function Get-RecordedService {
    if (!(Test-Path -LiteralPath $statePath)) { return $null }
    try {
        $record = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
        if ($record.root -ne $projectRoot) { return $null }
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($record.pid)"
        if ($processInfo -and $processInfo.Name -eq 'node.exe' -and
            $processInfo.CreationDate.ToUniversalTime().ToString('o') -eq $record.created -and
            $processInfo.CommandLine.Contains($entryPath)) { return $processInfo }
    } catch { }
    return $null
}

# Serialize launches/stops for this checkout, including different ports.
$hasher = [System.Security.Cryptography.SHA256]::Create()
$hash = [BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($projectRoot.ToLowerInvariant()))).Replace('-', '')
$hasher.Dispose()
$mutex = New-Object System.Threading.Mutex($false, "Local\QianwenAudioStudio-$hash")
$locked = $false
$exitCode = 0
$launchedProcess = $null
try {
    try { $locked = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another start/stop operation is in progress. Please retry shortly.' }

    $existing = Get-ProjectService
    if ($Action -eq 'Stop') {
        if (!$existing) { $existing = Get-RecordedService }
        if (!$existing) {
            Write-Host "No managed service for this project is running on port $Port."
        } else {
            # Never kill by port or process name alone: identity was verified above.
            Stop-Process -Id $existing.ProcessId -ErrorAction Stop
            Wait-Process -Id $existing.ProcessId -Timeout 15 -ErrorAction SilentlyContinue
            if (Get-Process -Id $existing.ProcessId -ErrorAction SilentlyContinue) { throw 'Service did not stop within 15 seconds.' }
            if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
            Write-Host "Stopped Qianwen Audio Studio (PID $($existing.ProcessId))."
        }
    } elseif ($existing) {
        Write-Host "Qianwen Audio Studio is already running: $serviceUrl"
        if ($OpenBrowser) { Open-ServiceBrowser }
    } else {
        $recorded = Get-RecordedService
        if ($recorded) { throw "The recorded service is alive but not ready (PID $($recorded.ProcessId)). Check data/service-$Port.stderr.log or stop it first." }
        $occupied = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($occupied) { throw "Port $Port is occupied by an unrecognized service. It was not stopped. Choose another port with -Port." }

        $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
        $nodePath = (& $nodePath -p 'process.execPath').Trim()
        $nodeVersion = (& $nodePath --version).TrimStart('v').Split('.')[0]
        if ([int]$nodeVersion -lt 24) { throw 'Node.js 24 or newer is required.' }
        $npmCommand = Get-Command npm.cmd, npm.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (!$npmCommand) { throw 'npm was not found. Install Node.js 24 or newer with npm, then retry.' }
        $npmPath = $npmCommand.Source
        Push-Location $projectRoot
        try {
            if (!(Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules'))) {
                & $npmPath ci
                if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
            }
            # Build every time to serve the current source, not an outdated dist.
            & $npmPath run build
            if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
        } finally { Pop-Location }

        New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
        $previousPort = $env:PORT
        try {
            $env:PORT = [string]$Port
            $launchedProcess = Start-Process -FilePath $nodePath -ArgumentList ('"' + $entryPath + '"') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dataPath "service-$Port.stdout.log") -RedirectStandardError (Join-Path $dataPath "service-$Port.stderr.log")
        } finally { $env:PORT = $previousPort }
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($launchedProcess.Id)"
        if (!$processInfo) { throw 'Service exited immediately. Check the stderr log.' }
        $record = @{ pid = $launchedProcess.Id; created = $processInfo.CreationDate.ToUniversalTime().ToString('o'); root = $projectRoot; port = $Port }
        [IO.File]::WriteAllText($statePath, ($record | ConvertTo-Json), $utf8)

        $ready = $false
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if ($launchedProcess.HasExited) { throw 'Service exited during startup. Check the stderr log.' }
            $running = Get-ProjectService
            if ($running -and $running.ProcessId -eq $launchedProcess.Id) { $ready = $true; break }
            Start-Sleep -Milliseconds 300
        }
        if (!$ready) { throw 'Service failed its readiness check. Check the stderr log.' }
        Write-Host "Started Qianwen Audio Studio: $serviceUrl (PID $($launchedProcess.Id))"
        if ($OpenBrowser) { Open-ServiceBrowser }
    }
} catch {
    $exitCode = 1
    Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
    if ($launchedProcess -and !$launchedProcess.HasExited) {
        Stop-Process -Id $launchedProcess.Id -ErrorAction SilentlyContinue
    }
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
exit $exitCode
