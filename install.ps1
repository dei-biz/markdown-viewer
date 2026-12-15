# Instalador de Markdown Viewer para Chrome (Windows)
# Uso:  irm https://raw.githubusercontent.com/dei-biz/markdown-viewer/main/install.ps1 | iex
#
# Descarga la última release, la descomprime en %LOCALAPPDATA%\MarkdownViewer
# y abre chrome://extensions para que cargues la carpeta (Chrome no permite
# instalar extensiones fuera de la Chrome Web Store sin ese paso manual).

$ErrorActionPreference = 'Stop'
$repo = 'dei-biz/markdown-viewer'
$dest = Join-Path $env:LOCALAPPDATA 'MarkdownViewer'
$zip = Join-Path $env:TEMP 'markdown-viewer.zip'

Write-Host "Descargando la última versión de $repo..." -ForegroundColor Cyan
$release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'markdown-viewer-installer' }
$asset = $release.assets | Where-Object { $_.name -eq 'markdown-viewer.zip' } | Select-Object -First 1
if (-not $asset) { throw 'No se encontró markdown-viewer.zip en la última release.' }
Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing

if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
Expand-Archive $zip -DestinationPath $dest -Force
Remove-Item $zip -Force

Set-Clipboard -Value $dest
Write-Host ""
Write-Host "Markdown Viewer $($release.tag_name) instalado en:" -ForegroundColor Green
Write-Host "  $dest  (ruta copiada al portapapeles)"
Write-Host ""
Write-Host "Si es la primera vez:" -ForegroundColor Yellow
Write-Host "  1. Activa 'Modo de desarrollador' (arriba a la derecha) en chrome://extensions"
Write-Host "  2. Pulsa 'Cargar extensión sin empaquetar' y pega la ruta"
Write-Host "  3. En 'Detalles' de la extensión, activa 'Permitir el acceso a URLs de archivo'"
Write-Host ""
Write-Host "Si ya la tenías cargada, pulsa el botón de recargar en su tarjeta."

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chrome) { Start-Process $chrome 'chrome://extensions' }
