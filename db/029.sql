BEGIN;

-- O hash aleatório identifica uma encarnação do vínculo, não o UUID de sessão.
CREATE UNIQUE INDEX IF NOT EXISTS active_session_proof_key
  ON public.active_session_links(project_id,installation_id,origin,session_hash);

CREATE TABLE IF NOT EXISTS public.execution_attempts (
  attempt_id uuid PRIMARY KEY,
  project_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  origin text NOT NULL,
  session_hash text NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  page_id uuid NOT NULL,
  path text NOT NULL CHECK (path IN ('/','/vendas')),
  original text NOT NULL,
  action text NOT NULL CHECK (action IN ('page','conversion')),
  category text NOT NULL CHECK (category IN ('paid','organic','referral','unknown','unavailable')),
  cta text,
  destination text NOT NULL,
  page_revision uuid NOT NULL,
  cta_revision uuid,
  policy_revision uuid NOT NULL,
  percentage_revision uuid NOT NULL,
  eligible boolean NOT NULL,
  selected boolean NOT NULL,
  percentage smallint CHECK (percentage BETWEEN 0 AND 100 AND percentage % 10 = 0),
  evaluated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (project_id,installation_id,origin,session_hash)
    REFERENCES public.active_session_links(project_id,installation_id,origin,session_hash) ON DELETE CASCADE,
  FOREIGN KEY (project_id,page_id) REFERENCES public.pages(project_id,id) ON DELETE CASCADE,
  CHECK (origin <> original AND origin ~ '^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}$'
    AND original ~ '^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}$'
    AND split_part(origin,':',3)::integer <= 65535 AND split_part(origin,':',3) <> '80'
    AND split_part(original,':',3)::integer <= 65535 AND split_part(original,':',3) <> '80'),
  CHECK ((action='page' AND cta IS NULL AND cta_revision IS NULL AND destination IN ('/','/vendas'))
    OR (action='conversion' AND cta IS NOT NULL AND cta_revision IS NOT NULL
      AND cta IN ('/checkout','/checkout/basico','/checkout/premium')
      AND destination IN ('/checkout','/checkout/basico','/checkout/premium'))),
  CHECK (category <> 'unavailable' OR percentage IS NULL),
  CHECK (NOT selected OR (eligible AND percentage IS NOT NULL AND percentage > 0)),
  CHECK (NOT eligible OR percentage IS DISTINCT FROM 100 OR selected),
  CHECK (evaluated_at < expires_at AND expires_at-evaluated_at <= interval '24 hours')
);
CREATE INDEX IF NOT EXISTS execution_attempts_expiry_idx ON public.execution_attempts(expires_at);
CREATE INDEX IF NOT EXISTS execution_session_idx
  ON public.execution_attempts(project_id,installation_id,origin,session_hash);
CREATE INDEX IF NOT EXISTS execution_page_idx ON public.execution_attempts(project_id,page_id);

-- O destino é fixo na tentativa. A ordem não depende de empates no relógio.
CREATE TABLE IF NOT EXISTS public.execution_events (
  attempt_id uuid NOT NULL REFERENCES public.execution_attempts(attempt_id) ON DELETE CASCADE,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 4),
  kind text NOT NULL,
  occurred_at timestamptz NOT NULL,
  status smallint,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (attempt_id,ordinal),
  UNIQUE (attempt_id,kind),
  CHECK ((kind IN ('navigation','click','pageDeadline','uncertain') AND status IS NULL)
    OR (kind='redirect' AND status IS NOT DISTINCT FROM 303)
    OR (kind='destination' AND status IS NOT NULL AND status IN (200,503)))
);
COMMIT;
