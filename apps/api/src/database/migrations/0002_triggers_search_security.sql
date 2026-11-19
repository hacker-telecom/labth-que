-- Migration manuelle 0002 : règles métier garanties par la base.
-- Ces règles sont aussi appliquées par l'API ; la base est la dernière ligne
-- de défense si un bug, un script ou une intervention manuelle les contourne.

------------------------------------------------------------------------------
-- 1. updated_at maintenu par la base
------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'updated_at'
      AND tb.table_type = 'BASE TABLE'
      AND c.table_name <> 'documents'
  LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
      t || '_set_updated_at', t);
  END LOOP;
END
$$;
--> statement-breakpoint
-- Pour les documents, seules les modifications de contenu ou de métadonnées
-- comptent : les compteurs et l'index de recherche ne changent pas updated_at.
CREATE TRIGGER documents_set_updated_at
  BEFORE UPDATE OF title, description, subject_id, semester_id, academic_year,
    exam_year, eval_type, teacher_name, duration_minutes, keywords, status,
    current_version_id, published_at, published_by, archived_at, archive_reason
  ON documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

------------------------------------------------------------------------------
-- 2. Recherche plein texte des documents
--    Poids : A titre ; B matière, enseignant, mots-clés ;
--            C description, filières, faculté, niveau, semestre ;
--            D texte extrait du fichier courant (OCR compris).
------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION documents_build_search_vector(d documents) RETURNS tsvector
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_subject text;
  v_context text;
  v_level   text;
  v_text    text;
BEGIN
  SELECT concat_ws(' ', s.name, s.code) INTO v_subject
  FROM subjects s WHERE s.id = d.subject_id;

  SELECT string_agg(DISTINCT concat_ws(' ', p.name, p.code, f.name, f.short_name), ' ')
  INTO v_context
  FROM subject_offerings o
  JOIN programs p  ON p.id = o.program_id
  JOIN faculties f ON f.id = p.faculty_id
  WHERE o.subject_id = d.subject_id AND o.semester_id = d.semester_id;

  SELECT concat_ws(' ', l.code, l.label, se.code, se.label) INTO v_level
  FROM semesters se JOIN academic_levels l ON l.id = se.level_id
  WHERE se.id = d.semester_id;

  -- Limité pour rester sous la taille maximale d'un tsvector (1 Mo).
  SELECT left(fl.extracted_text, 300000) INTO v_text
  FROM document_versions dv JOIN files fl ON fl.id = dv.file_id
  WHERE dv.id = d.current_version_id;

  RETURN setweight(to_tsvector('fr_unaccent', coalesce(d.title, '')), 'A')
      || setweight(to_tsvector('fr_unaccent', concat_ws(' ', v_subject, d.teacher_name, array_to_string(d.keywords, ' '))), 'B')
      || setweight(to_tsvector('fr_unaccent', concat_ws(' ', d.description, v_context, v_level)), 'C')
      || setweight(to_tsvector('fr_unaccent', coalesce(v_text, '')), 'D');
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION documents_search_vector_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector := documents_build_search_vector(NEW);
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER documents_search_vector
  BEFORE INSERT OR UPDATE OF title, description, subject_id, semester_id,
    teacher_name, keywords, current_version_id
  ON documents
  FOR EACH ROW EXECUTE FUNCTION documents_search_vector_trigger();
--> statement-breakpoint

-- Recalcul quand une donnée indexée change ailleurs que dans documents.
CREATE OR REPLACE FUNCTION documents_refresh_search_from_file() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE documents d SET search_vector = documents_build_search_vector(d)
  FROM document_versions dv
  WHERE dv.file_id = NEW.id AND d.current_version_id = dv.id;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER files_refresh_document_search
  AFTER UPDATE OF extracted_text ON files
  FOR EACH ROW
  WHEN (OLD.extracted_text IS DISTINCT FROM NEW.extracted_text)
  EXECUTE FUNCTION documents_refresh_search_from_file();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION documents_refresh_search_from_subject() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE documents d SET search_vector = documents_build_search_vector(d)
  WHERE d.subject_id = NEW.id;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER subjects_refresh_document_search
  AFTER UPDATE OF name, code ON subjects
  FOR EACH ROW
  WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.code IS DISTINCT FROM NEW.code)
  EXECUTE FUNCTION documents_refresh_search_from_subject();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION documents_refresh_search_from_offering() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT subject_id, semester_id FROM (
      SELECT NEW.subject_id AS subject_id, NEW.semester_id AS semester_id WHERE TG_OP <> 'DELETE'
      UNION
      SELECT OLD.subject_id, OLD.semester_id WHERE TG_OP <> 'INSERT'
    ) x
  LOOP
    UPDATE documents d SET search_vector = documents_build_search_vector(d)
    WHERE d.subject_id = r.subject_id AND d.semester_id = r.semester_id;
  END LOOP;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER subject_offerings_refresh_document_search
  AFTER INSERT OR DELETE OR UPDATE OF subject_id, program_id, semester_id
  ON subject_offerings
  FOR EACH ROW EXECUTE FUNCTION documents_refresh_search_from_offering();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION documents_refresh_search_from_program() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE documents d SET search_vector = documents_build_search_vector(d)
  FROM subject_offerings o
  WHERE o.program_id = NEW.id
    AND d.subject_id = o.subject_id AND d.semester_id = o.semester_id;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER programs_refresh_document_search
  AFTER UPDATE OF name, code ON programs
  FOR EACH ROW
  WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.code IS DISTINCT FROM NEW.code)
  EXECUTE FUNCTION documents_refresh_search_from_program();
--> statement-breakpoint

------------------------------------------------------------------------------
-- 3. Corrigés générés par IA : jamais reclassés
------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION corrections_category_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.category IS DISTINCT FROM OLD.category
     AND (OLD.category = 'IA' OR NEW.category = 'IA') THEN
    RAISE EXCEPTION 'Un corrigé IA ne peut pas changer de catégorie, et aucun corrigé ne peut devenir IA (corrigé %)', OLD.id
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'corrections_category_guard';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER corrections_category_guard
  BEFORE UPDATE OF category ON corrections
  FOR EACH ROW EXECUTE FUNCTION corrections_category_guard();
--> statement-breakpoint

------------------------------------------------------------------------------
-- 4. Workflow de modération : transitions autorisées
------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION submission_transition_allowed(
  p_from submission_status, p_to submission_status) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_from
    WHEN 'DRAFT'             THEN p_to IN ('SUBMITTED', 'ARCHIVED')
    WHEN 'SUBMITTED'         THEN p_to IN ('IN_REVIEW', 'APPROVED', 'REJECTED',
                                           'CHANGES_REQUESTED', 'DRAFT', 'ARCHIVED')
    WHEN 'IN_REVIEW'         THEN p_to IN ('APPROVED', 'REJECTED',
                                           'CHANGES_REQUESTED', 'SUBMITTED')
    WHEN 'CHANGES_REQUESTED' THEN p_to IN ('SUBMITTED', 'ARCHIVED')
    WHEN 'APPROVED'          THEN p_to = 'ARCHIVED'
    WHEN 'REJECTED'          THEN p_to = 'ARCHIVED'
    ELSE false  -- ARCHIVED est un état final
  END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION submissions_transition_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('DRAFT', 'SUBMITTED') THEN
      RAISE EXCEPTION 'Une contribution est créée en brouillon ou soumise, pas en %', NEW.status
        USING ERRCODE = 'check_violation', CONSTRAINT = 'submissions_transition_guard';
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status
        AND NOT submission_transition_allowed(OLD.status, NEW.status) THEN
    RAISE EXCEPTION 'Transition de contribution interdite : % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'submissions_transition_guard';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER submissions_transition_guard
  BEFORE INSERT OR UPDATE OF status ON submissions
  FOR EACH ROW EXECUTE FUNCTION submissions_transition_guard();
--> statement-breakpoint

------------------------------------------------------------------------------
-- 5. Journal d'audit en ajout seul
------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Le journal d''audit est en ajout seul (% interdit)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_append_only();
--> statement-breakpoint

------------------------------------------------------------------------------
-- 6. Passages accessibles à l'assistant public
--    Seule source autorisée pour la recherche sémantique publique et le RAG :
--    document publié et non archivé, version courante uniquement, corrigés
--    publiés hors IA (pour ne pas réinjecter des réponses générées).
--
--    Pas de security_barrier : il empêcherait PostgreSQL d'utiliser l'index
--    HNSW (mesuré : 88 ms contre 11 ms sur 10 000 passages) sans apporter de
--    protection, le rôle applicatif lisant de toute façon document_chunks.
--    Usage prévu (phase 9) : candidats triés par l'index HNSW sur
--    document_chunks (avec SET LOCAL hnsw.ef_search >= nombre de candidats),
--    puis jointure sur cette vue pour ne garder que les passages publics.
------------------------------------------------------------------------------
CREATE VIEW public_document_chunks AS
SELECT c.id, c.document_id, c.document_version_id, c.correction_id,
       c.chunk_no, c.page_from, c.page_to, c.content, c.embedding,
       c.embedding_model
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
LEFT JOIN corrections k ON k.id = c.correction_id
WHERE d.status = 'PUBLISHED'
  AND d.archived_at IS NULL
  AND (
        (c.document_version_id IS NOT NULL AND c.document_version_id = d.current_version_id)
     OR (c.correction_id IS NOT NULL AND k.status = 'PUBLISHED'
         AND k.archived_at IS NULL AND k.category <> 'IA')
  );
--> statement-breakpoint

------------------------------------------------------------------------------
-- 7. Paramètres IA : ligne unique créée d'office (IA désactivée par défaut)
------------------------------------------------------------------------------
INSERT INTO ai_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

------------------------------------------------------------------------------
-- 8. Droits du rôle applicatif
--    L'API se connecte avec le rôle aube_app (créé par
--    infra/postgres/init.sql), jamais avec le propriétaire du schéma.
--    Si le rôle n'existe pas, la migration échoue volontairement.
------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO aube_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aube_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM aube_app;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON public_document_chunks FROM aube_app;
--> statement-breakpoint
-- La ligne unique de paramètres IA ne se supprime pas.
REVOKE DELETE, INSERT ON ai_settings FROM aube_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO aube_app;
