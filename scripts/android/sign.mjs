// Signs the unsigned Play Store bundle built by .github/workflows/android.yml with the upload key on this PC.
//
//   node scripts/android/sign.mjs <unsigned .aab> [key file, default ~/.wakeel-android/upload-key.json]
//
// Writes android-release/wakeelpro-<versionName>-<versionCode>.aab (git-ignored) and verifies it.
// The password is passed to jarsigner through an environment variable, never on the command line.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [input, keyFile = join(homedir(), '.wakeel-android', 'upload-key.json')] = process.argv.slice(2);
if (!input) {
  console.error('usage: node scripts/android/sign.mjs <unsigned .aab> [key file]');
  process.exit(2);
}
const key = JSON.parse(readFileSync(keyFile, 'utf8'));
const gradle = readFileSync('android/app/build.gradle', 'utf8');
const code = gradle.match(/versionCode (\d+)/)?.[1];
const name = gradle.match(/versionName "([^"]+)"/)?.[1];
if (!code || !name) throw new Error('could not read the version from android/app/build.gradle');

mkdirSync('android-release', { recursive: true });
const out = join('android-release', `wakeelpro-${name}-${code}.aab`);
copyFileSync(input, out);
const env = { ...process.env, WAKEEL_KS_PASS: key.password };
execFileSync(
  'jarsigner',
  ['-keystore', key.keystore, '-storepass:env', 'WAKEEL_KS_PASS', '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', out, key.alias],
  { env, stdio: ['ignore', 'ignore', 'inherit'] },
);
const check = execFileSync('jarsigner', ['-verify', out], { encoding: 'utf8' });
if (!/jar verified/i.test(check)) throw new Error(`signature check failed:\n${check}`);
console.log(`signed and verified: ${out}`);
