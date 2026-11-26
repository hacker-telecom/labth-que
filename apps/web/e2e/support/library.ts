/**
 * Prépare une bibliothèque de test par l'API réelle (connexion, structure,
 * dépôts), puis attend que le worker ait analysé et publié chaque fichier.
 * Les fichiers sont ceux des tests de l'API (apps/api/test/fixtures).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ACCOUNTS } from './accounts';

const fixtures = path.join(__dirname, '..', '..', '..', 'api', 'test', 'fixtures');

export const LIBRARY = {
  faculty: 'Faculté des sciences et techniques (essai)',
  programs: ['Physique', 'Chimie', 'Gestion'],
  documents: {
    thermo: 'Examen final de thermodynamique',
    electro: 'Rattrapage d’électromagnétisme',
    compta: 'Devoir de comptabilité générale',
    proba: 'TD de probabilités',
  },
};

export interface Library {
  ids: Record<string, string>;
  documents: Record<keyof typeof LIBRARY.documents, string>;
}

class Client {
  private cookie = '';
  constructor(private readonly api: string, private readonly origin: string) {}

  async call(method: string, url: string, body?: unknown | FormData): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { origin: this.origin, cookie: this.cookie };
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${this.api}${url}`, { method, headers, body: payload });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${text}`);
    return text ? JSON.parse(text) : {};
  }
}

export async function prepareLibrary(api = 'http://localhost:3000', origin = 'http://localhost:3001'): Promise<Library> {
  const client = new Client(api, origin);
  await client.call('POST', '/api/auth/login', { email: ACCOUNTS.admin.email, password: ACCOUNTS.admin.password });
  const create = async (entity: string, body: object) =>
    (await client.call('POST', `/api/admin/academic/${entity}`, body)).id as string;

  const ids: Record<string, string> = {};
  ids.faculty = await create('faculties', { kind: 'FACULTE', name: LIBRARY.faculty });
  for (const name of LIBRARY.programs) ids[name] = await create('programs', { facultyId: ids.faculty, name });
  ids.level = await create('levels', { code: 'L2-ESSAI', label: 'Licence 2' });
  ids.semester = await create('semesters', { levelId: ids.level, code: 'S3', label: 'Semestre 3' });
  for (const [key, name] of [
    ['thermo', 'Thermodynamique'],
    ['electro', 'Électromagnétisme'],
    ['compta', 'Comptabilité générale'],
    ['proba', 'Probabilités'],
  ]) {
    ids[key] = await create('subjects', { name });
  }
  for (const [subject, program] of [
    ['thermo', 'Physique'],
    ['thermo', 'Chimie'],
    ['electro', 'Physique'],
    ['compta', 'Gestion'],
    ['proba', 'Physique'],
  ]) {
    await create('offerings', { subjectId: ids[subject], programId: ids[program], semesterId: ids.semester });
  }

  const upload = async (file: string, mime: string, fields: Record<string, string>) => {
    const form = new FormData();
    form.set('file', new Blob([readFileSync(path.join(fixtures, file))], { type: mime }), file);
    for (const [k, v] of Object.entries({ semesterId: ids.semester, academicYear: '2024-2025', examYear: '2025', ...fields })) {
      form.set(k, v);
    }
    const result = await client.call('POST', '/api/admin/documents', form);
    return (result.document as { id: string }).id;
  };

  const documents = {
    thermo: await upload('sujet-texte.pdf', 'application/pdf', {
      title: LIBRARY.documents.thermo,
      subjectId: ids.thermo,
      evalType: 'EXAMEN_FINAL',
      teacherName: 'Dr Ouattara',
      durationMinutes: '120',
    }),
    electro: await upload('sujet-scanne.pdf', 'application/pdf', {
      title: LIBRARY.documents.electro,
      subjectId: ids.electro,
      evalType: 'RATTRAPAGE',
    }),
    compta: await upload('sujet.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', {
      title: LIBRARY.documents.compta,
      subjectId: ids.compta,
      evalType: 'DEVOIR_SURVEILLE',
    }),
    proba: await upload('td-photo.png', 'image/png', {
      title: LIBRARY.documents.proba,
      subjectId: ids.proba,
      evalType: 'TRAVAUX_DIRIGES',
    }),
  };

  // Le worker analyse, extrait (OCR compris) puis publie : on attend la publication.
  for (const id of Object.values(documents)) {
    for (let i = 0; ; i++) {
      const doc = await client.call('GET', `/api/admin/documents/${id}`);
      if (doc.status === 'PUBLISHED') break;
      if (doc.status === 'REJECTED' || i > 240) throw new Error(`Document ${id} non publié : ${JSON.stringify(doc.versions)}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return { ids, documents };
}
