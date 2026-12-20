$ErrorActionPreference = 'Stop'
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$packageRoot = [System.IO.Path]::GetFullPath((Join-Path $repoRoot 'admin/bin/platform-package'))
if (-not $packageRoot.StartsWith($repoRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'Package directory is outside this repository.'
}
if (Test-Path -LiteralPath $packageRoot) { Remove-Item -LiteralPath $packageRoot -Recurse -Force }
New-Item -ItemType Directory -Path $packageRoot | Out-Null
dotnet publish (Join-Path $repoRoot 'admin/SiteAdmin.csproj') -c Release -p:UseAppHost=false -o (Join-Path $packageRoot 'publish') --nologo
if ($LASTEXITCODE -ne 0) { throw 'Blog admin publish failed.' }
dotnet publish (Join-Path $repoRoot 'auth/IdentityServer.csproj') -c Release -p:UseAppHost=false -o (Join-Path $packageRoot 'auth-publish') --nologo
if ($LASTEXITCODE -ne 0) { throw 'Identity server publish failed.' }
Copy-Item -LiteralPath $PSScriptRoot -Destination (Join-Path $packageRoot 'deploy') -Recurse
Copy-Item -LiteralPath (Join-Path $repoRoot 'admin/.env.example') -Destination (Join-Path $packageRoot '.env.example')
New-Item -ItemType Directory -Path (Join-Path $packageRoot 'auth-config') | Out-Null
foreach ($file in @('.env.example', 'clients.example.json', 'README.md', 'REGISTRATION.md')) {
    Copy-Item -LiteralPath (Join-Path $repoRoot "auth/$file") -Destination (Join-Path $packageRoot "auth-config/$file")
}
Copy-Item -LiteralPath (Join-Path $repoRoot 'admin/README.md') -Destination (Join-Path $packageRoot 'README.md')
$files = Get-ChildItem -LiteralPath $packageRoot -Recurse -File
if ($files | Where-Object { $_.Extension -in @('.pfx', '.db') -or $_.Name -in @('.env', 'clients.json') -or $_.Name -match '^key-.*\.xml$|\.db-(wal|shm)$' }) {
    throw 'Private configuration, database or key material appeared in the package. Packaging stopped.'
}
$encoding = [System.Text.UTF8Encoding]::new($false)
foreach ($file in $files | Where-Object { $_.Extension -in @('.sh', '.py', '.conf', '.service') -or $_.Name -eq '.env.example' }) {
    $content = [System.IO.File]::ReadAllText($file.FullName).Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText($file.FullName, $content, $encoding)
}
$archive = Join-Path $repoRoot 'admin/bin/site-platform-20261014.tar.gz'
tar.exe -czf $archive -C $packageRoot .
if ($LASTEXITCODE -ne 0) { throw 'Archive creation failed.' }
Get-FileHash -LiteralPath $archive -Algorithm SHA256 | Select-Object Hash,Path
