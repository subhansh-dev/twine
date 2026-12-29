param([switch]$PromptKey, [int]$Port = 8740)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
$oldKey = $env:GEMINI_API_KEY
try {
    if (!(Test-Path .venv/Scripts/python.exe)) {
        python -m venv .venv
        if ($LASTEXITCODE) { throw 'Python virtual environment failed' }
    }
    .venv/Scripts/python.exe -m pip install --quiet -r requirements.txt
    if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    if (!(Test-Path node_modules/.bin/vite.cmd)) {
        npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'Frontend install failed' }
    }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Build failed' }
    if ($PromptKey -or !($env:GEMINI_API_KEY -or $env:GOOGLE_API_KEY)) {
        $protected = Read-Host 'Google API key for this run' -AsSecureString
        $env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new('', $protected).Password
    }
    .venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port $Port --no-access-log
} finally {
    $env:GEMINI_API_KEY = $oldKey
    Pop-Location
}
