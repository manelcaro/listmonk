-- subscribers
-- name: get-subscriber
-- Get a single subscriber by id or UUID or email.
SELECT * FROM listmonk.lm_subscribers WHERE
    CASE
        WHEN $1 > 0 THEN id = $1
        WHEN $2 != '' THEN uuid = $2::UUID
        WHEN $3 != '' THEN email = $3
    END;

-- name: has-subscriber-list
-- Used for checking access permission by list.
SELECT s.id AS subscriber_id,
    EXISTS (SELECT 1 FROM listmonk.lm_subscriber_lists sl WHERE sl.subscriber_id = s.id AND sl.list_id = ANY($2))
    AND (NOT $3 OR NOT EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists sl WHERE sl.subscriber_id = s.id AND NOT (sl.list_id = ANY($2))
    )) AS has
FROM listmonk.lm_subscribers s WHERE s.id = ANY($1);

-- name: get-subscribers-by-emails
-- Get subscribers by emails.
SELECT * FROM listmonk.lm_subscribers WHERE email=ANY($1);

-- name: get-subscriber-lists
WITH sub AS (
    SELECT id FROM listmonk.lm_subscribers WHERE CASE WHEN $1 > 0 THEN id = $1 ELSE uuid = $2 END
)
SELECT * FROM listmonk.lm_lists
    LEFT JOIN listmonk.lm_subscriber_lists ON (listmonk.lm_lists.id = listmonk.lm_subscriber_lists.list_id)
    WHERE subscriber_id = (SELECT id FROM sub)
    -- Optional list IDs or UUIDs to filter.
    AND (CASE WHEN CARDINALITY($3::INT[]) > 0 THEN id = ANY($3::INT[])
          WHEN CARDINALITY($4::UUID[]) > 0 THEN uuid = ANY($4::UUID[])
          ELSE TRUE
    END)
    AND (CASE WHEN $5 != '' THEN listmonk.lm_subscriber_lists.status = $5::listmonk.lm_subscription_status ELSE TRUE END)
    AND (CASE WHEN $6 != '' THEN listmonk.lm_lists.optin = $6::listmonk.lm_list_optin ELSE TRUE END)
    ORDER BY id;

-- name: get-subscriber-lists-lazy
-- Get lists associations of subscribers given a list of subscriber IDs.
-- This query is used to lazy load given a list of subscriber IDs.
-- The query returns results in the same order as the given subscriber IDs, and for non-existent subscriber IDs,
-- the query still returns a row with 0 values. Thus, for lazy loading, the application simply iterate on the results in
-- the same order as the list of campaigns it would've queried and attach the results.
WITH subs AS (
    SELECT subscriber_id, JSON_AGG(
        ROW_TO_JSON(
            (SELECT l FROM (
                SELECT
                    listmonk.lm_subscriber_lists.status AS subscription_status,
                    listmonk.lm_subscriber_lists.created_at AS subscription_created_at,
                    listmonk.lm_subscriber_lists.updated_at AS subscription_updated_at,
                    listmonk.lm_subscriber_lists.meta AS subscription_meta,
                    listmonk.lm_lists.*
            ) l)
        )
        ORDER BY listmonk.lm_subscriber_lists.created_at, listmonk.lm_subscriber_lists.list_id
    ) AS lists FROM listmonk.lm_lists
    LEFT JOIN listmonk.lm_subscriber_lists ON (listmonk.lm_subscriber_lists.list_id = listmonk.lm_lists.id)
    WHERE listmonk.lm_subscriber_lists.subscriber_id = ANY($1)
    GROUP BY subscriber_id
)
SELECT id as subscriber_id,
    COALESCE(s.lists, '[]') AS lists
    FROM (SELECT id FROM UNNEST($1) AS id) x
    LEFT JOIN subs AS s ON (s.subscriber_id = id)
    ORDER BY ARRAY_POSITION($1, id);

-- name: get-subscriptions
-- Retrieves all lists a subscriber is attached to.
-- if $3 is set to true, all lists are fetched including the subscriber's subscriptions.
-- subscription_status, and subscription_created_at are null in that case.
WITH sub AS (
    SELECT id FROM listmonk.lm_subscribers WHERE CASE WHEN $1 > 0 THEN id = $1 ELSE uuid = $2 END
)
SELECT listmonk.lm_lists.*,
    listmonk.lm_subscriber_lists.status as subscription_status,
    listmonk.lm_subscriber_lists.created_at as subscription_created_at,
    listmonk.lm_subscriber_lists.meta as subscription_meta
    FROM listmonk.lm_lists LEFT JOIN listmonk.lm_subscriber_lists
    ON (listmonk.lm_subscriber_lists.list_id = listmonk.lm_lists.id AND listmonk.lm_subscriber_lists.subscriber_id = (SELECT id FROM sub))
    WHERE CASE WHEN $3 = TRUE THEN TRUE ELSE listmonk.lm_subscriber_lists.status IS NOT NULL END
    ORDER BY listmonk.lm_subscriber_lists.status;

-- name: insert-subscriber
WITH sub AS (
    INSERT INTO listmonk.lm_subscribers (uuid, email, name, status, attribs)
    VALUES($1, $2, $3, $4, $5)
    RETURNING id, status
),
listIDs AS (
    SELECT id FROM listmonk.lm_lists WHERE
        (CASE WHEN CARDINALITY($6::INT[]) > 0 THEN id=ANY($6)
              ELSE uuid=ANY($7::UUID[]) END)
),
subs AS (
    INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
    VALUES(
        (SELECT id FROM sub),
        UNNEST(ARRAY(SELECT id FROM listIDs)),
        (CASE WHEN $4 IN ('blocklisted', 'deleted') THEN 'unsubscribed'::listmonk.lm_subscription_status ELSE $8::listmonk.lm_subscription_status END)
    )
    ON CONFLICT (subscriber_id, list_id) DO UPDATE
        SET updated_at=NOW(),
            status=(
                CASE WHEN $4 IN ('blocklisted', 'deleted') OR (SELECT status FROM sub) IN ('blocklisted', 'deleted')
                THEN 'unsubscribed'::listmonk.lm_subscription_status
                ELSE $8::listmonk.lm_subscription_status END
            )
)
SELECT id from sub;

-- name: upsert-subscriber
-- Upserts a subscriber where existing subscribers get their names and attributes overwritten.
-- If $7 = true, update name/attribs. If $8 = true, update subscription status.
-- $9 restricts existing subscribers to manageable lists; NULL permits all lists.
WITH sub AS (
    INSERT INTO listmonk.lm_subscribers as s (uuid, email, name, attribs, status)
    VALUES($1, $2, $3, $4, 'enabled')
    ON CONFLICT (email)
    DO UPDATE SET
        name=(CASE WHEN $7 THEN $3 ELSE s.name END),
        attribs=(CASE WHEN $7 THEN $4 ELSE s.attribs END),
        updated_at=NOW()
    WHERE $9::INT[] IS NULL OR EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = s.id AND list_id = ANY($9::INT[])
    )
    RETURNING uuid, id, status
),
subs AS (
    INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
    SELECT sub.id, listID, CASE WHEN sub.status IN ('blocklisted', 'deleted') THEN 'unsubscribed' ELSE $6::listmonk.lm_subscription_status END
    FROM sub, UNNEST($5::INT[]) AS listID
    ON CONFLICT (subscriber_id, list_id) DO UPDATE
    SET updated_at = NOW(),
        status = CASE WHEN $8 THEN EXCLUDED.status ELSE listmonk.lm_subscriber_lists.status END
)
SELECT uuid, id from sub;

-- name: upsert-import-subscriber
-- JSON import: insert or update a subscriber and set status.
-- A deleted subscriber is not restored to another status.
WITH sub AS (
    INSERT INTO listmonk.lm_subscribers AS s (uuid, email, name, attribs, status)
    VALUES($1, $2, $3, $4, $5::listmonk.lm_subscriber_status)
    ON CONFLICT (email)
    DO UPDATE SET
        name=(CASE WHEN $6 THEN $3 ELSE s.name END),
        attribs=(CASE WHEN $6 THEN $4 ELSE s.attribs END),
        status=(CASE
            WHEN s.status = 'deleted' AND $5 <> 'deleted' THEN s.status
            ELSE $5::listmonk.lm_subscriber_status
        END),
        updated_at=NOW()
    WHERE $7::INT[] IS NULL OR EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists
        WHERE subscriber_id = s.id AND list_id = ANY($7::INT[])
    )
    RETURNING id, status
)
SELECT id, status FROM sub;

-- name: upsert-import-membership
INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
VALUES ($1, $2, $3::listmonk.lm_subscription_status)
ON CONFLICT (subscriber_id, list_id) DO UPDATE
SET updated_at = NOW(),
    status = CASE WHEN $4 THEN EXCLUDED.status ELSE listmonk.lm_subscriber_lists.status END;

-- name: upsert-blocklist-subscriber
-- Upserts a subscriber where the update will only set the status to blocklisted
-- unlike upsert-subscribers where name and attributes are updated. In addition, all
-- existing subscriptions are marked as 'unsubscribed'.
-- This is used in the bulk importer.
WITH sub AS (
    INSERT INTO listmonk.lm_subscribers (uuid, email, name, attribs, status)
    VALUES($1, $2, $3, $4, 'blocklisted')
    ON CONFLICT (email) DO UPDATE SET status='blocklisted', updated_at=NOW()
    RETURNING id
)
UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
    WHERE subscriber_id = (SELECT id FROM sub);

-- name: update-subscriber
UPDATE listmonk.lm_subscribers SET
    email=(CASE WHEN $2 != '' THEN $2 ELSE email END),
    name=(CASE WHEN $3 != '' THEN $3 ELSE name END),
    status=(CASE WHEN $4 != '' THEN $4::listmonk.lm_subscriber_status ELSE status END),
    attribs=(CASE WHEN $5 != '' THEN $5::JSONB ELSE attribs END),
    updated_at=NOW()
WHERE id = $1;

-- name: update-subscriber-with-lists
-- Updates a subscriber's data, and given a list of list_ids, inserts subscriptions
-- for them while deleting existing subscriptions not in the list.
WITH s AS (
    UPDATE listmonk.lm_subscribers SET
        email=(CASE WHEN $2 != '' THEN $2 ELSE email END),
        name=(CASE WHEN $3 != '' THEN $3 ELSE name END),
        status=(CASE WHEN $4 != '' THEN $4::listmonk.lm_subscriber_status ELSE status END),
        attribs=(CASE WHEN $5 != '' THEN $5::JSONB ELSE attribs END),
        updated_at=NOW()
    WHERE id = $1 RETURNING id
),
listIDs AS (
    SELECT id FROM listmonk.lm_lists WHERE
        (CASE WHEN CARDINALITY($6::INT[]) > 0 THEN id=ANY($6)
              ELSE uuid=ANY($7::UUID[]) END)
),
d AS (
    DELETE FROM listmonk.lm_subscriber_lists WHERE $9 = TRUE AND subscriber_id = $1
        AND list_id != ALL(SELECT id FROM listIDs)
        AND (CARDINALITY($10::INT[]) = 0 OR list_id = ANY($10::INT[]))
)
INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
    VALUES(
        (SELECT id FROM s),
        UNNEST(ARRAY(SELECT id FROM listIDs)),
        (CASE WHEN $4 IN ('blocklisted', 'deleted') THEN 'unsubscribed'::listmonk.lm_subscription_status ELSE $8::listmonk.lm_subscription_status END)
    )
    ON CONFLICT (subscriber_id, list_id) DO UPDATE
    SET status = (
        CASE
            WHEN $4 IN ('blocklisted', 'deleted') THEN 'unsubscribed'::listmonk.lm_subscription_status
            -- When $11 (allow resubscribe) is true, override existing statuses except confirmed (used by
            -- public subscription form).
            WHEN listmonk.lm_subscriber_lists.status = 'confirmed' THEN 'confirmed'
            WHEN $11 = TRUE THEN $8::listmonk.lm_subscription_status
            -- When subscriber is edited from the admin form, retain the status. Otherwise, a blocklisted
            -- subscriber when being re-enabled, their subscription statuses change.
            WHEN listmonk.lm_subscriber_lists.status = 'unsubscribed' THEN 'unsubscribed'::listmonk.lm_subscription_status
            ELSE $8::listmonk.lm_subscription_status
        END
    );

-- name: delete-subscribers
-- Delete one or more subscribers by ID or UUID.
DELETE FROM listmonk.lm_subscribers WHERE CASE WHEN ARRAY_LENGTH($1::INT[], 1) > 0 THEN id = ANY($1) ELSE uuid = ANY($2::UUID[]) END;

-- name: delete-blocklisted-subscribers
DELETE FROM listmonk.lm_subscribers WHERE status = 'blocklisted';

-- name: delete-deleted-subscribers
DELETE FROM listmonk.lm_subscribers WHERE status = 'deleted';

-- name: mark-subscribers-deleted
-- Soft-delete: keep the row, set status to deleted, and unsubscribe every list.
WITH d AS (
    UPDATE listmonk.lm_subscribers SET status='deleted', updated_at=NOW()
    WHERE CASE WHEN ARRAY_LENGTH($1::INT[], 1) > 0 THEN id = ANY($1) ELSE uuid = ANY($2::UUID[]) END
      AND status <> 'deleted'
    RETURNING id
)
UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
WHERE subscriber_id = ANY(SELECT id FROM d) AND status <> 'unsubscribed';

-- name: delete-orphan-subscribers
DELETE FROM listmonk.lm_subscribers a WHERE NOT EXISTS
    (SELECT 1 FROM listmonk.lm_subscriber_lists b WHERE b.subscriber_id = a.id);

-- name: blocklist-subscribers
WITH b AS (
    UPDATE listmonk.lm_subscribers SET status='blocklisted', updated_at=NOW()
    WHERE id = ANY($1::INT[]) AND status NOT IN ('blocklisted', 'deleted')
    RETURNING id, uuid, email
),
u AS (
    UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
    WHERE subscriber_id = ANY($1::INT[]) AND status <> 'unsubscribed'
    RETURNING subscriber_id, list_id
)
SELECT 'blocklisted'::text AS kind, b.uuid::text AS subscriber_uuid, b.email, ''::text AS list_uuid,
    ''::text AS status, ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM b
UNION ALL
SELECT 'subscription'::text, s.uuid::text, s.email, l.uuid::text, 'unsubscribed', ''::text, ''::text, false
FROM u
JOIN listmonk.lm_subscribers s ON s.id = u.subscriber_id
JOIN listmonk.lm_lists l ON l.id = u.list_id;

-- name: add-subscribers-to-lists
WITH ins AS (
    INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
        (SELECT a, b, (CASE WHEN $3 != '' THEN $3::listmonk.lm_subscription_status ELSE 'unconfirmed' END) FROM UNNEST($1::INT[]) a, UNNEST($2::INT[]) b)
        ON CONFLICT (subscriber_id, list_id) DO UPDATE
            SET status = EXCLUDED.status, updated_at = NOW()
            WHERE $3 != '' AND listmonk.lm_subscriber_lists.status IS DISTINCT FROM EXCLUDED.status
        RETURNING subscriber_id, list_id, status
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, ins.status::text AS status,
    ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM ins
JOIN listmonk.lm_subscribers s ON s.id = ins.subscriber_id
JOIN listmonk.lm_lists l ON l.id = ins.list_id;

-- name: delete-subscriptions
DELETE FROM listmonk.lm_subscriber_lists
    WHERE (subscriber_id, list_id) = ANY(SELECT a, b FROM UNNEST($1::INT[]) a, UNNEST($2::INT[]) b);

-- name: confirm-subscription-optin
WITH subID AS (
    SELECT id FROM listmonk.lm_subscribers WHERE uuid = $1::UUID
),
listIDs AS (
    SELECT id FROM listmonk.lm_lists WHERE uuid = ANY($2::UUID[])
),
upd AS (
    UPDATE listmonk.lm_subscriber_lists SET status='confirmed', meta=meta || $3, updated_at=NOW()
        WHERE subscriber_id = (SELECT id FROM subID) AND list_id = ANY(SELECT id FROM listIDs)
            AND status = 'unconfirmed'
        RETURNING subscriber_id, list_id
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, 'confirmed'::text AS status,
    ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM upd
JOIN listmonk.lm_subscribers s ON s.id = upd.subscriber_id
JOIN listmonk.lm_lists l ON l.id = upd.list_id;

-- name: unsubscribe-subscribers-from-lists
WITH listIDs AS (
    SELECT ARRAY(
        SELECT id FROM listmonk.lm_lists WHERE
        (CASE WHEN CARDINALITY($2::INT[]) > 0 THEN id=ANY($2) ELSE uuid=ANY($3::UUID[]) END)
    ) id
),
upd AS (
    UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
        WHERE (subscriber_id, list_id) = ANY(SELECT a, b FROM UNNEST($1::INT[]) a, UNNEST((SELECT id FROM listIDs)) b)
            AND status <> 'unsubscribed'
        RETURNING subscriber_id, list_id
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, 'unsubscribed'::text AS status,
    ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM upd
JOIN listmonk.lm_subscribers s ON s.id = upd.subscriber_id
JOIN listmonk.lm_lists l ON l.id = upd.list_id;

-- name: unsubscribe-by-campaign
-- Unsubscribes a subscriber given a campaign UUID (from all the lists in the campaign) and the subscriber UUID.
-- If $3 is TRUE, then all subscriptions of the subscriber is blocklisted
-- and all existing subscriptions, irrespective of lists, unsubscribed.
-- Otherwise, if $4 is TRUE, unsubscribe ALL unconfirmed subscriptions irrespective of campaign.
WITH lists AS (
    SELECT list_id FROM listmonk.lm_campaign_lists
    LEFT JOIN listmonk.lm_campaigns ON (listmonk.lm_campaign_lists.campaign_id = listmonk.lm_campaigns.id)
    WHERE listmonk.lm_campaigns.uuid = $1
),
prev AS (
    SELECT id, status FROM listmonk.lm_subscribers WHERE uuid = $2
),
sub AS (
    UPDATE listmonk.lm_subscribers SET status = (CASE WHEN $3 IS TRUE THEN 'blocklisted' ELSE status END)
    WHERE uuid = $2 RETURNING id, uuid, email
),
upd AS (
    UPDATE listmonk.lm_subscriber_lists SET status = 'unsubscribed', updated_at=NOW() WHERE
        subscriber_id = (SELECT id FROM sub) AND status != 'unsubscribed' AND
        CASE
            WHEN $3 IS TRUE THEN list_id != 0
            WHEN $4 IS TRUE THEN status = 'unconfirmed'
            ELSE list_id = ANY(SELECT list_id FROM lists)
        END
    RETURNING subscriber_id, list_id
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, 'unsubscribed'::text AS status,
    $1::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM upd
JOIN listmonk.lm_subscribers s ON s.id = upd.subscriber_id
JOIN listmonk.lm_lists l ON l.id = upd.list_id
UNION ALL
SELECT 'blocklisted'::text, sub.uuid::text, sub.email, ''::text, ''::text, $1::text, ''::text, false
FROM sub
JOIN prev ON prev.id = sub.id
WHERE $3 IS TRUE AND prev.status IS DISTINCT FROM 'blocklisted';

-- name: delete-unconfirmed-subscriptions
WITH optins AS (
    SELECT id FROM listmonk.lm_lists WHERE optin = 'double'
)
DELETE FROM listmonk.lm_subscriber_lists
    WHERE status = 'unconfirmed' AND list_id IN (SELECT id FROM optins) AND created_at < $1;


-- Partial and RAW queries used to construct arbitrary subscriber
-- queries for segmentation follow.

-- name: query-subscribers
-- raw: true
-- Unprepared statement for issuring arbitrary WHERE conditions for
-- searching subscribers. While the results are sliced using offset+limit,
-- there's a COUNT() OVER() that still returns the total result count
-- for pagination in the frontend, albeit being a field that'll repeat
-- with every resultant row.
SELECT DISTINCT listmonk.lm_subscribers.* FROM listmonk.lm_subscribers
    LEFT JOIN listmonk.lm_subscriber_lists
    ON (
        -- Optional list filtering.
        (CARDINALITY($1::INT[]) > 0 OR $2 != '')
        AND listmonk.lm_subscriber_lists.subscriber_id = listmonk.lm_subscribers.id
        AND ($2 = '' OR listmonk.lm_subscriber_lists.status = $2::listmonk.lm_subscription_status)
    )
    WHERE (CARDINALITY($1) = 0 OR listmonk.lm_subscriber_lists.list_id = ANY($1::INT[]))
    AND ($2 = '' OR listmonk.lm_subscriber_lists.subscriber_id IS NOT NULL)
    AND (CASE WHEN $3 != '' THEN
        name ~* ('***=' || $3) OR email ~* ('***=' || $3)
        ELSE TRUE END)
    AND ($6 = '' OR listmonk.lm_subscribers.status = $6::listmonk.lm_subscriber_status)
    AND (%query%)
    ORDER BY %order% OFFSET $4 LIMIT (CASE WHEN $5 < 1 THEN NULL ELSE $5 END);

-- name: query-subscribers-count
-- Replica of query-subscribers for obtaining the results count.
SELECT COUNT(DISTINCT listmonk.lm_subscribers.id) AS total FROM listmonk.lm_subscribers
    LEFT JOIN listmonk.lm_subscriber_lists
    ON (
        -- Optional list filtering.
        (CARDINALITY($1::INT[]) > 0 OR $2 != '')
        AND listmonk.lm_subscriber_lists.subscriber_id = listmonk.lm_subscribers.id
        AND ($2 = '' OR listmonk.lm_subscriber_lists.status = $2::listmonk.lm_subscription_status)
    )
    WHERE (CARDINALITY($1) = 0 OR listmonk.lm_subscriber_lists.list_id = ANY($1::INT[]))
    AND ($2 = '' OR listmonk.lm_subscriber_lists.subscriber_id IS NOT NULL)
    AND (CASE WHEN $3 != '' THEN
        name ~* ('***=' || $3) OR email ~* ('***=' || $3)
        ELSE TRUE END)
    AND ($4 = '' OR listmonk.lm_subscribers.status = $4::listmonk.lm_subscriber_status)
    AND (%query%);

-- name: query-subscribers-count-all
-- Cached query for getting the "all" subscriber count without arbitrary conditions.
SELECT COALESCE(SUM(subscriber_count), 0) AS total FROM listmonk.lm_mat_list_subscriber_stats
    WHERE list_id = ANY(CASE WHEN CARDINALITY($1::INT[]) > 0 THEN $1 ELSE '{0}' END)
    AND ($2 = '' OR status = $2::listmonk.lm_subscription_status);

-- name: query-subscribers-for-export
-- raw: true
-- Unprepared statement for issuring arbitrary WHERE conditions for
-- searching subscribers to do bulk CSV export.
SELECT DISTINCT listmonk.lm_subscribers.id,
       listmonk.lm_subscribers.uuid,
       listmonk.lm_subscribers.email,
       listmonk.lm_subscribers.name,
       listmonk.lm_subscribers.status,
       listmonk.lm_subscribers.attribs,
       listmonk.lm_subscribers.created_at,
       listmonk.lm_subscribers.updated_at
       FROM listmonk.lm_subscribers
    LEFT JOIN listmonk.lm_subscriber_lists
    ON (
        -- Optional list filtering.
        (CARDINALITY($1::INT[]) > 0 OR $4 != '')
        AND listmonk.lm_subscriber_lists.subscriber_id = listmonk.lm_subscribers.id
        AND ($4 = '' OR listmonk.lm_subscriber_lists.status = $4::listmonk.lm_subscription_status)
    )
    WHERE (CARDINALITY($1::INT[]) = 0 OR listmonk.lm_subscriber_lists.list_id = ANY($1)) AND id > $2
    AND ($4 = '' OR listmonk.lm_subscriber_lists.subscriber_id IS NOT NULL)
    AND (CASE WHEN CARDINALITY($3::INT[]) > 0 THEN id=ANY($3) ELSE true END)
    AND (CASE WHEN $5 != '' THEN
        name ~* ('***=' || $5) OR email ~* ('***=' || $5)
        ELSE TRUE END)
    AND ($7 = '' OR listmonk.lm_subscribers.status = $7::listmonk.lm_subscriber_status)
    AND (%query%)
    ORDER BY listmonk.lm_subscribers.id ASC LIMIT (CASE WHEN $6 < 1 THEN NULL ELSE $6 END);

-- name: query-subscribers-template
-- raw: true
-- Select IDs in a read-only transaction before applying bulk actions.
--
-- $1=dry-run, $2=list IDs, $3=subscription status, $4=search, $5=subscriber status.
SELECT DISTINCT listmonk.lm_subscribers.id FROM listmonk.lm_subscribers
LEFT JOIN listmonk.lm_subscriber_lists
ON (
    -- Optional list filtering.
    (CARDINALITY($2::INT[]) > 0 OR $3 != '')
    AND listmonk.lm_subscriber_lists.subscriber_id = listmonk.lm_subscribers.id
    AND ($3 = '' OR listmonk.lm_subscriber_lists.status = $3::listmonk.lm_subscription_status)
)
WHERE (CARDINALITY($2::INT[]) = 0 OR listmonk.lm_subscriber_lists.list_id = ANY($2))
    AND ($3 = '' OR listmonk.lm_subscriber_lists.subscriber_id IS NOT NULL)
    AND (CASE WHEN $4 != '' THEN
        name ~* ('***=' || $4) OR email ~* ('***=' || $4)
        ELSE TRUE END)
    AND ($5 = '' OR listmonk.lm_subscribers.status = $5::listmonk.lm_subscriber_status)
    AND (%query%)
LIMIT (CASE WHEN $1 THEN 1 END)

-- name: delete-subscribers-by-query
-- raw: true
WITH subs AS (
    SELECT id FROM (%query%) matched WHERE $2::INT[] IS NULL OR NOT EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists WHERE subscriber_id = matched.id AND NOT (list_id = ANY($2))
    )
)
DELETE FROM listmonk.lm_subscribers WHERE id=ANY(SELECT id FROM subs);

-- name: blocklist-subscribers-by-query
-- raw: true
WITH subs AS (
    SELECT id FROM (%query%) matched WHERE $2::INT[] IS NULL OR NOT EXISTS (
        SELECT 1 FROM listmonk.lm_subscriber_lists WHERE subscriber_id = matched.id AND NOT (list_id = ANY($2))
    )
),
b AS (
    UPDATE listmonk.lm_subscribers SET status='blocklisted', updated_at=NOW()
    WHERE id = ANY(SELECT id FROM subs) AND status NOT IN ('blocklisted', 'deleted')
    RETURNING id, uuid, email
),
u AS (
    UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
    WHERE subscriber_id = ANY(SELECT id FROM subs) AND status <> 'unsubscribed'
    RETURNING subscriber_id, list_id
)
SELECT 'blocklisted'::text AS kind, b.uuid::text AS subscriber_uuid, b.email, ''::text AS list_uuid,
    ''::text AS status, ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM b
UNION ALL
SELECT 'subscription'::text, s.uuid::text, s.email, l.uuid::text, 'unsubscribed', ''::text, ''::text, false
FROM u
JOIN listmonk.lm_subscribers s ON s.id = u.subscriber_id
JOIN listmonk.lm_lists l ON l.id = u.list_id;

-- name: add-subscribers-to-lists-by-query
-- raw: true
WITH subs AS (%query%),
ins AS (
    INSERT INTO listmonk.lm_subscriber_lists (subscriber_id, list_id, status)
        (SELECT a, b, (CASE WHEN $3 != '' THEN $3::listmonk.lm_subscription_status ELSE 'unconfirmed' END) FROM UNNEST(ARRAY(SELECT id FROM subs)) a, UNNEST($2::INT[]) b)
        ON CONFLICT (subscriber_id, list_id) DO NOTHING
        RETURNING subscriber_id, list_id, status
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, ins.status::text AS status,
    ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM ins
JOIN listmonk.lm_subscribers s ON s.id = ins.subscriber_id
JOIN listmonk.lm_lists l ON l.id = ins.list_id;

-- name: delete-subscriptions-by-query
-- raw: true
WITH subs AS (%query%)
DELETE FROM listmonk.lm_subscriber_lists
    WHERE (subscriber_id, list_id) = ANY(SELECT a, b FROM UNNEST(ARRAY(SELECT id FROM subs)) a, UNNEST($2::INT[]) b);

-- name: unsubscribe-subscribers-from-lists-by-query
-- raw: true
WITH subs AS (%query%),
upd AS (
    UPDATE listmonk.lm_subscriber_lists SET status='unsubscribed', updated_at=NOW()
        WHERE (subscriber_id, list_id) = ANY(SELECT a, b FROM UNNEST(ARRAY(SELECT id FROM subs)) a, UNNEST($2::INT[]) b)
            AND status <> 'unsubscribed'
        RETURNING subscriber_id, list_id
)
SELECT 'subscription'::text AS kind, s.uuid::text AS subscriber_uuid, s.email,
    l.uuid::text AS list_uuid, 'unsubscribed'::text AS status,
    ''::text AS campaign_uuid, ''::text AS source, false AS blocklisted
FROM upd
JOIN listmonk.lm_subscribers s ON s.id = upd.subscriber_id
JOIN listmonk.lm_lists l ON l.id = upd.list_id;


-- privacy
-- name: export-subscriber-data
WITH prof AS (
    SELECT id, uuid, email, name, attribs, status, created_at, updated_at FROM listmonk.lm_subscribers WHERE
    CASE WHEN $1 > 0 THEN id = $1 ELSE uuid = $2 END
),
subs AS (
    SELECT listmonk.lm_subscriber_lists.status AS subscription_status,
            (CASE WHEN listmonk.lm_lists.type = 'private' THEN 'Private list' ELSE listmonk.lm_lists.name END) as name,
            listmonk.lm_lists.type, listmonk.lm_subscriber_lists.created_at
    FROM listmonk.lm_lists
    LEFT JOIN listmonk.lm_subscriber_lists ON (listmonk.lm_subscriber_lists.list_id = listmonk.lm_lists.id)
    WHERE listmonk.lm_subscriber_lists.subscriber_id = (SELECT id FROM prof)
        AND ($3 OR listmonk.lm_lists.id = ANY($4::INT[]))
),
views AS (
    SELECT subject as campaign, COUNT(subscriber_id) as views FROM listmonk.lm_campaign_views
        LEFT JOIN listmonk.lm_campaigns ON (listmonk.lm_campaigns.id = listmonk.lm_campaign_views.campaign_id)
        WHERE subscriber_id = (SELECT id FROM prof)
        AND ($3 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = listmonk.lm_campaign_views.campaign_id AND list_id = ANY($4::INT[])
        ))
        GROUP BY listmonk.lm_campaigns.id ORDER BY listmonk.lm_campaigns.id
),
clicks AS (
    SELECT url, COUNT(subscriber_id) as clicks FROM listmonk.lm_link_clicks
        LEFT JOIN listmonk.lm_links ON (listmonk.lm_links.id = listmonk.lm_link_clicks.link_id)
        WHERE subscriber_id = (SELECT id FROM prof)
        AND ($3 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = listmonk.lm_link_clicks.campaign_id AND list_id = ANY($4::INT[])
        ))
        GROUP BY listmonk.lm_links.id ORDER BY listmonk.lm_links.id
)
SELECT (SELECT email FROM prof) as email,
        COALESCE((SELECT JSON_AGG(t) FROM prof t), '{}') AS profile,
        COALESCE((SELECT JSON_AGG(t) FROM subs t), '[]') AS subscriptions,
        COALESCE((SELECT JSON_AGG(t) FROM views t), '[]') AS campaign_views,
        COALESCE((SELECT JSON_AGG(t) FROM clicks t), '[]') AS link_clicks;

-- name: delete-subscriber-campaign-views
DELETE FROM listmonk.lm_campaign_views WHERE subscriber_id = $1;

-- name: delete-subscriber-link-clicks
DELETE FROM listmonk.lm_link_clicks WHERE subscriber_id = $1;

-- name: get-subscriber-activity
-- Gets the subscriber's campaign views and link clicks with detailed information
-- for display in the Activity tab
WITH views AS (
    SELECT
        c.id,
        c.uuid,
        c.name,
        c.subject,
        COUNT(*) as view_count,
        MAX(cv.created_at) as last_viewed_at
    FROM listmonk.lm_campaign_views cv
    LEFT JOIN listmonk.lm_campaigns c ON c.id = cv.campaign_id
    WHERE cv.subscriber_id = $1
        AND ($2 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = cv.campaign_id AND list_id = ANY($3::INT[])
        ))
    GROUP BY c.id, c.uuid, c.name, c.subject
    ORDER BY last_viewed_at DESC
),
clicks AS (
    SELECT
        l.id as link_id,
        l.url,
        c.id as campaign_id,
        c.uuid as campaign_uuid,
        c.name as campaign_name,
        c.subject as campaign_subject,
        COUNT(*) as click_count,
        MAX(lc.created_at) as last_clicked_at
    FROM listmonk.lm_link_clicks lc
    LEFT JOIN listmonk.lm_links l ON l.id = lc.link_id
    LEFT JOIN listmonk.lm_campaigns c ON c.id = lc.campaign_id
    WHERE lc.subscriber_id = $1
        AND ($2 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = lc.campaign_id AND list_id = ANY($3::INT[])
        ))
    GROUP BY l.id, l.url, c.id, c.uuid, c.name, c.subject
    ORDER BY last_clicked_at DESC
)
SELECT
    COALESCE((SELECT JSON_AGG(v) FROM views v), '[]') as campaign_views,
    COALESCE((SELECT JSON_AGG(c) FROM clicks c), '[]') as link_clicks;


-- name: get-subscriber-charts
-- Aggregate each event type separately to avoid multiplying views by clicks.
WITH weeks AS (
    SELECT GENERATE_SERIES(DATE_TRUNC('week', CURRENT_DATE - INTERVAL '12 months'),
                           DATE_TRUNC('week', CURRENT_DATE), INTERVAL '1 week')::DATE AS date
), views AS (
    SELECT DATE_TRUNC('week', created_at)::DATE AS date, COUNT(*) AS count
    FROM listmonk.lm_campaign_views
    WHERE subscriber_id = $1
        AND ($2 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = listmonk.lm_campaign_views.campaign_id AND list_id = ANY($3::INT[])
        ))
        AND created_at >= CURRENT_DATE - INTERVAL '12 months' AND created_at <= NOW()
    GROUP BY date
), clicks AS (
    SELECT DATE_TRUNC('week', created_at)::DATE AS date, COUNT(*) AS count
    FROM listmonk.lm_link_clicks
    WHERE subscriber_id = $1
        AND ($2 OR EXISTS (
            SELECT 1 FROM listmonk.lm_campaign_lists WHERE campaign_id = listmonk.lm_link_clicks.campaign_id AND list_id = ANY($3::INT[])
        ))
        AND created_at >= CURRENT_DATE - INTERVAL '12 months' AND created_at <= NOW()
    GROUP BY date
)
SELECT JSON_BUILD_OBJECT(
    'campaign_views', JSON_AGG(JSON_BUILD_OBJECT('date', w.date, 'count', COALESCE(v.count, 0)) ORDER BY w.date),
    'link_clicks', JSON_AGG(JSON_BUILD_OBJECT('date', w.date, 'count', COALESCE(c.count, 0)) ORDER BY w.date)
)
FROM weeks w LEFT JOIN views v ON v.date = w.date LEFT JOIN clicks c ON c.date = w.date;
