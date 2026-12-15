BEGIN;
ALTER TABLE public.policy_history
  DROP CONSTRAINT policy_history_page_destination_check,
  ADD CONSTRAINT policy_history_page_destination_check CHECK (page_destination IN ('/','/vendas') OR page_destination COLLATE "C" ~ '^/pagina/[a-z0-9][a-z0-9_-]{0,63}$');
ALTER TABLE public.cta_history
  DROP CONSTRAINT cta_history_destination_check,
  ADD CONSTRAINT cta_history_destination_check CHECK (destination IN ('/checkout','/checkout/basico','/checkout/premium') OR destination COLLATE "C" ~ '^/oferta/[a-z0-9][a-z0-9_-]{0,63}$');
ALTER TABLE public.execution_attempts
  DROP CONSTRAINT execution_attempts_check1,
  ADD CONSTRAINT execution_attempts_check1 CHECK ((action='page' AND cta IS NULL AND cta_revision IS NULL AND (destination IN ('/','/vendas') OR destination COLLATE "C" ~ '^/pagina/[a-z0-9][a-z0-9_-]{0,63}$'))
    OR (action='conversion' AND cta IS NOT NULL AND cta_revision IS NOT NULL
      AND cta IN ('/checkout','/checkout/basico','/checkout/premium')
      AND (destination IN ('/checkout','/checkout/basico','/checkout/premium') OR destination COLLATE "C" ~ '^/oferta/[a-z0-9][a-z0-9_-]{0,63}$')));
COMMIT;
