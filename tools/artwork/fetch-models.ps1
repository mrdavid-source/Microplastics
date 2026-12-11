$ErrorActionPreference = 'Stop'
$directory = Join-Path $PSScriptRoot 'models'
$models = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'models.lock.json') | ConvertFrom-Json
New-Item -ItemType Directory -Force $directory | Out-Null
foreach ($model in $models.PSObject.Properties) {
    $target = Join-Path $directory $model.Name
    if (-not (Test-Path -LiteralPath $target)) {
        $partial = "$target.partial"
        curl.exe -fLsS --retry 2 $model.Value.url -o $partial
        if ($LASTEXITCODE -ne 0) { throw "Download failed for $($model.Name)." }
        if ((Get-FileHash -LiteralPath $partial).Hash -ine $model.Value.sha256) {
            throw "SHA-256 failed for $($model.Name)."
        }
        Move-Item -LiteralPath $partial -Destination $target
    }
    if ((Get-FileHash -LiteralPath $target).Hash -ine $model.Value.sha256) {
        throw "Existing model $($model.Name) does not match its pinned SHA-256."
    }
}
