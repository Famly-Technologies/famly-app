#!/usr/bin/env node
/**
 * Production web build for app.famlytechnologies.com.
 *
 * Why not plain `npx expo export -p web`? Expo loads `.env` too, and the local
 * `.env` holds development values (RevenueCat sandbox / Test Store keys). An empty
 * value in `.env.production` is not guaranteed to override them. So this script:
 *   1. reads ONLY `.env.production` and refuses unsafe values,
 *   2. runs the export with EXPO_NO_DOTENV=1 so no other .env file is loaded,
 *   3. scans dist/ and fails if a development key ended up in the bundle.
 *
 * It never prints variable values, only names.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const ENV_FILE = join(ROOT, '.env.production');
const DIST = join(ROOT, 'dist');

function fail(message) {
  console.error(`\n✗ build-web: ${message}\n`);
  process.exit(1);
}

function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

if (!existsSync(ENV_FILE)) {
  fail('.env.production not found. Copy .env.production.example to .env.production and fill it in.');
}
const env = parseEnv(readFileSync(ENV_FILE, 'utf8'));

// --- 1. Refuse unsafe or missing values -------------------------------------
const url = env.EXPO_PUBLIC_SUPABASE_URL ?? '';
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) fail('EXPO_PUBLIC_SUPABASE_URL must be https://<ref>.supabase.co');

const anon = env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
if (!anon) fail('EXPO_PUBLIC_SUPABASE_ANON_KEY is empty');
if (anon.startsWith('sb_secret_')) fail('EXPO_PUBLIC_SUPABASE_ANON_KEY is a SECRET key. Use the anon / publishable key.');
if (anon.startsWith('eyJ')) {
  let role = '';
  try {
    role = JSON.parse(Buffer.from(anon.split('.')[1], 'base64url').toString('utf8')).role ?? '';
  } catch {
    fail('EXPO_PUBLIC_SUPABASE_ANON_KEY is not a valid JWT');
  }
  if (role !== 'anon') fail(`EXPO_PUBLIC_SUPABASE_ANON_KEY has role "${role}", expected "anon". Never ship the service-role key.`);
}

if (!/^https:\/\//.test(env.EXPO_PUBLIC_INVITE_BASE_URL ?? '')) fail('EXPO_PUBLIC_INVITE_BASE_URL must be an https URL');

if (['true', '1', 'yes'].includes((env.EXPO_PUBLIC_ENABLE_MOCK_BILLING ?? '').toLowerCase())) {
  fail('EXPO_PUBLIC_ENABLE_MOCK_BILLING must be false in production');
}
if ((env.EXPO_PUBLIC_REVENUECAT_WEB_KEY ?? '').startsWith('rcb_sb_')) {
  fail('EXPO_PUBLIC_REVENUECAT_WEB_KEY is a SANDBOX key. Leave it empty until the production key exists.');
}
if (env.EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY) fail('EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY must be empty in production');

// --- 2. Export with only these values ---------------------------------------
const childEnv = { ...process.env };
for (const key of Object.keys(childEnv)) if (key.startsWith('EXPO_PUBLIC_')) delete childEnv[key];
Object.assign(childEnv, env, { EXPO_NO_DOTENV: '1', NODE_ENV: 'production' });

console.log(`build-web: using ${Object.keys(env).filter((k) => env[k]).join(', ')}`);
const result = spawnSync('npx expo export -p web --clear', { stdio: 'inherit', env: childEnv, shell: true });
if (result.status !== 0) fail('expo export failed');

// --- 3. Scan the output for development keys --------------------------------
// The RevenueCat SDK itself contains the literal prefix "rcb_sb_" (its sandbox check),
// so look for a whole key: the prefix followed by key characters.
const SANDBOX_KEY_RE = /rcb_sb_[A-Za-z0-9]{8,}/;
const forbidden = [];
const devEnvFile = join(ROOT, '.env');
if (existsSync(devEnvFile)) {
  const dev = parseEnv(readFileSync(devEnvFile, 'utf8'));
  for (const key of ['EXPO_PUBLIC_REVENUECAT_WEB_KEY', 'EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY']) {
    if (dev[key] && dev[key] !== env[key]) forbidden.push(dev[key]);
  }
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(js|html|json|map)$/.test(name)) yield path;
  }
}
for (const file of files(DIST)) {
  const text = readFileSync(file, 'utf8');
  if (SANDBOX_KEY_RE.test(text) || forbidden.some((needle) => text.includes(needle))) {
    fail(`a development billing key was found in ${file.slice(ROOT.length + 1)}. Do not deploy this build.`);
  }
}
if (!existsSync(join(DIST, '_headers'))) fail('dist/_headers missing (should be copied from public/)');

console.log('\n✓ build-web: dist/ is ready and contains no development billing keys.\n');
