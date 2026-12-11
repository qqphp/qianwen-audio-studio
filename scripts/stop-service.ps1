param([ValidateRange(1024, 65535)][int]$Port = 3001)
& (Join-Path $PSScriptRoot 'service.ps1') -Action Stop -Port $Port
exit $LASTEXITCODE
