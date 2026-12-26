# Lists the structure of the Candela database on the shop PC: databases, tables, row counts and column names.
# Read-only: it runs SELECT on SQL Server's own catalog views and nothing else. It never reads the rows of a table,
# so no customer, sale or price is in the report. Run it by double-clicking candela-check.cmd.
param(
  [string]$Server = 'localhost',
  [string]$Report = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'candela-report.txt')
)
$ErrorActionPreference = 'Stop'

function Get-Rows([string]$Database, [string]$Sql) {
  $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
  $builder['Data Source'] = $Server
  $builder['Initial Catalog'] = $Database
  $builder['Integrated Security'] = $true
  $builder['Connect Timeout'] = 10
  $builder['Application Name'] = 'candela-check (read-only)'
  $connection = New-Object System.Data.SqlClient.SqlConnection $builder.ConnectionString
  try {
    $connection.Open()
    $command = $connection.CreateCommand()
    # Give up rather than wait behind the till's own work.
    $command.CommandText = "SET LOCK_TIMEOUT 3000; $Sql"
    $command.CommandTimeout = 30
    $table = New-Object System.Data.DataTable
    $table.Load($command.ExecuteReader())
    return ,@($table.Rows)
  } finally { $connection.Dispose() }
}

$lines = New-Object System.Collections.Generic.List[string]
$failed = $false
try {
  $info = (Get-Rows 'master' "SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(50)) AS version, CAST(SERVERPROPERTY('Edition') AS nvarchar(100)) AS edition, CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS int) AS windows_only, IS_SRVROLEMEMBER('sysadmin') AS is_admin")[0]
  $lines.Add('CANDELA CHECK (structure only, no shop data)')
  $lines.Add("SQL Server $($info.version), $($info.edition)")
  $lines.Add("Windows sign-in only: $($info.windows_only -eq 1). This Windows user is a database admin: $($info.is_admin -eq 1)")

  $databases = Get-Rows 'master' "SELECT name, state_desc, HAS_DBACCESS(name) AS can_open FROM sys.databases WHERE database_id > 4 ORDER BY name"
  foreach ($database in $databases) {
    $lines.Add('')
    $lines.Add("=== DATABASE $($database.name) ($($database.state_desc)) ===")
    if ($database.can_open -ne 1) { $lines.Add('This Windows user may not open it.'); continue }
    try {
      $columns = Get-Rows $database.name "SELECT s.name AS schema_name, o.name AS object_name, o.type_desc, c.name AS column_name, t.name AS type_name, (SELECT SUM(p.rows) FROM sys.partitions p WHERE p.object_id = o.object_id AND p.index_id IN (0, 1)) AS row_total FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id JOIN sys.columns c ON c.object_id = o.object_id JOIN sys.types t ON t.user_type_id = c.user_type_id WHERE o.type IN ('U', 'V') AND o.is_ms_shipped = 0 ORDER BY s.name, o.name, c.column_id"
      $current = ''
      $parts = New-Object System.Collections.Generic.List[string]
      foreach ($column in $columns) {
        $kind = if ($column.type_desc -eq 'VIEW') { 'view' } else { "$($column.row_total) rows" }
        $name = "$($column.schema_name).$($column.object_name) [$kind]"
        if ($name -ne $current) {
          if ($current) { $lines.Add("$current $($parts -join ', ')") }
          $current = $name
          $parts.Clear()
        }
        $parts.Add("$($column.column_name):$($column.type_name)")
      }
      if ($current) { $lines.Add("$current $($parts -join ', ')") } else { $lines.Add('No tables found.') }
    } catch { $failed = $true; $lines.Add("Could not read it: $($_.Exception.GetBaseException().Message)") }
  }
} catch {
  $failed = $true
  $lines.Add("FAILED: $($_.Exception.GetBaseException().Message)")
}

[System.IO.File]::WriteAllLines($Report, $lines, (New-Object System.Text.UTF8Encoding $true))
Write-Host "Report saved: $Report"
if ($failed) { Write-Host 'Something could not be read. Send the report anyway: it says what went wrong.'; exit 1 }
