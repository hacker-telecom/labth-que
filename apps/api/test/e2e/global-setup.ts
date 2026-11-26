import { type ChildProcess, spawn } from 'node:child_process';
import type { TestProject } from 'vitest/node';
import setupDatabase from '../db/global-setup.js';

declare module 'vitest' {
  export interface ProvidedContext {
    s3Endpoint: string;
  }
}

/**
 * Tests de bout en bout : base vierge (comme test:db) et stockage S3.
 * TEST_S3_ENDPOINT pointe sur un MinIO (CI) ; sinon un émulateur S3 local
 * (moto_server) est lancé pour la durée des tests.
 */
export default async function setup(project: TestProject) {
  await setupDatabase(project);

  let moto: ChildProcess | undefined;
  let endpoint = process.env.TEST_S3_ENDPOINT;
  if (!endpoint) {
    const port = 5055;
    moto = spawn('moto_server', ['-p', String(port)], { stdio: 'ignore' });
    endpoint = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 50; i++) {
      try {
        await fetch(endpoint);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }
  project.provide('s3Endpoint', endpoint);
  return () => {
    moto?.kill();
  };
}
