param([string]$Dir)
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
try {
  foreach ($f in Get-ChildItem $Dir -Filter 'bericht-*.xlsx') {
    "=== $($f.Name)"
    try {
      $wb = $xl.Workbooks.Open($f.FullName, 0, $true)
      "Geöffnet als: $($wb.Name)"
      foreach ($ws in $wb.Worksheets) {
        $charts = $ws.ChartObjects()
        "  Blatt '$($ws.Name)': benutzt $($ws.UsedRange.Address()), Diagramme: $($charts.Count)"
        for ($i = 1; $i -le $charts.Count; $i++) {
          $ch = $charts.Item($i).Chart
          $t = if ($ch.HasTitle) { $ch.ChartTitle.Text } else { '-' }
          "    [$i] Typ $($ch.ChartType), Titel '$t', Reihen $($ch.SeriesCollection().Count), Punkte Reihe1 $($ch.SeriesCollection(1).Points().Count)"
          $png = Join-Path $Dir ("$($f.BaseName)-chart$i.png")
          [void]$ch.Export($png)
        }
      }
      $ov = $wb.Worksheets.Item(1)
      "  Gesamt-Zelle B12: '$($ov.Range('B12').Text)'"
      $e = $wb.Worksheets.Item(2)
      "  Einträge A2..I2: " + ((1..9 | ForEach-Object { $e.Cells.Item(2, $_).Text }) -join ' | ')
      $last = $e.UsedRange.Rows.Count
      "  Summenzeile: " + ((1..9 | ForEach-Object { $e.Cells.Item($last, $_).Text }) -join ' | ')
      $pdf = Join-Path $Dir ("$($f.BaseName).pdf")
      $wb.ExportAsFixedFormat(0, $pdf)
      $wb.Close($false)
    } catch { "FEHLER: $($_.Exception.Message)" }
  }
} finally { $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }
