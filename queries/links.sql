-- links
-- name: create-link
INSERT INTO listmonk.lm_links (uuid, url) VALUES($1, $2) ON CONFLICT (url) DO UPDATE SET url=EXCLUDED.url RETURNING uuid;

-- name: get-link-url
SELECT url FROM listmonk.lm_links WHERE uuid = $1;

-- name: register-link-click
WITH link AS(
    SELECT id, url FROM listmonk.lm_links WHERE uuid = $1
)
INSERT INTO listmonk.lm_link_clicks (campaign_id, subscriber_id, link_id) VALUES(
    (SELECT id FROM listmonk.lm_campaigns WHERE uuid = $2),
    (SELECT id FROM listmonk.lm_subscribers WHERE
        (CASE WHEN $3::TEXT != '' THEN listmonk.lm_subscribers.uuid = $3::UUID ELSE FALSE END)
    ),
    (SELECT id FROM link)
) RETURNING (SELECT url FROM link);
