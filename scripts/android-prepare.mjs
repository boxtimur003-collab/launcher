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
const nativeNamespace = 'io.github.timorlauncher.app';
const next = process.env.TIMOR_ANDROID_NEXT === '1';
const applicationId = next ? `${nativeNamespace}.next` : nativeNamespace;
const scheme = next ? 'timorlauncher-next' : 'timorlauncher';
const label = next ? 'Timor Launcher Next' : 'Timor Launcher';
if (!Number.isSafeInteger(code) || code <= 0 || code > 2100000000) throw new Error('Invalid Android versionCode');

// звонки в фоне, вход через Google
cpSync('android-native', `android/app/src/main/java/${nativeNamespace.replaceAll('.', '/')}`, {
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
  'REQUEST_INSTALL_PACKAGES',
];
edit(manifest, /android:allowBackup="true"/, 'android:allowBackup="false"');
// Keep the generated native namespace. Fully-qualified classes prevent the new package
// name from being mistaken for the Java package when Android resolves components.
edit(manifest, /android:name="\.MainActivity"/, `android:name="${nativeNamespace}.MainActivity"`);
// клавиатура уменьшает окно, а не закрывает поле ввода
edit(manifest, /<activity\b/, '<activity android:windowSoftInputMode="adjustResize"');
edit(
  manifest,
  /<\/activity>/,
  `    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${scheme}" />
            </intent-filter>
        </activity>
        <service android:name="${nativeNamespace}.CallService" android:exported="false"
            android:foregroundServiceType="microphone|specialUse">
            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="Waiting for incoming voice calls" />
        </service>
        <service android:name="${nativeNamespace}.ScreenService" android:exported="false"
            android:foregroundServiceType="mediaProjection" />
        <receiver android:name="${nativeNamespace}.BootReceiver" android:exported="false">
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
if (next) {
  // cap add is run with the legacy config so the Java namespace is unchanged. Only
  // the Android applicationId and resources change; old installed app/data coexist.
  edit('android/app/build.gradle', /applicationId\s+["']io\.github\.timorlauncher\.app["']/, `applicationId "${applicationId}"`);
  const strings = 'android/app/src/main/res/values/strings.xml';
  for (const [name, value] of Object.entries({ app_name: label, title_activity_main: label, package_name: applicationId, custom_url_scheme: scheme })) {
    edit(strings, new RegExp(`<string name="${name}">[^<]*</string>`), `<string name="${name}">${value}</string>`);
  }
  // cap sync copies this config into the APK assets. The generated namespace stays legacy.
  const configPath = 'capacitor.config.json';
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  writeFileSync(configPath, JSON.stringify({ ...config, appId: applicationId, appName: label }, null, 2) + '\n');
}

// значок приложения: та же картинка, что у лаунчера на компьютере
const res = 'android/app/src/main/res';
rmSync(`${res}/mipmap-anydpi-v26`, { recursive: true, force: true });
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    cpSync('build/icon.png', `${res}/mipmap-${d}/${name}.png`);
  }
}

// Use the branded launcher icon in the OS launch screen, not Capacitor's placeholder.
edit(`${res}/values/styles.xml`, /<item name="android:background">@drawable\/splash<\/item>/,
  `<item name="windowSplashScreenBackground">#151517</item>
        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:windowBackground">#151517</item>`);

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
