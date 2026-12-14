-- T6 • Executar como postgres no banco descartável da imagem após prepareExample.
DO $fixture$
DECLARE
    original CONSTANT text := 'http://127.0.0.1:4330';
    event_uuid CONSTANT uuid := '18300000-0000-4000-8000-000000000153';
    installation_uuid uuid;
    project_origin text;
BEGIN
    SELECT i.id, p.original_origin INTO STRICT installation_uuid, project_origin
    FROM public.installations i
    JOIN public.projects p ON p.id = i.project_id;

    IF project_origin IS DISTINCT FROM original THEN
        RAISE EXCEPTION 'Origem inesperada para o ensaio da imagem';
    END IF;

    LOCK TABLE public.observations IN SHARE ROW EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.observations) THEN
        RAISE EXCEPTION 'O ensaio da imagem exige uma tabela de observações vazia';
    END IF;

    INSERT INTO public.observations (installation_id, source, event_id, payload)
    VALUES (installation_uuid, 'runtime', event_uuid, jsonb_build_object(
        'schemaVersion', 1,
        'eventId', event_uuid,
        'installationId', installation_uuid,
        'source', 'runtime',
        'artifactVersion', '1.1.0',
        'context', 'http',
        'origin', original,
        'pagePath', '/vendas'
    ));

    IF NOT EXISTS (
        SELECT 1 FROM public.jobs
        WHERE installation_id = installation_uuid AND source = 'runtime'
          AND event_id = event_uuid AND status = 'pending' AND attempts = 0
    ) THEN
        RAISE EXCEPTION 'O gatilho não gerou o job pendente esperado';
    END IF;
END;
$fixture$;
