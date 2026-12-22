-- name: record-bounce
-- Insert a bounce and count the bounces for the subscriber and either unsubscribe them,
WITH sub AS (
    SELECT id, uuid, email, status FROM listmonk.lm_subscribers WHERE CASE WHEN $1 != '' THEN uuid = $1::UUID ELSE email = $2 END
),
camp AS (
    SELECT id FROM listmonk.lm_campaigns WHERE $3 != '' AND uuid = $3::UUID
),
num AS (
    -- Add a +1 to include the current insertion that is happening.
    SELECT COUNT(*) + 1 AS num FROM listmonk.lm_bounces WHERE subscriber_id = (SELECT id FROM sub) AND type = $4
),
-- block1 and block2 will run when $8 = 'blocklist' and the number of bounces exceed $8.
block1 AS (
    UPDATE listmonk.lm_subscribers SET status='blocklisted'
    WHERE $9 = 'blocklist' AND (SELECT num FROM num) >= $8 AND id = (SELECT id FROM sub) AND (SELECT status FROM sub) NOT IN ('blocklisted', 'deleted')
    RETURNING id
),
block2 AS (
    UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed'
    WHERE $9 = 'unsubscribe' AND (SELECT num FROM num) >= $8 AND subscriber_id = (SELECT id FROM sub) AND (SELECT status FROM sub) NOT IN ('blocklisted', 'deleted')
    RETURNING subscriber_id, list_id
),
bounce AS (
    -- Record the bounce if the subscriber is not already blocklisted;
    INSERT INTO listmonk.lm_bounces (subscriber_id, campaign_id, type, source, meta, created_at)
    SELECT (SELECT id FROM sub), (SELECT id FROM camp), $4, $5, $6, $7
    WHERE NOT EXISTS (SELECT 1 WHERE (SELECT status FROM sub) IN ('blocklisted', 'deleted') OR (SELECT num FROM num) > $8)
    RETURNING subscriber_id
),
-- This delete will only run when $9 = 'delete' and the number of bounces exceed $8.
deleted AS (
    DELETE FROM listmonk.lm_subscribers
        WHERE $9 = 'delete' AND (SELECT num FROM num) >= $8 AND id = (SELECT id FROM sub)
        RETURNING id
)
SELECT 'bounce'::text AS kind, sub.uuid::text AS subscriber_uuid, sub.email,
    ''::text AS list_uuid, $4::text AS status, COALESCE($3, '') AS campaign_uuid,
    $5::text AS source, EXISTS (SELECT 1 FROM block1) AS blocklisted
FROM bounce b
JOIN sub ON sub.id = b.subscriber_id
WHERE (SELECT COUNT(*) FROM deleted) >= 0
UNION ALL
SELECT 'subscription'::text, sub.uuid::text, sub.email, l.uuid::text, 'unsubscribed',
    COALESCE($3, ''), ''::text, false
FROM block2
JOIN sub ON sub.id = block2.subscriber_id
JOIN listmonk.lm_lists l ON l.id = block2.list_id;

-- name: query-bounces
SELECT COUNT(*) OVER () AS total,
    listmonk.lm_bounces.id,
    listmonk.lm_bounces.type,
    listmonk.lm_bounces.source,
    listmonk.lm_bounces.meta,
    listmonk.lm_bounces.created_at,
    listmonk.lm_bounces.subscriber_id,
    listmonk.lm_subscribers.uuid AS subscriber_uuid,
    listmonk.lm_subscribers.email AS email,
    listmonk.lm_subscribers.name AS subscriber_name,
    listmonk.lm_subscribers.status as subscriber_status,
    (
        CASE WHEN listmonk.lm_bounces.campaign_id IS NOT NULL
        THEN JSON_BUILD_OBJECT('id', listmonk.lm_bounces.campaign_id, 'name', listmonk.lm_campaigns.name)
        ELSE NULL END
    ) AS campaign
FROM listmonk.lm_bounces
LEFT JOIN listmonk.lm_subscribers ON (listmonk.lm_subscribers.id = listmonk.lm_bounces.subscriber_id)
LEFT JOIN listmonk.lm_campaigns ON (listmonk.lm_campaigns.id = listmonk.lm_bounces.campaign_id)
WHERE ($1 = 0 OR listmonk.lm_bounces.id = $1)
    AND ($2 = 0 OR listmonk.lm_bounces.campaign_id = $2)
    AND ($3 = 0 OR listmonk.lm_bounces.subscriber_id = $3)
    AND ($4 = '' OR listmonk.lm_bounces.source = $4)
    AND ($5 = '' OR listmonk.lm_bounces.type = $5::listmonk.lm_bounce_type)
    AND ($8 OR EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = listmonk.lm_bounces.subscriber_id AND list_id = ANY($9::INT[])
    ))
ORDER BY %order% OFFSET $6 LIMIT (CASE WHEN $7 < 1 THEN NULL ELSE $7 END);

-- name: delete-bounces
DELETE FROM listmonk.lm_bounces WHERE (CASE WHEN $2 THEN
    ($3 = 0 OR campaign_id = $3)
    AND ($4 = '' OR source = $4)
    AND ($5 = '' OR type = $5::listmonk.lm_bounce_type)
ELSE id = ANY($1) END)
    AND ($6 OR (EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = listmonk.lm_bounces.subscriber_id AND list_id = ANY($7::INT[])
    ) AND NOT EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = listmonk.lm_bounces.subscriber_id AND NOT (list_id = ANY($7::INT[]))
    )));

-- name: delete-bounces-by-subscriber
WITH sub AS (
    SELECT id FROM listmonk.lm_subscribers WHERE CASE WHEN $1 > 0 THEN id = $1 ELSE uuid = $2 END
)
DELETE FROM listmonk.lm_bounces WHERE subscriber_id = (SELECT id FROM sub);

-- name: blocklist-bounced-subscribers
WITH subs AS (
    SELECT subscriber_id FROM listmonk.lm_bounces
    WHERE (CASE WHEN CARDINALITY($1::INT[]) > 0 THEN id = ANY($1)
    ELSE ($2 = 0 OR campaign_id = $2)
        AND ($3 = '' OR source = $3)
        AND ($4 = '' OR type = $4::listmonk.lm_bounce_type)
    END)
    AND ($5 OR (EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = listmonk.lm_bounces.subscriber_id AND list_id = ANY($6::INT[])
    ) AND NOT EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = listmonk.lm_bounces.subscriber_id AND NOT (list_id = ANY($6::INT[]))
    )))
),
b AS (
    UPDATE listmonk.lm_subscribers SET status='blocklisted', updated_at=NOW()
    WHERE id = ANY(SELECT subscriber_id FROM subs) AND status <> 'deleted'
)
UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
    WHERE subscriber_id = ANY(SELECT subscriber_id FROM subs);

