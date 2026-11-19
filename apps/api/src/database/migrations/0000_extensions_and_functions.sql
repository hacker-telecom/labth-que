-- Migration manuelle 0000 : extensions et fonctions utilisées par le schéma.
--
-- L'extension "vector" n'est pas « trusted » : seul un superutilisateur peut la
-- créer. En production elle est créée par infra/postgres/init.sql au premier
-- démarrage. Ici, IF NOT EXISTS rend l'instruction sans effet si elle existe
-- déjà, et provoque une erreur explicite sinon (pas d'échec silencieux).
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;
--> statement-breakpoint

-- UUID version 7 (RFC 9562) : 48 bits d'horodatage en millisecondes, puis
-- 74 bits aléatoires. PostgreSQL 18 fournit uuidv7() ; cette fonction couvre
-- PostgreSQL 16 et 17. L'aléa provient de gen_random_uuid() (natif depuis
-- PostgreSQL 13, pas besoin de pgcrypto).
CREATE OR REPLACE FUNCTION uuid_generate_v7() RETURNS uuid
LANGUAGE plpgsql VOLATILE PARALLEL SAFE AS $$
DECLARE
  v_bytes bytea;
BEGIN
  v_bytes := substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
             || substring(uuid_send(gen_random_uuid()) FROM 7);
  -- Version 7 dans les 4 bits de poids fort de l'octet 6.
  v_bytes := set_byte(v_bytes, 6, (b'0111' || get_byte(v_bytes, 6)::bit(4))::bit(8)::int);
  -- Variante RFC (10xx) dans les 2 bits de poids fort de l'octet 8.
  v_bytes := set_byte(v_bytes, 8, (b'10' || get_byte(v_bytes, 8)::bit(6))::bit(8)::int);
  RETURN encode(v_bytes, 'hex')::uuid;
END
$$;
--> statement-breakpoint

-- Configuration de recherche plein texte : français, insensible aux accents
-- (« integrale » trouve « intégrales »).
CREATE TEXT SEARCH CONFIGURATION fr_unaccent (COPY = pg_catalog.french);
--> statement-breakpoint
ALTER TEXT SEARCH CONFIGURATION fr_unaccent
  ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem;
