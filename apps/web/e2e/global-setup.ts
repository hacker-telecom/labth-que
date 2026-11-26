import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** Recrée la base de test avant toute la suite (voir support/setup-db.mts). */
export default function globalSetup() {
  execFileSync('npx', ['tsx', path.join(__dirname, 'support', 'setup-db.mts')], { stdio: 'inherit', env: process.env });
}
