param(
  [Parameter(Mandatory = $true)][string]$InstallDir,
  [Parameter(Mandatory = $true)][string]$ConfigPath,
  [Parameter(Mandatory = $true)][string]$NodeExe,
  [string]$TaskName = 'MissionReplay',
  [string]$ServiceAccount = 'SYSTEM'
)

# Registers a startup scheduled task for the 0.3 Node service.
# Run in an elevated PowerShell prompt. Prefer your centre's standard service manager if one exists.
$ErrorActionPreference = 'Stop'

if (-not (Test-Path (Join-Path $InstallDir 'dist-server\index.js'))) {
  throw "dist-server\\index.js not found under $InstallDir"
}
if (-not (Test-Path $NodeExe)) { throw "Node executable not found: $NodeExe" }
if (-not (Test-Path $ConfigPath)) { throw "Config file not found: $ConfigPath" }

[Environment]::SetEnvironmentVariable('APP_CONFIG', (Resolve-Path $ConfigPath).Path, 'Machine')
[Environment]::SetEnvironmentVariable('NODE_ENV', 'production', 'Machine')

$action = New-ScheduledTaskAction -Execute $NodeExe -Argument 'dist-server\index.js' -WorkingDirectory $InstallDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 0)
$principal = New-ScheduledTaskPrincipal -UserId $ServiceAccount -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Mission Replay 0.3 evaluation system' -Force
Write-Host "Registered scheduled task '$TaskName'. Start it with: Start-ScheduledTask -TaskName '$TaskName'"
Write-Host 'Remember to run: node dist-server\index.js migrate before first start.'
