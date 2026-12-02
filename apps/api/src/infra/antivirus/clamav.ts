import { connect } from 'node:net';

export type ScanResult = { clean: true } | { clean: false; signature: string };

const CHUNK_SIZE = 64 * 1024;

/**
 * Analyse d'un contenu par le démon ClamAV (clamd), protocole INSTREAM :
 * « zINSTREAM\0 », puis des blocs <longueur sur 4 octets><données>, puis un
 * bloc de longueur 0. Réponse : « stream: OK » ou « stream: <signature> FOUND ».
 * Toute autre réponse (erreur, taille dépassée, délai) lève une exception :
 * un fichier n'est JAMAIS considéré sain par défaut.
 */
export function scanWithClamd(
  content: Buffer,
  options: { host: string; port: number; timeoutMs?: number },
): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: options.host, port: options.port });
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error('ClamAV : délai dépassé'));
    }, options.timeoutMs ?? 60_000);
    let response = '';

    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < content.length; offset += CHUNK_SIZE) {
        const chunk = content.subarray(offset, offset + CHUNK_SIZE);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4));
    });
    socket.on('data', (data) => {
      response += data.toString('utf8');
    });
    socket.on('error', (error) => {
      clearTimeout(timeout);
      reject(new Error(`ClamAV injoignable : ${error.message}`));
    });
    socket.on('close', () => {
      clearTimeout(timeout);
      const line = response.replace(/\0/g, '').trim();
      if (/^stream: OK$/.test(line)) {
        resolve({ clean: true });
        return;
      }
      const found = /^stream: (.+) FOUND$/.exec(line);
      if (found) {
        resolve({ clean: false, signature: found[1].slice(0, 200) });
        return;
      }
      reject(new Error(`ClamAV : réponse inattendue « ${line.slice(0, 200)} »`));
    });
  });
}

/**
 * Le démon répond-il ? (commande « zPING », réponse « PONG »). Au démarrage, ClamAV
 * charge ses signatures pendant plusieurs minutes sans accepter de connexion.
 */
export function pingClamd(options: { host: string; port: number; timeoutMs?: number }): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: options.host, port: options.port });
    let response = '';
    const finish = (ok: boolean) => {
      clearTimeout(timeout);
      socket.destroy();
      resolve(ok);
    };
    const timeout = setTimeout(() => finish(false), options.timeoutMs ?? 5_000);
    socket.on('connect', () => socket.write('zPING\0'));
    socket.on('data', (data) => {
      response += data.toString('latin1');
      if (response.includes('\0')) finish(response.replace(/\0/g, '').trim() === 'PONG');
    });
    socket.on('error', () => finish(false));
    socket.on('end', () => finish(response.replace(/\0/g, '').trim() === 'PONG'));
  });
}
