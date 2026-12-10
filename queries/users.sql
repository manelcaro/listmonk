-- name: create-user
INSERT INTO listmonk.lm_users (username, password_login, password, email, name, type, user_role_id, list_role_id, status)
    VALUES($1, $2, (
        CASE
            -- For user types with password_login enabled, bcrypt and store the hash of the password.
            WHEN $6::listmonk.lm_user_type != 'api' AND $2 AND $3 != ''
                THEN CRYPT($3, GEN_SALT('bf'))
            WHEN $6 = 'api'
            -- For APIs, store the password (token) as-is.
                THEN $3
            ELSE NULL
        END
    ), $4, $5, $6, (SELECT id FROM listmonk.lm_roles WHERE id = $7 AND type = 'user'), (SELECT id FROM listmonk.lm_roles WHERE id = $8 AND type = 'list'), $9) RETURNING id;

-- name: update-user
WITH super AS (
    -- The name matches auth.SuperAdminRoleName.
    SELECT id FROM listmonk.lm_roles WHERE type = 'user' AND name = 'Super Admin' AND parent_id IS NULL
),
u AS (
    -- Edit is only allowed if there are more than 1 active super users or
    -- if the only superadmin user's status/role isn't being changed.
    SELECT
        CASE
            WHEN (SELECT COUNT(*) FROM listmonk.lm_users WHERE id != $1 AND status = 'enabled' AND type = 'user' AND user_role_id = (SELECT id FROM super)) = 0 AND ($8 != (SELECT id FROM super) OR $10 != 'enabled')
            THEN FALSE
            ELSE TRUE
        END AS canEdit
)
UPDATE listmonk.lm_users SET
    username=(CASE WHEN $2 != '' THEN $2 ELSE username END),
    password_login=$3,
    password=(
        CASE
            WHEN listmonk.lm_users.type = 'api' AND ($7 = '' OR $7 = 'api') THEN password
            WHEN $3 = TRUE THEN (CASE WHEN $4 != '' THEN CRYPT($4, GEN_SALT('bf')) ELSE password END)
            ELSE NULL
        END
    ),
    email=(CASE WHEN $5 != '' THEN $5 ELSE email END),
    name=(CASE WHEN $6 != '' THEN $6 ELSE name END),
    type=(CASE WHEN $7 != '' THEN $7::listmonk.lm_user_type ELSE type END),
    user_role_id=(CASE WHEN $8 != 0 THEN (SELECT id FROM listmonk.lm_roles WHERE id = $8 AND type = 'user') ELSE user_role_id END),
    list_role_id=(
        CASE
            WHEN $9 < 0 THEN NULL
            WHEN $9 > 0 THEN (SELECT id FROM listmonk.lm_roles WHERE id = $9 AND type = 'list')
            ELSE list_role_id END
    ),
    status=(CASE WHEN $10 != '' THEN $10::listmonk.lm_user_status ELSE status END),
    updated_at=NOW()
    WHERE id=$1 AND (SELECT canEdit FROM u) = TRUE;

-- name: delete-users
WITH super AS (
    -- The name matches auth.SuperAdminRoleName.
    SELECT id FROM listmonk.lm_roles WHERE type = 'user' AND name = 'Super Admin' AND parent_id IS NULL
),
u AS (
    SELECT COUNT(*) AS num FROM listmonk.lm_users WHERE NOT(id = ANY($1)) AND user_role_id = (SELECT id FROM super) AND type='user' AND status='enabled'
)
DELETE FROM listmonk.lm_users WHERE id = ANY($1) AND (SELECT num FROM u) > 0;

-- name: get-users
WITH ur AS (
    SELECT id, name, permissions FROM listmonk.lm_roles WHERE type = 'user' AND parent_id IS NULL
),
lr AS (
    SELECT r.id, r.name, r.permissions, r.list_id, l.name AS list_name
    FROM listmonk.lm_roles r
    LEFT JOIN listmonk.lm_lists l ON r.list_id = l.id
    WHERE r.type = 'list' AND r.parent_id IS NULL
),
lp AS (
    SELECT lr.id AS list_role_id,
        JSONB_AGG(
            JSONB_BUILD_OBJECT(
                'id', COALESCE(cr.list_id, lr.list_id),
                'name', COALESCE(cl.name, lr.list_name),
                'permissions', COALESCE(cr.permissions, lr.permissions)
            )
        ) AS list_role_perms
    FROM lr
    LEFT JOIN listmonk.lm_roles cr ON cr.parent_id = lr.id AND cr.type = 'list'
    LEFT JOIN listmonk.lm_lists cl ON cr.list_id = cl.id
    GROUP BY lr.id
)
SELECT
    listmonk.lm_users.*,
    ur.id AS user_role_id,
    ur.name AS user_role_name,
    ur.permissions AS user_role_permissions,
    lp.list_role_id,
    lr.name AS list_role_name,
    lp.list_role_perms
FROM listmonk.lm_users
    LEFT JOIN ur ON listmonk.lm_users.user_role_id = ur.id
    LEFT JOIN lp ON listmonk.lm_users.list_role_id = lp.list_role_id
    LEFT JOIN lr ON lp.list_role_id = lr.id
    WHERE ($1 = '' OR listmonk.lm_users.type = $1::listmonk.lm_user_type)
        AND ($2 = '' OR listmonk.lm_users.status = $2::listmonk.lm_user_status)
        AND ($3 = 0 OR listmonk.lm_users.user_role_id = $3)
        AND ($4 = 0 OR listmonk.lm_users.list_role_id = $4)
    ORDER BY %order%;

-- name: get-user
WITH sel AS (
    SELECT * FROM listmonk.lm_users
    WHERE
    (
        CASE
            WHEN $1::INT != 0 THEN listmonk.lm_users.id = $1
            WHEN $2::TEXT != '' THEN username = $2
            WHEN $3::TEXT != '' THEN email = $3
        END
    )
)
SELECT
    sel.*,
    ur.id AS user_role_id,
    ur.name AS user_role_name,
    ur.permissions AS user_role_permissions,
    lr.id AS list_role_id,
    lr.name AS list_role_name,
    lp.list_role_perms
FROM sel
    LEFT JOIN listmonk.lm_roles ur ON sel.user_role_id = ur.id AND ur.type = 'user' AND ur.parent_id IS NULL
    LEFT JOIN (
        SELECT r.id, r.name, r.permissions, r.list_id, l.name AS list_name
        FROM listmonk.lm_roles r
        LEFT JOIN listmonk.lm_lists l ON r.list_id = l.id
        WHERE r.type = 'list' AND r.parent_id IS NULL
    ) lr ON sel.list_role_id = lr.id
    LEFT JOIN LATERAL (
        SELECT JSONB_AGG(
                JSONB_BUILD_OBJECT(
                    'id', COALESCE(cr.list_id, lr.list_id),
                    'name', COALESCE(cl.name, lr.list_name),
                    'permissions', COALESCE(cr.permissions, lr.permissions)
                )
            ) AS list_role_perms
        FROM listmonk.lm_roles cr
        LEFT JOIN listmonk.lm_lists cl ON cr.list_id = cl.id
        WHERE cr.parent_id = lr.id AND cr.type = 'list'
        GROUP BY lr.id
    ) lp ON TRUE;


-- name: get-api-tokens
SELECT username, password FROM listmonk.lm_users WHERE status='enabled' AND type='api';

-- name: login-user
WITH u AS (
    SELECT listmonk.lm_users.*, r.name as role_name, r.permissions FROM listmonk.lm_users
    LEFT JOIN listmonk.lm_roles r ON (r.id = listmonk.lm_users.user_role_id)
    WHERE username = $1 AND status != 'disabled' AND password_login = TRUE
    AND CRYPT($2, password) = password
)
UPDATE listmonk.lm_users SET loggedin_at = NOW() WHERE id = (SELECT id FROM u) RETURNING *;

-- name: update-user-profile
UPDATE listmonk.lm_users SET name=$2,
    password=(CASE WHEN $3 = TRUE THEN (CASE WHEN $4 != '' THEN CRYPT($4, GEN_SALT('bf')) ELSE password END) ELSE NULL END)
    WHERE id=$1;

-- name: update-user-login
UPDATE listmonk.lm_users SET loggedin_at=NOW(), avatar=NULLIF($2, '') WHERE id=$1;

-- name: set-user-twofa
UPDATE listmonk.lm_users SET twofa_type=$2::listmonk.lm_twofa_type, twofa_key=$3, updated_at=NOW() WHERE id=$1;

-- name: delete-user-sessions
DELETE FROM listmonk.lm_sessions WHERE data->>'user_id' = $1 AND ($2 = '' OR id != $2);

-- name: update-user-email
UPDATE listmonk.lm_users SET email=$3, updated_at=NOW()
    WHERE id=$1 AND email=$2 AND status='enabled' AND password_login=TRUE AND type='user';
