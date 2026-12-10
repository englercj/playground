CREATE TABLE account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject text NOT NULL UNIQUE,
  display_name text NOT NULL
);
CREATE TABLE asset (
  id uuid PRIMARY KEY,
  object_key text NOT NULL UNIQUE,
  url text NOT NULL UNIQUE,
  digest text NOT NULL,
  mime text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0)
);
CREATE TABLE playground (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text COLLATE "C" NOT NULL UNIQUE,
  owner_id uuid REFERENCES account,
  parent_playground_id uuid REFERENCES playground,
  title text,
  description text,
  visibility text NOT NULL CHECK (visibility IN ('public','unlisted')),
  document jsonb,
  db_bytes bigint NOT NULL CHECK (db_bytes >= 0),
  upload_bytes bigint NOT NULL DEFAULT 0 CHECK (upload_bytes >= 0),
  still_asset_id uuid REFERENCES asset,
  moderation_state text NOT NULL DEFAULT 'active' CHECK (moderation_state IN ('active','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (deleted_at IS NOT NULL OR document IS NOT NULL)
);
CREATE INDEX public_playground_order ON playground(updated_at DESC,id DESC)
  WHERE visibility='public' AND deleted_at IS NULL AND moderation_state='active';
CREATE INDEX owner_playground_order ON playground(owner_id,updated_at DESC,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX playground_parent ON playground(parent_playground_id);
CREATE TABLE playground_asset (
  playground_id uuid NOT NULL REFERENCES playground,
  asset_id uuid NOT NULL REFERENCES asset,
  path text NOT NULL,
  PRIMARY KEY(playground_id,path)
);
CREATE INDEX asset_references ON playground_asset(asset_id);
CREATE TABLE tag (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text COLLATE "C" UNIQUE NOT NULL);
CREATE TABLE playground_tag (
  playground_id uuid NOT NULL REFERENCES playground,
  tag_id uuid NOT NULL REFERENCES tag,
  PRIMARY KEY(playground_id,tag_id)
);
CREATE TABLE legacy_import (
  mysql_id bigint PRIMARY KEY,
  playground_id uuid UNIQUE NOT NULL REFERENCES playground,
  raw_digest text,
  source_digest text NOT NULL
);
CREATE TABLE legacy_tag (mysql_id bigint PRIMARY KEY, tag_id uuid NOT NULL REFERENCES tag);
CREATE TABLE cloud_save (account_id uuid NOT NULL REFERENCES account, saved_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX cloud_save_time ON cloud_save(account_id,saved_at);
