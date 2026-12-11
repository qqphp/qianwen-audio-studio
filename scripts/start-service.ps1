param([ValidateRange(1024, 65535)][int]$Port = 3001, [switch]$OpenBrowser)
& (Join-Path $PSScriptRoot 'service.ps1') -Action Start -Port $Port -OpenBrowser:$OpenBrowser
exit $LASTEXITCODE
