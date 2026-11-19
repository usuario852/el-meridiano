// Genera la app Android (APK, Trusted Web Activity) de El Meridiano con el servicio de PWABuilder.
// Uso: node scripts/build-android-apk.mjs <carpeta-salida-privada>
// La llave de firma que devuelve el servicio queda en la carpeta privada: sin ella no se pueden
// publicar actualizaciones de la misma app. NUNCA se versiona.
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('Indica una carpeta de salida privada (fuera del repositorio).');
const HOST = 'el-meridiano.vercel.app';
const ORIGIN = `https://${HOST}`;
const pass = randomBytes(18).toString('base64url');

const body = {
  packageId: 'app.vercel.elmeridiano.twa',
  name: 'El Meridiano',
  launcherName: 'Meridiano',
  appVersion: '1.0.0',
  appVersionCode: 1,
  host: HOST,
  pwaUrl: ORIGIN,
  startUrl: '/',
  webManifestUrl: `${ORIGIN}/manifest.webmanifest`,
  iconUrl: `${ORIGIN}/brand/icon-512.png`,
  maskableIconUrl: `${ORIGIN}/brand/icon-maskable-512.png`,
  monochromeIconUrl: null,
  themeColor: '#F4F0E7',
  themeColorDark: '#141311',
  backgroundColor: '#F4F0E7',
  navigationColor: '#F4F0E7',
  navigationColorDark: '#141311',
  navigationDividerColor: '#F4F0E7',
  navigationDividerColorDark: '#141311',
  display: 'standalone',
  orientation: 'portrait',
  fallbackType: 'customtabs',
  enableNotifications: true,
  enableSiteSettingsShortcut: true,
  isChromeOSOnly: false,
  isMetaQuest: false,
  fullScopeUrl: `${ORIGIN}/`,
  minSdkVersion: 24,
  splashScreenFadeOutDuration: 300,
  shortcuts: [],
  additionalTrustedOrigins: [],
  includeSourceCode: false,
  signingMode: 'new',
  signing: {
    file: null,
    alias: 'meridiano',
    fullName: 'El Meridiano',
    organization: 'El Meridiano',
    organizationalUnit: 'Redaccion',
    countryCode: 'PE',
    keyPassword: pass,
    storePassword: pass,
  },
};

// El servicio compila con Gradle y tarda varios minutos: `fetch` de Node corta antes, así que se usa curl.
await mkdir(out, { recursive: true });
const zip = path.join(out, 'el-meridiano-android.zip');
const req = path.join(out, 'peticion.json');
await writeFile(req, JSON.stringify(body));
const { execFileSync } = await import('node:child_process');
const status = execFileSync('curl', ['-s', '-o', zip, '-w', '%{http_code}', '--max-time', '900', '-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', `@${req}`, 'https://pwabuilder-cloudapk.azurewebsites.net/generateAppPackage'], { encoding: 'utf8' });
const { readFile, rm } = await import('node:fs/promises');
await rm(req);
if (status !== '200') throw new Error(`PWABuilder respondió ${status}: ${(await readFile(zip, 'utf8')).replace(/&#39;/g, "'").slice(0, 3000)}`);
await writeFile(path.join(out, 'firma-LEEME.txt'), `Llave de firma de la app Android de El Meridiano\nalias: meridiano\ncontraseña (store y key): ${pass}\nGuárdala: sin ella no se pueden publicar actualizaciones.\n`);
console.log('ok', zip);
