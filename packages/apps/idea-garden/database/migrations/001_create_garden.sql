CREATE TABLE "idea_garden".collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name),
  UNIQUE (id, user_id)
);

CREATE TABLE "idea_garden".ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (collection_id, user_id) REFERENCES "idea_garden".collections(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id)
);

CREATE TABLE "idea_garden".tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name),
  UNIQUE (id, user_id)
);

CREATE TABLE "idea_garden".idea_tags (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idea_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (idea_id, tag_id),
  FOREIGN KEY (idea_id, user_id) REFERENCES "idea_garden".ideas(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id, user_id) REFERENCES "idea_garden".tags(id, user_id) ON DELETE CASCADE
);

CREATE INDEX ideas_user_collection_created_idx ON "idea_garden".ideas(user_id, collection_id, created_at DESC);
CREATE INDEX idea_tags_user_tag_idx ON "idea_garden".idea_tags(user_id, tag_id);

ALTER TABLE "idea_garden".collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idea_garden".ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idea_garden".tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idea_garden".idea_tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY collections_owner ON "idea_garden".collections
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY ideas_owner ON "idea_garden".ideas
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY tags_owner ON "idea_garden".tags
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY idea_tags_owner ON "idea_garden".idea_tags
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT USAGE ON SCHEMA "idea_garden" TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  "idea_garden".collections, "idea_garden".ideas, "idea_garden".tags, "idea_garden".idea_tags
  TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA "idea_garden" TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA "idea_garden" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA "idea_garden" GRANT ALL ON TABLES TO service_role;
