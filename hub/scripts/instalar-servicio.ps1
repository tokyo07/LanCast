<#
  Deja el Hub Local corriendo de forma permanente en un equipo Windows:
  arranca con el equipo (sin necesidad de iniciar sesion), corre como SYSTEM,
  se reinicia solo si se cae y deja registro en hub\logs\hub.log.

  Usa el Programador de Tareas (sin software de terceros). Hay que ejecutarlo
  UNA vez, desde un PowerShell abierto "como administrador", en el equipo host:

    powershell -ExecutionPolicy Bypass -File .\scripts\instalar-servicio.ps1

  Parametros opcionales:
    -Puerto 4173          puerto del Hub (por defecto 4173)
    -NodeExe <ruta>       ruta de node.exe (por defecto, el que este en el PATH)
    -Desinstalar          quita la tarea (no borra datos ni reglas de firewall)

  No activa NODE_ENV=production a proposito: el Hub sirve HTTP plano en la LAN
  y con production la cookie "secure" no se guardaria (ver hub/README.md).
#>
param(
  [int]$Puerto = 4173,
  [string]$NodeExe,
  [switch]$Desinstalar
)

$ErrorActionPreference = 'Stop'
$NombreTarea = 'LanCast-Hub'

$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) { throw 'Ejecutar este script desde un PowerShell abierto como administrador.' }

if ($Desinstalar) {
  Stop-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $NombreTarea -Confirm:$false -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -like '*src\server.js*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Host "Tarea '$NombreTarea' eliminada."
  return
}

$hubDir = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $hubDir 'src\server.js'))) { throw "No encuentro src\server.js en $hubDir" }

if (-not $NodeExe) { $NodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue).Source }
if (-not $NodeExe -or -not (Test-Path $NodeExe)) {
  throw 'No encuentro node.exe. Instala Node.js LTS en el equipo o pasa -NodeExe <ruta>.'
}

# Dependencias (primera vez)
if (-not (Test-Path (Join-Path $hubDir 'node_modules'))) {
  $npm = Join-Path (Split-Path $NodeExe) 'npm.cmd'
  Push-Location $hubDir
  try { & $npm install --omit=dev; if ($LASTEXITCODE -ne 0) { throw 'npm install fallo' } } finally { Pop-Location }
}

# Primer administrador: el Hub no tiene registro publico
$usuarios = Join-Path $hubDir 'data\users.json'
if (-not (Test-Path $usuarios)) {
  Write-Warning "No hay usuarios. Antes de usar el panel ejecuta:  cd `"$hubDir`"; npm run crear-admin"
}

# Script de arranque (fija puerto, directorio y log)
$logs = Join-Path $hubDir 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$lanzador = Join-Path $hubDir 'scripts\hub-servicio.cmd'
@"
@echo off
cd /d "$hubDir"
set PORT=$Puerto
"$NodeExe" src\server.js >> "$logs\hub.log" 2>&1
"@ | Set-Content -Path $lanzador -Encoding ascii

# Tarea: al arrancar el equipo, como SYSTEM, con reinicio automatico
$accion = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$lanzador`"" -WorkingDirectory $hubDir
$disparo = New-ScheduledTaskTrigger -AtStartup
$cuenta = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparo -Principal $cuenta `
  -Settings $ajustes -Description 'Hub Local de LanCast' -Force | Out-Null

# Firewall: panel/API/WebSocket (TCP) y descubrimiento mDNS (UDP 5353), solo redes Dominio y Privada
Get-NetFirewallRule -DisplayName 'LanCast Hub*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName "LanCast Hub TCP $Puerto" -Direction Inbound -Protocol TCP `
  -LocalPort $Puerto -Action Allow -Profile Domain,Private | Out-Null
New-NetFirewallRule -DisplayName 'LanCast Hub mDNS' -Direction Inbound -Protocol UDP `
  -LocalPort 5353 -Action Allow -Profile Domain,Private | Out-Null

Start-ScheduledTask -TaskName $NombreTarea
Start-Sleep -Seconds 6

try {
  $r = Invoke-WebRequest -Uri "http://localhost:$Puerto/" -UseBasicParsing -TimeoutSec 10
  Write-Host "OK: el Hub responde en http://localhost:$Puerto (HTTP $($r.StatusCode))."
} catch {
  Write-Warning "El Hub no respondio todavia. Revisa $logs\hub.log"
}
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127|169\.254)\.' } | Select-Object -First 1).IPAddress
Write-Host "Panel en la LAN: http://${ip}:$Puerto  |  Tarea: $NombreTarea  |  Log: $logs\hub.log"
Write-Host "Si los respaldos usan otra tarea (hub/README.md), siguen funcionando igual."
