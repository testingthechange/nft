BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS ajine_private.collection1_artwork_versions (
 pair_sha256 text PRIMARY KEY CHECK (pair_sha256 ~ '^[a-f0-9]{64}$'),
 character_code text NOT NULL,
 artwork_version text NOT NULL,
 front_bytes bytea NOT NULL CHECK (octet_length(front_bytes)>0),
 back_bytes bytea NOT NULL CHECK (octet_length(back_bytes)>0),
 pair_data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ajine_private.collection1_artwork_serial_ranges (
 release_code text NOT NULL,
 first_sequence bigint NOT NULL CHECK (first_sequence>0),
 last_sequence bigint NOT NULL CHECK (last_sequence>=first_sequence),
 pair_sha256 text NOT NULL REFERENCES ajine_private.collection1_artwork_versions(pair_sha256),
 PRIMARY KEY (release_code,first_sequence),
 EXCLUDE USING gist (int8range(first_sequence,last_sequence,'[]') WITH &&, (release_code::text) WITH =) 
);
COMMIT;
