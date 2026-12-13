# PowerShell 7. Отдельный тестовый APK только для указанного эмулятора.
param(
    [Parameter(Mandatory)][ValidatePattern('^emulator-[0-9]+$')][string]$Serial,
    [string]$Jdk=$env:JAVA_HOME, [string]$Sdk=$env:ANDROID_HOME,
    [string]$AndroidJar, [string]$BuildTools
)
$ErrorActionPreference='Stop'
if (!$AndroidJar) { $AndroidJar=Join-Path $Sdk 'platforms/android-36/android.jar' }
if (!$BuildTools) { $BuildTools=Join-Path $Sdk 'build-tools/36.0.0' }
$adb=Join-Path $Sdk 'platform-tools/adb.exe'
$src=Join-Path $PSScriptRoot '../src/ru/moneysave/mobile'
$build=Join-Path ([IO.Path]::GetTempPath()) ('mastermoney-bank-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $build | Out-Null
function Invoke-BankTestTool([string]$file,[string[]]$arguments) {
    & $file @arguments
    if ($LASTEXITCODE -ne 0) { throw "Сбой при запуске $file" }
}
Push-Location $build
try {
    $javac=Join-Path $Jdk 'bin/javac.exe'
    $java=Join-Path $Jdk 'bin/java.exe'
    $jar=Join-Path $Jdk 'bin/jar.exe'
    New-Item -ItemType Directory -Path 'classes','dex' | Out-Null
    Invoke-BankTestTool $javac @('--release','8','-encoding','UTF-8','-d','unit',"$src/BankReceipt.java","$PSScriptRoot/BankReceiptTest.java")
    Invoke-BankTestTool $java @('-cp','unit','ru.moneysave.mobile.BankReceiptTest')
    Invoke-BankTestTool $javac @('--release','8','-encoding','UTF-8','-classpath',$AndroidJar,'-d','classes',"$src/BankReceipt.java","$src/BankStore.java","$PSScriptRoot/BankStoreTest.java")
    Invoke-BankTestTool $jar @('cf','classes.jar','-C','classes','.')
    Invoke-BankTestTool $java @('-cp',"$BuildTools/lib/d8.jar",'com.android.tools.r8.D8','--min-api','26','--lib',$AndroidJar,'--output','dex','classes.jar')
    Invoke-BankTestTool "$BuildTools/aapt2.exe" @('link','-I',$AndroidJar,'--manifest',"$PSScriptRoot/AndroidManifest.xml",'-o','unsigned.apk')
    Invoke-BankTestTool $jar @('uf','unsigned.apk','-C','dex','classes.dex')
    Invoke-BankTestTool "$BuildTools/zipalign.exe" @('-f','4','unsigned.apk','aligned.apk')
    $env:MONEY_TEST_PASS=[guid]::NewGuid().ToString('N')
    Invoke-BankTestTool "$Jdk/bin/keytool.exe" @('-genkeypair','-storetype','PKCS12','-keystore','test.p12','-alias','test','-dname','CN=Test','-keyalg','RSA','-validity','2','-storepass:env','MONEY_TEST_PASS')
    Invoke-BankTestTool $java @('-jar',"$BuildTools/lib/apksigner.jar",'sign','--ks','test.p12','--ks-pass','env:MONEY_TEST_PASS','--out','test.apk','aligned.apk')
    Invoke-BankTestTool $adb @('-s',$Serial,'install','test.apk')
    try {
        $result=Invoke-BankTestTool $adb @('-s',$Serial,'shell','am','instrument','-w','ru.moneysave.banktest/ru.moneysave.mobile.BankStoreTest')
        $result
        if (!($result -match 'BANK_STORE_OK')) { throw 'Ошибка проверки очереди на Android' }
    } finally {
        Invoke-BankTestTool $adb @('-s',$Serial,'uninstall','ru.moneysave.banktest')
    }
} finally {
    $env:MONEY_TEST_PASS=$null
    Pop-Location
    # Удаляем только известные файлы сборки, созданные в этом запуске.
    foreach ($file in 'test.p12','test.apk','test.apk.idsig','unsigned.apk','aligned.apk','classes.jar') {
        $path=Join-Path $build $file
        if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
    }
}
