import { createServer } from 'node:net';
import { EICAR, startFakeClamd } from '../../../test/e2e/support/fake-clamd.js';
import { scanWithClamd } from './clamav.js';

describe('Client ClamAV (protocole INSTREAM)', () => {
  it('distingue un contenu sain d’un contenu infecté, même découpé en plusieurs blocs', async () => {
    const clamd = await startFakeClamd();
    try {
      const options = { host: '127.0.0.1', port: clamd.port };
      expect(await scanWithClamd(Buffer.alloc(200_000, 'a'), options)).toEqual({ clean: true });
      const infected = Buffer.concat([Buffer.alloc(100_000, 'b'), Buffer.from(EICAR), Buffer.alloc(10)]);
      expect(await scanWithClamd(infected, options)).toEqual({ clean: false, signature: 'Eicar-Test-Signature' });
    } finally {
      await clamd.close();
    }
  });

  it('ne considère jamais un fichier sain en cas de doute', async () => {
    const odd = createServer((socket) => {
      socket.on('data', () => undefined);
      socket.end('INSTREAM size limit exceeded. ERROR\0');
    });
    await new Promise<void>((r) => odd.listen(0, '127.0.0.1', r));
    const port = (odd.address() as { port: number }).port;
    await expect(scanWithClamd(Buffer.from('x'), { host: '127.0.0.1', port, timeoutMs: 3000 })).rejects.toThrow(/réponse inattendue/);
    odd.close();

    // Port fermé : antivirus injoignable.
    const closed = createServer();
    await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
    const closedPort = (closed.address() as { port: number }).port;
    await new Promise<void>((r) => closed.close(() => r()));
    await expect(scanWithClamd(Buffer.from('x'), { host: '127.0.0.1', port: closedPort, timeoutMs: 3000 })).rejects.toThrow(/injoignable/);
  });
});
