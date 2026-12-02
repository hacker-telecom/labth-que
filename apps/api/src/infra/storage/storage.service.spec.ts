import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service.js';

const config = new ConfigService({
  S3_BUCKET: 'aube-essai',
  S3_ENDPOINT: 'http://127.0.0.1:1',
  S3_REGION: 'us-east-1',
  S3_FORCE_PATH_STYLE: true,
  S3_ACCESS_KEY_ID: 'cle',
  S3_SECRET_ACCESS_KEY: 'secret',
});

function withFakeClient(responses: (() => unknown)[]) {
  const storage = new StorageService(config as never);
  const calls: string[] = [];
  const send = vi.fn(async (command: { constructor: { name: string } }) => {
    calls.push(command.constructor.name);
    const next = responses.shift();
    if (!next) throw new Error('appel inattendu');
    return next();
  });
  (storage as unknown as { client: { send: typeof send } }).client = { send };
  return { storage, calls };
}
const unreachable = () => {
  throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
};
const notFound = () => {
  throw Object.assign(new Error('NotFound'), { $metadata: { httpStatusCode: 404 } });
};

describe('Stockage : compartiment au démarrage', () => {
  it('attend que le service réponde, puis crée le compartiment absent', async () => {
    const { storage, calls } = withFakeClient([unreachable, unreachable, notFound, () => ({})]);
    await storage.ensureBucket(5, 1);
    expect(calls).toEqual(['HeadBucketCommand', 'HeadBucketCommand', 'HeadBucketCommand', 'CreateBucketCommand']);
  });

  it('abandonne après le nombre de tentatives prévu', async () => {
    const { storage } = withFakeClient([unreachable, unreachable]);
    await expect(storage.ensureBucket(2, 1)).rejects.toThrow('ECONNREFUSED');
  });

  it('un dépôt attend la vérification du compartiment, et la relance si elle avait échoué', async () => {
    const { storage, calls } = withFakeClient([unreachable, () => ({}), () => ({})]);
    (storage as unknown as { bucketReady: Promise<void> }).bucketReady = Promise.reject(new Error('échec initial'));
    await expect(storage.put('a', Buffer.from('x'), 'text/plain')).rejects.toThrow('échec initial');
    // Le dépôt suivant revérifie le compartiment (1er essai en échec, 2e réussi), puis enregistre.
    await storage.put('a', Buffer.from('x'), 'text/plain');
    expect(calls).toEqual(['HeadBucketCommand', 'HeadBucketCommand', 'PutObjectCommand']);
  });
});
