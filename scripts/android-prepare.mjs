/** Дописывает в созданный Capacitor проект android/ наш Java-код, права и номер версии. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function edit(file, from, to) {
  const text = readFileSync(file, 'utf8');
  if (!from.test(text)) throw new Error(`${file}: не найдено ${from}`);
  writeFileSync(file, text.replace(from, to));
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const code = Number(process.env.GITHUB_RUN_NUMBER || 1);

// звонки в фоне, вход через Google
cpSync('android-native', 'android/app/src/main/java/io/github/timorlauncher/app', {
  recursive: true,
});

const manifest = 'android/app/src/main/AndroidManifest.xml';
const permissions = [
  'RECORD_AUDIO',
  'MODIFY_AUDIO_SETTINGS',
  'WAKE_LOCK',
  'CAMERA',
  'VIBRATE',
  'POST_NOTIFICATIONS',
  'FOREGROUND_SERVICE',
  'FOREGROUND_SERVICE_MICROPHONE',
  'FOREGROUND_SERVICE_SPECIAL_USE',
  'FOREGROUND_SERVICE_MEDIA_PROJECTION',
  'USE_FULL_SCREEN_INTENT',
  'RECEIVE_BOOT_COMPLETED',
  'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'REQUEST_INSTALL_PACKAGES',
];
edit(manifest, /android:allowBackup="true"/, 'android:allowBackup="false"');
// клавиатура уменьшает окно, а не закрывает поле ввода
edit(manifest, /<activity\b/, '<activity android:windowSoftInputMode="adjustResize"');
edit(
  manifest,
  /<\/activity>/,
  `    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="timorlauncher" />
            </intent-filter>
        </activity>
        <service android:name=".CallService" android:exported="false"
            android:foregroundServiceType="microphone|specialUse">
            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="Waiting for incoming voice calls" />
        </service>
        <service android:name=".ScreenService" android:exported="false"
            android:foregroundServiceType="mediaProjection" />
        <receiver android:name=".BootReceiver" android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>`,
);
edit(
  manifest,
  /<\/manifest>/,
  permissions
    .map((p) => `    <uses-permission android:name="android.permission.${p}" />\n`)
    .join('') + '</manifest>',
);
edit('android/variables.gradle', /minSdkVersion = \d+/, 'minSdkVersion = 26');
edit('android/app/build.gradle', /versionCode \d+/, `versionCode ${code}`);
edit('android/app/build.gradle', /versionName "[^"]*"/, `versionName "${version}"`);

// значок приложения: та же картинка, что у лаунчера на компьютере
const res = 'android/app/src/main/res';
rmSync(`${res}/mipmap-anydpi-v26`, { recursive: true, force: true });
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    cpSync('build/icon.png', `${res}/mipmap-${d}/${name}.png`);
  }
}

// Maven Central отвечает 429 (Too Many Requests) на общие адреса GitHub-раннеров, и сборка падает
// на скачивании плагина Android. Ставим зеркало Maven Central от Google первым в списке:
// в корневой build.gradle (плагин Android и зависимости) и в общий init-скрипт Gradle
// (подключаемые модули Capacitor).
const MIRROR = "maven { url 'https://maven-central.storage-download.googleapis.com/maven2/' }";
const root = 'android/build.gradle';
const gradle = readFileSync(root, 'utf8');
if (!/google\(\)/.test(gradle)) throw new Error(`${root}: не найдено google()`);
writeFileSync(root, gradle.replace(/^(\s*)google\(\)/gm, `$1${MIRROR}\n$1google()`));
const initDir = join(process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'), 'init.d');
mkdirSync(initDir, { recursive: true });
cpSync('scripts/android-mirror.init.gradle', join(initDir, 'android-mirror.init.gradle'));
