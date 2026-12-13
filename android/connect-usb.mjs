import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const sdkFile = join(folder, 'sdk.local');
const sdks = [
  process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
  existsSync(sdkFile) && readFileSync(sdkFile,'utf8').trim(),
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA,'Android','Sdk'),
];
const paths = sdks.filter(Boolean).map(sdk => join(sdk,'platform-tools','adb.exe'));
const adb = [process.env.ADB, ...paths].find(path => path && existsSync(path)) ?? 'adb';

try {
  const list = execFileSync(adb, ['devices'], { encoding: 'utf8', windowsHide: true });
  const devices = Array.from(list.matchAll(/^(\S+)\s+device\s*$/gm), m => m[1]);
  const serial = process.argv[2] ?? (devices.length === 1 ? devices[0] : null);
  if (!serial || !devices.includes(serial)) {
    throw new Error('Подключите один телефон и подтвердите разрешение на отладку по USB на его экране.');
  }
  const response = await fetch('http://127.0.0.1:8082/api/health', { signal: AbortSignal.timeout(5000) });
  const health = await response.json();
  if (!response.ok || !health.ok || health.db !== 'up') throw new Error('Запустите MasterMoney на компьютере.');
  const manifest = readFileSync(join(folder, 'AndroidManifest.xml'), 'utf8');
  const version = manifest.match(/android:versionName="([^"]+)"/)[1];
  const apk = join(folder, 'releases', `MasterMoney-${version}.apk`);
  if (!existsSync(apk)) throw new Error('Установочный файл APK отсутствует.');
  const run = (...args) => execFileSync(adb, ['-s', serial, ...args], { stdio: 'inherit', windowsHide: true });
  run('install', '-r', apk);
  run('reverse', 'tcp:8082', 'tcp:8082');
  run('shell', 'am', 'start', '-n', 'ru.moneysave.mobile/.MainActivity');
  console.log('MasterMoney открыт. При первом запуске выберите «Подключиться по USB».');
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Укажите путь к adb.exe в переменной ADB.' : error.message);
  process.exitCode = 1;
}
