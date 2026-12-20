CREATE TABLE IF NOT EXISTS tenant (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE NOT NULL, name text NOT NULL,
 demo boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true
);
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS vision text;
CREATE TABLE IF NOT EXISTS org_unit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL REFERENCES tenant,
 name text NOT NULL, parent uuid, UNIQUE(tenant,id), FOREIGN KEY (tenant,parent) REFERENCES org_unit(tenant,id)
);
ALTER TABLE org_unit ADD COLUMN IF NOT EXISTS display jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS account (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL REFERENCES tenant, name text NOT NULL,
 email text NOT NULL, password text NOT NULL, active boolean NOT NULL DEFAULT true,
 UNIQUE(tenant,id), UNIQUE(tenant,email)
);
CREATE TABLE IF NOT EXISTS membership (
 tenant uuid NOT NULL, person uuid NOT NULL, unit uuid NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','manager','editor','reader')),
 PRIMARY KEY(tenant,person,unit),
 FOREIGN KEY (tenant,person) REFERENCES account(tenant,id),
 FOREIGN KEY (tenant,unit) REFERENCES org_unit(tenant,id)
);
CREATE TABLE IF NOT EXISTS session (
 token text PRIMARY KEY, person uuid NOT NULL REFERENCES account, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS item (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL, unit uuid NOT NULL, owner uuid NOT NULL,
 kind text NOT NULL, title text NOT NULL, status text NOT NULL, period text NOT NULL, data jsonb NOT NULL,
 archived boolean NOT NULL DEFAULT false, version int NOT NULL DEFAULT 1,
 UNIQUE(tenant,id),
 FOREIGN KEY (tenant,unit) REFERENCES org_unit(tenant,id),
 FOREIGN KEY (tenant,owner) REFERENCES account(tenant,id)
);
CREATE TABLE IF NOT EXISTS link (
 tenant uuid NOT NULL, source uuid NOT NULL, target uuid NOT NULL, PRIMARY KEY(tenant,source,target),
 FOREIGN KEY(tenant,source) REFERENCES item(tenant,id), FOREIGN KEY(tenant,target) REFERENCES item(tenant,id),
 CHECK(source<>target)
);
CREATE TABLE IF NOT EXISTS checkin (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL, item uuid NOT NULL, author uuid NOT NULL,
 at timestamptz NOT NULL DEFAULT now(), value double precision, status text NOT NULL, confidence int, note text NOT NULL,
 FOREIGN KEY(tenant,item) REFERENCES item(tenant,id), FOREIGN KEY(tenant,author) REFERENCES account(tenant,id)
);
ALTER TABLE item ADD COLUMN IF NOT EXISTS stato jsonb;
ALTER TABLE item ADD COLUMN IF NOT EXISTS position bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE checkin ADD COLUMN IF NOT EXISTS definition jsonb;
UPDATE checkin c SET definition = i.data - 'value' - 'interpretation' FROM item i WHERE c.tenant=i.tenant AND c.item=i.id AND c.definition IS NULL;
CREATE INDEX IF NOT EXISTS timeline ON checkin(tenant,item,at);
CREATE TABLE IF NOT EXISTS audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant uuid NOT NULL REFERENCES tenant,
 actor uuid REFERENCES account, at timestamptz NOT NULL DEFAULT clock_timestamp(), action text NOT NULL, subject uuid NOT NULL, snapshot jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS revisions ON audit(tenant,subject,at);
CREATE TABLE IF NOT EXISTS org_plan (tenant uuid PRIMARY KEY REFERENCES tenant, revision integer NOT NULL, project jsonb NOT NULL);

ALTER TABLE account ADD COLUMN IF NOT EXISTS avatar text;
CREATE TABLE IF NOT EXISTS item_unit (
 tenant uuid NOT NULL, item uuid NOT NULL, unit uuid NOT NULL, position int NOT NULL,
 PRIMARY KEY(tenant,item,unit),
 FOREIGN KEY(tenant,item) REFERENCES item(tenant,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant,unit) REFERENCES org_unit(tenant,id)
);
CREATE TABLE IF NOT EXISTS item_owner (
 tenant uuid NOT NULL, item uuid NOT NULL, person uuid NOT NULL, position int NOT NULL,
 PRIMARY KEY(tenant,item,person),
 FOREIGN KEY(tenant,item) REFERENCES item(tenant,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant,person) REFERENCES account(tenant,id)
);

CREATE TABLE IF NOT EXISTS ai_settings (
 tenant uuid NOT NULL, person uuid NOT NULL, secret text NOT NULL,
 revision uuid NOT NULL DEFAULT gen_random_uuid(), options jsonb NOT NULL,
 PRIMARY KEY (tenant,person), FOREIGN KEY (tenant,person) REFERENCES account(tenant,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS ai_thread (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL, person uuid NOT NULL,
 context jsonb NOT NULL, messages jsonb NOT NULL, touched timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (tenant,person) REFERENCES ai_settings(tenant,person) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ai_history ON ai_thread(tenant,person,touched);

CREATE TABLE IF NOT EXISTS project_document (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant uuid NOT NULL, project uuid NOT NULL,
 title text NOT NULL, url text, contents bytea, created timestamptz NOT NULL DEFAULT now(),
 CHECK ((url IS NULL) <> (contents IS NULL)),
 FOREIGN KEY(tenant,project) REFERENCES item(tenant,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS project_files ON project_document(tenant,project,created);
