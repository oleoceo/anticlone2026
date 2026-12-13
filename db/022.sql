-- Página e conversão, cada qual na ordem pago, orgânico, referência, desconhecido.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS percentage_revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS protection_rates smallint[] NOT NULL
    DEFAULT ARRAY[0,0,0,0,0,0,0,0]::smallint[]
    CHECK (array_dims(protection_rates) IS NOT DISTINCT FROM '[1:8]'
       AND protection_rates <@ ARRAY[0,10,20,30,40,50,60,70,80,90,100]::smallint[]);
