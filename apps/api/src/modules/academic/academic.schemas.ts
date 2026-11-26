import { z } from 'zod';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();
const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'lettres minuscules sans accents, chiffres et tirets uniquement')
  .max(120);
const code = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'lettres, chiffres, points et tirets uniquement')
  .max(20);
const sortOrder = z.coerce.number().int().min(0).max(10_000);

export const facultyKindSchema = z.enum(['FACULTE', 'ECOLE', 'INSTITUT']);

export const createFacultySchema = z.object({
  kind: facultyKindSchema,
  name: text(2, 200),
  shortName: optionalText(30),
  slug: slug.optional(),
  description: optionalText(2000),
  sortOrder: sortOrder.default(0),
});
export const updateFacultySchema = createFacultySchema.partial().extend({ isActive: z.boolean().optional() });

export const createProgramSchema = z.object({
  facultyId: z.uuid(),
  name: text(2, 200),
  code: optionalText(30),
  slug: slug.optional(),
  description: optionalText(2000),
  sortOrder: sortOrder.default(0),
});
export const updateProgramSchema = createProgramSchema.partial().extend({ isActive: z.boolean().optional() });

export const createLevelSchema = z.object({
  code,
  label: text(1, 100),
  cycle: optionalText(50),
  sortOrder: sortOrder.default(0),
});
export const updateLevelSchema = createLevelSchema.partial().extend({ isActive: z.boolean().optional() });

export const createSemesterSchema = z.object({
  levelId: z.uuid(),
  code,
  label: text(1, 100),
  sortOrder: sortOrder.default(0),
});
export const updateSemesterSchema = createSemesterSchema.partial().extend({ isActive: z.boolean().optional() });

export const createSubjectSchema = z.object({
  name: text(2, 200),
  code: optionalText(30),
  slug: slug.optional(),
  description: optionalText(2000),
});
export const updateSubjectSchema = createSubjectSchema.partial().extend({ isActive: z.boolean().optional() });

export const createOfferingSchema = z.object({
  subjectId: z.uuid(),
  programId: z.uuid(),
  semesterId: z.uuid(),
});

export const academicEntitySchema = z.enum(['faculties', 'programs', 'levels', 'semesters', 'subjects', 'offerings']);
export type AcademicEntity = z.infer<typeof academicEntitySchema>;

export const impactSchema = z.object({
  counts: z.object({
    programs: z.number().int().optional(),
    semesters: z.number().int().optional(),
    offerings: z.number().int().optional(),
    documents: z.number().int(),
    /** Sujets qui ne seraient plus rattachés à aucune filière. */
    orphanedDocuments: z.number().int(),
  }),
  canDelete: z.boolean(),
  /** Pourquoi la suppression est impossible, en français ; null si elle l'est. */
  blockingReason: z.string().nullable(),
  /** Ce que la suppression entraînerait (rattachements supprimés avec l'élément). */
  consequences: z.array(z.string()),
});
export type Impact = z.infer<typeof impactSchema>;

// ---------------------------------------------------------------------------
// Réponses

const base = {
  id: z.uuid(),
  isActive: z.boolean(),
  archivedAt: z.iso.datetime().nullable(),
};

export const facultyOut = z.object({
  ...base,
  kind: facultyKindSchema,
  name: z.string(),
  shortName: z.string().nullable(),
  slug: z.string(),
  description: z.string().nullable(),
  sortOrder: z.number().int(),
});
export const programOut = z.object({
  ...base,
  facultyId: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  slug: z.string(),
  description: z.string().nullable(),
  sortOrder: z.number().int(),
});
export const levelOut = z.object({
  ...base,
  code: z.string(),
  label: z.string(),
  cycle: z.string().nullable(),
  sortOrder: z.number().int(),
});
export const semesterOut = z.object({
  ...base,
  levelId: z.uuid(),
  code: z.string(),
  label: z.string(),
  sortOrder: z.number().int(),
});
export const subjectOut = z.object({
  ...base,
  name: z.string(),
  code: z.string().nullable(),
  slug: z.string(),
  description: z.string().nullable(),
});
export const offeringOut = z.object({
  ...base,
  subjectId: z.uuid(),
  programId: z.uuid(),
  semesterId: z.uuid(),
});

/** Instantané complet pour l'administration (quelques centaines de lignes au plus). */
export const structureSnapshotSchema = z.object({
  faculties: z.array(facultyOut),
  programs: z.array(programOut),
  levels: z.array(levelOut),
  semesters: z.array(semesterOut),
  subjects: z.array(subjectOut),
  offerings: z.array(offeringOut),
});

export const publicTreeSchema = z.object({
  faculties: z.array(
    z.object({
      id: z.uuid(),
      kind: facultyKindSchema,
      name: z.string(),
      shortName: z.string().nullable(),
      slug: z.string(),
      programs: z.array(z.object({ id: z.uuid(), name: z.string(), code: z.string().nullable(), slug: z.string() })),
    }),
  ),
});

export const publicProgramSchema = z.object({
  faculty: z.object({ id: z.uuid(), kind: facultyKindSchema, name: z.string(), shortName: z.string().nullable(), slug: z.string() }),
  program: z.object({ id: z.uuid(), name: z.string(), code: z.string().nullable(), slug: z.string(), description: z.string().nullable() }),
  levels: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      label: z.string(),
      semesters: z.array(
        z.object({
          id: z.uuid(),
          code: z.string(),
          label: z.string(),
          subjects: z.array(z.object({ id: z.uuid(), name: z.string(), code: z.string().nullable(), slug: z.string() })),
        }),
      ),
    }),
  ),
});
