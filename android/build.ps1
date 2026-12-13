# Сборка APK штатными инструментами Android SDK. Требуется PowerShell 7.
[CmdletBinding()]
param(
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Jdk = $env:JAVA_HOME,
    [string]$BuildTools,
    [string]$AndroidJar
)
$ErrorActionPreference = 'Stop'
if (!$BuildTools) { $BuildTools = Join-Path $Sdk 'build-tools/36.0.0' }
if (!$AndroidJar) { $AndroidJar = Join-Path $Sdk 'platforms/android-36/android.jar' }
$java = Join-Path $Jdk 'bin/java.exe'
$javac = Join-Path $Jdk 'bin/javac.exe'
$jar = Join-Path $Jdk 'bin/jar.exe'
$keytool = Join-Path $Jdk 'bin/keytool.exe'
$aapt = Join-Path $BuildTools 'aapt2.exe'
$align = Join-Path $BuildTools 'zipalign.exe'
$signer = Join-Path $BuildTools 'lib/apksigner.jar'
$dexer = Join-Path $BuildTools 'lib/d8.jar'
$tools = @($java, $javac, $jar, $keytool, $aapt, $align, $signer, $dexer, $AndroidJar)
foreach ($path in $tools) { if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Нет файла $path" } }
function Run([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Ошибка запуска $exe (код $LASTEXITCODE)" }
}

$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$metadata = ([xml](Get-Content -LiteralPath $manifest -Raw)).manifest
$version = $metadata.versionName
$outDir = Join-Path $PSScriptRoot 'releases'
$output = Join-Path $outDir "MasterMoney-$version.apk"
$signing = Join-Path $env:LOCALAPPDATA 'Money-Save/AndroidSigning'
$store = Join-Path $signing 'money-save.p12'
$credential = Join-Path $signing 'password.dpapi'
$tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$stage = Join-Path $tempParent ('msave-build-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage, $outDir, $signing -Force | Out-Null
Push-Location -LiteralPath $stage
try {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'res') -Destination res -Recurse
    New-Item -ItemType Directory -Path res/drawable-nodpi, classes, dex | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../app/client/public/app-icons/wallet-192.png') -Destination res/drawable-nodpi/wallet.png
    Copy-Item -LiteralPath $manifest -Destination AndroidManifest.xml
    Run $aapt @('compile', '--dir', 'res', '-o', 'res.zip')
    Run $aapt @('link', '-I', $AndroidJar, '--manifest', 'AndroidManifest.xml', '-o', 'unsigned.apk', 'res.zip')
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Recurse -Filter '*.java' -File | ForEach-Object FullName)
    Run $javac (@('--release','8','-encoding','UTF-8','-classpath',$AndroidJar,'-d','classes') + $sources)
    Run $jar @('cf','classes.jar','-C','classes','.')
    Run $java @('-cp',$dexer,'com.android.tools.r8.D8','--min-api','26','--lib',$AndroidJar,'--output','dex','classes.jar')
    Run $jar @('uf','unsigned.apk','-C','dex','classes.dex')
    Run $align @('-f','4','unsigned.apk','aligned.apk')

    if (!(Test-Path -LiteralPath $credential)) {
        if (Test-Path -LiteralPath $store) { throw 'Для существующего ключа отсутствует пароль DPAPI.' }
        $bytes = [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
        $secret = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
        ConvertFrom-SecureString $secret | Set-Content -Encoding ascii -LiteralPath $credential
    }
    $protected = Get-Content -Raw -LiteralPath $credential
    $secret = ConvertTo-SecureString $protected.Trim()
    $env:MSAVE_SIGNING_PASS = [Net.NetworkCredential]::new('', $secret).Password
    if (!(Test-Path -LiteralPath $store)) {
        Run $keytool @('-genkeypair','-storetype','PKCS12','-keystore','new.p12','-alias','money-save',
            '-dname','CN=MasterMoney Android','-keyalg','RSA','-keysize','3072','-validity','10000',
            '-storepass:env','MSAVE_SIGNING_PASS','-keypass:env','MSAVE_SIGNING_PASS')
        [IO.File]::Copy((Join-Path $stage 'new.p12'), $store, $false)
    }
    Run $java @('-jar',$signer,'sign','--ks',$store,'--ks-key-alias','money-save',
        '--ks-pass','env:MSAVE_SIGNING_PASS','--out','signed.apk','aligned.apk')
    Run $java @('-jar',$signer,'verify','--verbose','--print-certs','signed.apk')
    Copy-Item -LiteralPath 'signed.apk' -Destination $output -Force
    $release = [ordered]@{ versionCode = [int]$metadata.versionCode; versionName = $version; sha256 = (Get-FileHash -LiteralPath $output).Hash.ToLowerInvariant() }
    [IO.File]::WriteAllText((Join-Path $outDir 'android.json'), ($release | ConvertTo-Json -Compress))
    Write-Output "APK: $output"
} finally {
    Remove-Item Env:MSAVE_SIGNING_PASS -ErrorAction SilentlyContinue
    Pop-Location
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ([IO.Path]::GetDirectoryName($resolved) -eq $tempParent.TrimEnd('\') -and
        [IO.Path]::GetFileName($resolved) -match '^msave-build-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolved -Force -Recurse
    }
}
