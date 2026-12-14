-- T6 • Banco descartável de scripts/check.sh, após os testes e antes do dump.
BEGIN;

INSERT INTO public.projects (id, original_origin, name, archived, alerts_paused)
VALUES ('53000000-0000-4000-8000-000000000150', 'http://127.0.0.1:53153',
        'Restauração T6', false, false);

INSERT INTO public.installations (id, project_id)
VALUES ('53000000-0000-4000-8000-000000000153', '53000000-0000-4000-8000-000000000150');

INSERT INTO public.incidents (id, project_id, hostname, opened_at)
VALUES
    ('53000000-0000-4000-8000-000000000161', '53000000-0000-4000-8000-000000000150',
     'accepted.test', '2025-03-01 12:00:00+00'),
    ('53000000-0000-4000-8000-000000000162', '53000000-0000-4000-8000-000000000150',
     'uncertain.test', '2025-03-01 12:01:00+00'),
    ('53000000-0000-4000-8000-000000000163', '53000000-0000-4000-8000-000000000150',
     'pending.test', '2025-03-01 12:02:00+00');

-- A reserva anterior ao SMTP impede novo envio mesmo sem confirmação ou recibo.
WITH reserved AS (
    INSERT INTO public.outbox
        (id, incident_id, installation_id, type, created_at, attempted_at, sent_at)
    VALUES
        ('53000000-0000-4000-8000-000000000171', '53000000-0000-4000-8000-000000000161',
         '53000000-0000-4000-8000-000000000153', 'initial',
         '2025-03-01 12:00:01+00', '2025-03-01 12:00:02+00', '2025-03-01 12:00:03+00'),
        ('53000000-0000-4000-8000-000000000172', '53000000-0000-4000-8000-000000000162',
         '53000000-0000-4000-8000-000000000153', 'initial',
         '2025-03-01 12:01:01+00', '2025-03-01 12:01:02+00', NULL),
        ('53000000-0000-4000-8000-000000000173', '53000000-0000-4000-8000-000000000163',
         '53000000-0000-4000-8000-000000000153', 'initial',
         '2025-03-01 12:02:01+00', '2025-03-01 12:02:02+00', NULL)
    RETURNING id, attempted_at
)
INSERT INTO public.notification_attempts
    (outbox_id, token, recipient, attempted_at, state, via, reason, receipt_at)
SELECT r.id, a.token::uuid, 'owner@example.test', r.attempted_at, a.state, a.via, a.reason, NULL
FROM reserved r
JOIN (VALUES
    ('53000000-0000-4000-8000-000000000171', '53000000-0000-4000-8000-000000000181', 'accepted', 'smtp', NULL),
    ('53000000-0000-4000-8000-000000000172', '53000000-0000-4000-8000-000000000182', 'uncertain', NULL, 'transport'),
    ('53000000-0000-4000-8000-000000000173', '53000000-0000-4000-8000-000000000183', 'pending', NULL, NULL)
) AS a(outbox_id, token, state, via, reason) ON a.outbox_id::uuid = r.id;

COMMIT;
