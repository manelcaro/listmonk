-- name: get-dashboard-charts
SELECT data FROM listmonk.lm_mat_dashboard_charts;

-- name: get-dashboard-counts
SELECT data FROM listmonk.lm_mat_dashboard_counts;

-- name: get-settings
SELECT JSON_OBJECT_AGG(key, value) AS settings FROM (SELECT * FROM lm_settings ORDER BY key) t;

-- name: update-settings
-- Updates every key that already exists. The public credit key is inserted when
-- the database does not have it yet, so turning it off is stored.
INSERT INTO lm_settings (key, value)
SELECT c.key, c.value
FROM JSONB_EACH($1) AS c(key, value)
WHERE c.key = 'appearance.public.show_powered_by'
    OR EXISTS (SELECT 1 FROM lm_settings s WHERE s.key = c.key)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- name: update-settings-by-key
UPDATE lm_settings SET value = $2, updated_at = NOW() WHERE key = $1;

-- name: get-db-info
SELECT JSON_BUILD_OBJECT('version', (SELECT VERSION()),
                        'size_mb', (SELECT ROUND(pg_database_size((SELECT CURRENT_DATABASE()))/(1024^2)))) AS info;
