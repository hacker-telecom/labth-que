import { createServer, type Server } from 'node:net';

/**
 * Faux démon ClamAV pour les tests : implémente le protocole INSTREAM et
 * signale la signature EICAR (le fichier de test standard des antivirus).
 * Permet de vérifier le vrai client et tout le circuit « fichier infecté ».
 */
export const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}', '$EICAR-STANDARD-ANTIVIRUS', '-TEST-FILE!$H+H*'].join('');

export async function startFakeClamd(
  options: { port?: number } = {},
): Promise<{ port: number; close: () => Promise<void>; scans: () => number }> {
  let scans = 0;
  const server: Server = createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let command = false;
    const received: Buffer[] = [];
    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data]);
      if (!command) {
        const end = buffer.indexOf(0);
        if (end === -1) return;
        if (buffer.subarray(0, end).toString() === 'zPING') {
          socket.end('PONG\0');
          return;
        }
        if (buffer.subarray(0, end).toString() !== 'zINSTREAM') {
          socket.end('UNKNOWN COMMAND\0');
          return;
        }
        command = true;
        buffer = buffer.subarray(end + 1);
      }
      while (buffer.length >= 4) {
        const size = buffer.readUInt32BE(0);
        if (size === 0) {
          scans++;
          const content = Buffer.concat(received).toString('latin1');
          socket.end(content.includes(EICAR) ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
          return;
        }
        if (buffer.length < 4 + size) return;
        received.push(buffer.subarray(4, 4 + size));
        buffer = buffer.subarray(4 + size);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('adresse du faux clamd inconnue');
  return {
    port: address.port,
    scans: () => scans,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
