$ErrorActionPreference = "Stop"

trap {
  Write-Host ""
  Write-Host "Deployment stopped: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

function Step([string]$Message) {
  Write-Host ""
  Write-Host "==== $Message ====" -ForegroundColor Cyan
}

function Require-Success([string]$Message) {
  if ($LASTEXITCODE -ne 0) {
    throw $Message
  }
}

function Invoke-WranglerCapture {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments,

    [Parameter(Mandatory = $true)]
    [string]$FailureMessage
  )

  $Output = @(& npx.cmd wrangler @Arguments 2>&1)
  $ExitCode = $LASTEXITCODE
  if ($ExitCode -ne 0) {
    $Details = ($Output | Out-String).Trim()
    if ([string]::IsNullOrWhiteSpace($Details)) {
      throw $FailureMessage
    }
    throw "$FailureMessage`nWrangler output:`n$Details"
  }

  return $Output
}

function Get-D1Databases {
  $Output = Invoke-WranglerCapture `
    -Arguments @("d1", "list", "--json") `
    -FailureMessage "Could not list D1 databases. Check the API token, account ID, and D1 permissions."

  try {
    $Parsed = (($Output | Out-String).Trim() | ConvertFrom-Json)
  } catch {
    throw "Wrangler returned invalid JSON while listing D1 databases: $($_.Exception.Message)"
  }

  if ($null -eq $Parsed) {
    return @()
  }
  return @($Parsed)
}

function Test-R2BucketExists([string]$BucketName) {
  $Output = Invoke-WranglerCapture `
    -Arguments @("r2", "bucket", "list") `
    -FailureMessage "Could not list R2 buckets. Check the API token, account ID, R2 activation, and R2 permissions."

  $ListText = ($Output | Out-String)
  $NamePattern = "(?m)^\s*name:\s*" + [regex]::Escape($BucketName) + "\s*$"
  return [regex]::IsMatch($ListText, $NamePattern)
}

function Set-WranglerResourceBindings {
  param(
    [Parameter(Mandatory = $true)]
    [string]$DatabaseId
  )

  $ConfigPath = Join-Path $PSScriptRoot "wrangler.jsonc"
  if (-not (Test-Path -LiteralPath $ConfigPath)) {
    throw "wrangler.jsonc was not found at $ConfigPath."
  }

  try {
    $Config = Get-Content -Raw -LiteralPath $ConfigPath | ConvertFrom-Json
  } catch {
    throw "Could not parse wrangler.jsonc. The deployment script requires valid JSON content: $($_.Exception.Message)"
  }

  $ExistingD1Bindings = @($Config.d1_databases | Where-Object { $_.binding -eq $D1BindingName })
  $ExistingR2Bindings = @($Config.r2_buckets | Where-Object { $_.binding -eq $R2BindingName })
  $D1BindingIsCorrect = (
    $ExistingD1Bindings.Count -eq 1 -and
    $ExistingD1Bindings[0].database_name -eq $D1DatabaseName -and
    $ExistingD1Bindings[0].database_id -eq $DatabaseId
  )
  $R2BindingIsCorrect = (
    $ExistingR2Bindings.Count -eq 1 -and
    $ExistingR2Bindings[0].bucket_name -eq $R2BucketName
  )

  if ($D1BindingIsCorrect -and $R2BindingIsCorrect) {
    Write-Host "wrangler.jsonc already contains the correct D1 and R2 bindings." -ForegroundColor Green
    return
  }

  $D1Bindings = @($Config.d1_databases | Where-Object { $_.binding -ne $D1BindingName })
  $D1Bindings += [PSCustomObject]@{
    binding = $D1BindingName
    database_name = $D1DatabaseName
    database_id = $DatabaseId
  }
  $Config | Add-Member -MemberType NoteProperty -Name "d1_databases" -Value $D1Bindings -Force

  $R2Bindings = @($Config.r2_buckets | Where-Object { $_.binding -ne $R2BindingName })
  $R2Bindings += [PSCustomObject]@{
    binding = $R2BindingName
    bucket_name = $R2BucketName
  }
  $Config | Add-Member -MemberType NoteProperty -Name "r2_buckets" -Value $R2Bindings -Force

  $Json = $Config | ConvertTo-Json -Depth 100
  try {
    $ValidatedConfig = $Json | ConvertFrom-Json
  } catch {
    throw "The updated wrangler.jsonc content failed JSON validation: $($_.Exception.Message)"
  }

  $TempConfigPath = Join-Path (Split-Path -Parent $ConfigPath) ("." + [IO.Path]::GetRandomFileName() + ".tmp")
  try {
    $Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [IO.File]::WriteAllText($TempConfigPath, $Json + [Environment]::NewLine, $Utf8NoBom)
    Move-Item -LiteralPath $TempConfigPath -Destination $ConfigPath -Force
  } finally {
    if (Test-Path -LiteralPath $TempConfigPath) {
      Remove-Item -LiteralPath $TempConfigPath -Force
    }
  }

  try {
    $WrittenConfig = Get-Content -Raw -LiteralPath $ConfigPath | ConvertFrom-Json
  } catch {
    throw "wrangler.jsonc was written but could not be read back: $($_.Exception.Message)"
  }

  $WrittenD1 = @($WrittenConfig.d1_databases | Where-Object { $_.binding -eq $D1BindingName })
  $WrittenR2 = @($WrittenConfig.r2_buckets | Where-Object { $_.binding -eq $R2BindingName })
  if (
    $WrittenD1.Count -ne 1 -or
    $WrittenD1[0].database_name -ne $D1DatabaseName -or
    $WrittenD1[0].database_id -ne $DatabaseId -or
    $WrittenR2.Count -ne 1 -or
    $WrittenR2[0].bucket_name -ne $R2BucketName
  ) {
    throw "wrangler.jsonc was written, but the D1 or R2 binding verification failed."
  }

  Write-Host "Updated and verified the D1 and R2 bindings in wrangler.jsonc." -ForegroundColor Green
}

Set-Location $PSScriptRoot
$env:WRANGLER_SEND_METRICS = "false"
$env:NO_COLOR = "1"
$env:FORCE_COLOR = "0"

$D1DatabaseName = "wangwang-xiaoxiao-db"
$D1BindingName = "DB"
$R2BucketName = "wangwang-xiaoxiao-photos"
$R2BindingName = "PHOTOS"

Step "Checking Node.js"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js was not found. Install Node.js LTS, then run deploy-windows.cmd again:" -ForegroundColor Yellow
  Write-Host "https://nodejs.org/en/download"
  exit 1
}
Write-Host "Node.js: $(node --version)"

Step "Installing project dependencies"
& npm.cmd install
Require-Success "Dependency installation failed. Check your network and try again."

Step "Authenticating with Cloudflare"
$HasCloudflareApiToken = -not [string]::IsNullOrWhiteSpace($env:CLOUDFLARE_API_TOKEN)
$HasCloudflareAccountId = -not [string]::IsNullOrWhiteSpace($env:CLOUDFLARE_ACCOUNT_ID)

if ($HasCloudflareApiToken -and $HasCloudflareAccountId) {
  Write-Host "Cloudflare API credentials detected. Skipping browser login." -ForegroundColor Green
  & npx.cmd wrangler whoami
  Require-Success "Could not validate the Cloudflare API credentials."
} elseif (-not $HasCloudflareApiToken) {
  Write-Host "CLOUDFLARE_API_TOKEN was not detected. Your browser will open the official Cloudflare authorization page." -ForegroundColor Yellow
  & npx.cmd wrangler login
  Require-Success "Cloudflare sign-in was not completed."
  & npx.cmd wrangler whoami
  Require-Success "Could not confirm the Cloudflare account."
} else {
  throw "CLOUDFLARE_API_TOKEN was detected, but CLOUDFLARE_ACCOUNT_ID is missing. Set the account ID before continuing."
}

Step "Generating notification keys"
$Vapid = (& node scripts/generate-vapid.mjs | ConvertFrom-Json)
& node scripts/set-public-vars.mjs $Vapid.publicKey
Require-Success "Could not save the notification public key."

Step "Checking the couple database"
$D1Databases = @(Get-D1Databases)
$MatchingD1Databases = @($D1Databases | Where-Object { $_.name -eq $D1DatabaseName })
if ($MatchingD1Databases.Count -gt 1) {
  throw "More than one D1 database named '$D1DatabaseName' was returned. Refusing to choose one automatically."
}

if ($MatchingD1Databases.Count -eq 1) {
  $D1DatabaseId = [string]$MatchingD1Databases[0].uuid
  Write-Host "D1 database '$D1DatabaseName' already exists. Reusing it." -ForegroundColor Green
} else {
  Write-Host "D1 database '$D1DatabaseName' does not exist. Creating it."
  $CreateD1Output = Invoke-WranglerCapture `
    -Arguments @("d1", "create", $D1DatabaseName, "--location", "apac", "--binding", $D1BindingName, "--update-config") `
    -FailureMessage "Could not create D1 database '$D1DatabaseName'."
  $CreateD1Output | ForEach-Object { Write-Host $_ }

  $D1Databases = @(Get-D1Databases)
  $MatchingD1Databases = @($D1Databases | Where-Object { $_.name -eq $D1DatabaseName })
  if ($MatchingD1Databases.Count -ne 1) {
    throw "D1 creation returned success, but '$D1DatabaseName' could not be uniquely confirmed afterward."
  }
  $D1DatabaseId = [string]$MatchingD1Databases[0].uuid
}

if ([string]::IsNullOrWhiteSpace($D1DatabaseId)) {
  throw "D1 database '$D1DatabaseName' was found, but Wrangler did not return its database UUID."
}

Step "Checking photo storage"
$R2BucketExists = Test-R2BucketExists -BucketName $R2BucketName
if ($R2BucketExists) {
  Write-Host "R2 bucket '$R2BucketName' already exists. Reusing it." -ForegroundColor Green
} else {
  Write-Host "R2 bucket '$R2BucketName' does not exist. Creating it."
  $CreateR2Output = Invoke-WranglerCapture `
    -Arguments @("r2", "bucket", "create", $R2BucketName, "--location", "apac", "--binding", $R2BindingName, "--update-config") `
    -FailureMessage "Could not create R2 bucket '$R2BucketName'. Confirm that R2 is active and the API token has R2 write permission."
  $CreateR2Output | ForEach-Object { Write-Host $_ }

  if (-not (Test-R2BucketExists -BucketName $R2BucketName)) {
    throw "R2 creation returned success, but bucket '$R2BucketName' was not found afterward."
  }
}

Step "Verifying Wrangler resource bindings"
Set-WranglerResourceBindings -DatabaseId $D1DatabaseId

Step "Initializing the database"
& npx.cmd wrangler d1 migrations apply $D1DatabaseName --remote
Require-Success "Database initialization failed."

Step "Building and deploying the website"
& npm.cmd run build
Require-Success "Website build failed."
& npx.cmd wrangler deploy
Require-Success "The first deployment failed."

Step "Setting the invite code and notification secrets"
$RandomBytes = New-Object byte[] 48
$RandomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$RandomGenerator.GetBytes($RandomBytes)
$RandomGenerator.Dispose()
$AppSecret = [Convert]::ToBase64String($RandomBytes)

if ([string]::IsNullOrWhiteSpace($env:COUPLE_INVITE_CODE)) {
  throw "COUPLE_INVITE_CODE is missing. Set it in the current process environment before running this script."
}
$env:COUPLE_INVITE_CODE | & npx.cmd wrangler secret put COUPLE_INVITE_CODE
Require-Success "Could not set the invite code."
$AppSecret | & npx.cmd wrangler secret put APP_SECRET
Require-Success "Could not set the session secret."
$Vapid.privateKey | & npx.cmd wrangler secret put VAPID_PRIVATE_KEY
Require-Success "Could not set the notification private key."

Step "Deployment completed"
Write-Host "Wangwang Xiaoxiao Su is now deployed. The workers.dev address is shown above." -ForegroundColor Green
Write-Host "Couple invite code: 623623" -ForegroundColor Green
Write-Host "Copy the website address and send it back in ChatGPT so I can help verify both iPhones."
