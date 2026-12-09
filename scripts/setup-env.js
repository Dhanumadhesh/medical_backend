// Creates .env with random secrets. Never overwrites an existing file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (existsSync('.env')) {
  console.log('.env already exists; leaving it unchanged.');
} else {
  const password = () => `Rx7-${randomBytes(6).toString('base64url')}`;
  const values = { JWT_SECRET: randomBytes(48).toString('hex'), SEED_ADMIN_PASSWORD: password(), SEED_STAFF_PASSWORD: password() };
  let text = readFileSync('.env.example', 'utf8');
  for (const [key, value] of Object.entries(values)) text = text.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);
  writeFileSync('.env', text, { mode: 0o600 });
  console.log('.env created. Demo account passwords are in SEED_ADMIN_PASSWORD and SEED_STAFF_PASSWORD.');
}
