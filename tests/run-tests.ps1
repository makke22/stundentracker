# Führt tests/test.html in Edge (headless) aus und gibt das Ergebnis aus.
# Aufruf:  powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$page = Join-Path $PSScriptRoot 'test.html'
$url = 'file:///' + ((Resolve-Path $page).Path -replace '\\', '/')
$prof = Join-Path $env:TEMP 'stundentracker-test-profile'
$out = Join-Path $env:TEMP 'stundentracker-test-dom.txt'
Start-Process -FilePath $edge -Wait -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError (Join-Path $env:TEMP 'stundentracker-test-err.txt') `
  -ArgumentList '--headless=new', '--disable-gpu', '--no-first-run', "--user-data-dir=$prof", '--virtual-time-budget=3000', '--dump-dom', $url
$text = Get-Content $out -Raw -Encoding UTF8
if ($text -match '(?s)<pre id="out">(.*?)</pre>') {
  [System.Net.WebUtility]::HtmlDecode($Matches[1])
  if ($Matches[1] -match 'FAIL') { exit 1 }
} else {
  'Keine Testausgabe gefunden.'
  exit 2
}
