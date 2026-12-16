-- =========================================================================
-- 6_bytecraft_roles_structure
--
-- Byte Craft (a strictly computer-based-testing platform): two roles
-- everywhere, structure renamed to the training domain, and webcam
-- proctoring removed (text-based proctoring stays).
--
-- 1. app_set_roles(): re-created with the two-role allow-list.
-- 2. Retired roles (LECTURER and earlier leftovers) removed from grants.
-- 3. Enum value renames (ResultStatus / AnswerSource / CourseAssignmentRole).
-- 4. Structure renames: colleges->tracks, departments->modules, lead fields,
--    candidate code, and every constraint/index that Prisma expects to find.
-- 5. sittings.require_webcam dropped (live camera proctoring removed).
-- =========================================================================

-- ---------------------------------------------------------------------------
-- 1. Two-role app_set_roles() (body copied from 2_identity_hardening with the
--    allow-list reduced to ADMIN/STUDENT).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_set_roles(
  p_actor_session uuid,
  p_target        uuid,
  p_roles         text[],
  p_scope_type    "ScopeType" DEFAULT 'GLOBAL',
  p_scope_id      uuid        DEFAULT NULL,
  p_request_id    text        DEFAULT 'db'
)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor      uuid;
  v_actor_ok   boolean;
  v_target     users%ROWTYPE;
  v_before     text[];
  v_after      text[];
  v_bad        text;
  v_admin_left integer;
BEGIN
  -- Exactly the three institution roles, no duplicates, never empty.
  IF p_roles IS NULL OR cardinality(p_roles) = 0 THEN
    RAISE EXCEPTION 'A user must keep at least one role'
      USING ERRCODE = 'check_violation';
  END IF;

  IF cardinality(p_roles) <> (SELECT count(DISTINCT r.role) FROM unnest(p_roles) AS r(role)) THEN
    RAISE EXCEPTION 'Duplicate roles are not allowed'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT r.key INTO v_bad
    FROM unnest(p_roles) AS r(key)
   WHERE r.key NOT IN ('ADMIN', 'STUDENT')
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Unknown role %', v_bad
      USING ERRCODE = 'check_violation';
  END IF;

  -- Every requested role must exist in the catalogue. Without this, a missing
  -- catalogue row would silently grant fewer roles than asked for and leave the
  -- user unable to sign in, with no error to explain it.
  IF (SELECT count(*) FROM roles WHERE key = ANY (p_roles)) <> cardinality(p_roles) THEN
    RAISE EXCEPTION 'A requested role is missing from the catalogue; run the seed'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Only GLOBAL grants are managed here; scoped grants are a separate design.
  IF p_scope_type IS DISTINCT FROM 'GLOBAL' OR p_scope_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only GLOBAL role grants are managed by this function'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The actor is derived from a live session, never trusted from an argument.
  -- The account behind the session must still be ACTIVE: a deactivated
  -- administrator whose session row has not been revoked yet must not be able
  -- to hand out roles.
  SELECT s.user_id INTO v_actor
    FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
   WHERE s.id = p_actor_session
     AND s.revoked_at IS NULL
     AND s.expires_at > now()
     AND u.status = 'ACTIVE';

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Actor session is missing, revoked, expired, or the account is not active'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Authority is re-read from the database, not taken from a JWT claim.
  SELECT EXISTS (
    SELECT 1
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = v_actor
       AND r.key = 'ADMIN'
       AND ur.scope_type = 'GLOBAL'
  ) INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'Actor is not an administrator'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- No self-escalation and no self-demotion: another administrator must act.
  IF v_actor = p_target THEN
    RAISE EXCEPTION 'Administrators cannot change their own roles'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_target FROM users WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user does not exist'
      USING ERRCODE = 'no_data_found';
  END IF;

  SELECT coalesce(array_agg(r.key ORDER BY r.key), '{}')
    INTO v_before
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
   WHERE ur.user_id = p_target
     AND ur.scope_type = 'GLOBAL';

  -- Never leave the institution without an active administrator.
  IF 'ADMIN' = ANY (v_before)
     AND NOT ('ADMIN' = ANY (p_roles))
     AND v_target.status = 'ACTIVE'
  THEN
    SELECT count(DISTINCT ur.user_id)
      INTO v_admin_left
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      JOIN users u ON u.id = ur.user_id
     WHERE r.key = 'ADMIN'
       AND ur.scope_type = 'GLOBAL'
       AND u.status = 'ACTIVE'
       AND ur.user_id <> p_target;

    IF v_admin_left < 1 THEN
      RAISE EXCEPTION 'At least one active administrator must remain'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  DELETE FROM user_roles
   WHERE user_id = p_target
     AND scope_type = 'GLOBAL';

  INSERT INTO user_roles (id, user_id, role_id, scope_type, scope_id)
  SELECT gen_random_uuid(), p_target, r.id, 'GLOBAL', NULL
    FROM roles r
   WHERE r.key = ANY (p_roles);

  SELECT array_agg(r.key ORDER BY r.key)
    INTO v_after
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
   WHERE ur.user_id = p_target
     AND ur.scope_type = 'GLOBAL';

  IF v_before IS DISTINCT FROM v_after THEN
    -- A role change invalidates every existing session, so a demotion takes
    -- effect immediately even if an access token is still inside its 15 minutes.
    UPDATE auth_sessions
       SET revoked_at = now(), revoked_reason = 'ROLE_CHANGE'
     WHERE user_id = p_target
       AND revoked_at IS NULL;

    INSERT INTO role_change_log (actor_id, target_id, before, after, session_id, request_id)
    VALUES (
      v_actor,
      p_target,
      v_before,
      v_after,
      p_actor_session,
      coalesce(nullif(p_request_id, ''), 'db')
    );
  END IF;

  RETURN v_after;
END;
$$;


-- ---------------------------------------------------------------------------
-- 2. Remove retired role grants and rows (LECTURER + any pre-reduction roles).
--    Affected users are handled by the seed (deleted, or deactivated when
--    history forbids deletion), and cannot authenticate with no role meanwhile.
-- ---------------------------------------------------------------------------
DELETE FROM user_roles
 WHERE role_id IN (
   SELECT id FROM roles WHERE key NOT IN ('ADMIN', 'STUDENT')
 );

DELETE FROM role_permissions
 WHERE role_id IN (
   SELECT id FROM roles WHERE key NOT IN ('ADMIN', 'STUDENT')
 );

DELETE FROM roles
 WHERE key NOT IN ('ADMIN', 'STUDENT');

-- ---------------------------------------------------------------------------
-- 3. Enum value renames. (Value renames are in-place; no data rewrite needed.)
-- ---------------------------------------------------------------------------
ALTER TYPE "ResultStatus" RENAME VALUE 'LECTURER_SUBMITTED' TO 'ADMIN_SUBMITTED';
ALTER TYPE "AnswerSource" RENAME VALUE 'LECTURER' TO 'AUTHOR';
ALTER TYPE "CourseAssignmentRole" RENAME VALUE 'LECTURER' TO 'AUTHOR';

-- ---------------------------------------------------------------------------
-- 4. Structure renames: tables, columns, constraints, indexes.
-- ---------------------------------------------------------------------------
ALTER TABLE "colleges" RENAME TO "tracks";
ALTER TABLE "departments" RENAME TO "modules";

ALTER TABLE "tracks" RENAME COLUMN "dean" TO "lead";
ALTER TABLE "modules" RENAME COLUMN "college_id" TO "track_id";
ALTER TABLE "modules" RENAME COLUMN "head_name" TO "lead_name";
ALTER TABLE "modules" RENAME COLUMN "hod_user_id" TO "lead_user_id";
ALTER TABLE "users" RENAME COLUMN "matric_no" TO "candidate_code";
ALTER TABLE "incidents" RENAME COLUMN "matric_no" TO "candidate_code";
-- The constraint/index renames below move department_id -> module_id, but the
-- columns themselves also have to be renamed (schema maps them to module_id).
ALTER TABLE "programmes" RENAME COLUMN "department_id" TO "module_id";
ALTER TABLE "courses" RENAME COLUMN "department_id" TO "module_id";
ALTER TABLE "users" RENAME COLUMN "department_id" TO "module_id";

-- Primary keys / unique constraints (on renamed tables)
ALTER TABLE "tracks" RENAME CONSTRAINT "colleges_pkey" TO "tracks_pkey";
-- colleges_code_key was created as a UNIQUE INDEX in 0_init, not a constraint:
-- renaming it requires ALTER INDEX (RENAME CONSTRAINT fails on indexes).
ALTER INDEX "colleges_code_key" RENAME TO "tracks_code_key";
ALTER TABLE "modules" RENAME CONSTRAINT "departments_pkey" TO "modules_pkey";

-- modules (was departments) indexes / FKs
ALTER TABLE "modules" RENAME CONSTRAINT "departments_college_id_fkey" TO "modules_track_id_fkey";
ALTER TABLE "modules" RENAME CONSTRAINT "departments_hod_user_id_fkey" TO "modules_lead_user_id_fkey";
ALTER INDEX "departments_college_id_idx" RENAME TO "modules_track_id_idx";
ALTER INDEX "departments_college_id_code_key" RENAME TO "modules_track_id_code_key";

-- referencing tables
ALTER TABLE "programmes" RENAME CONSTRAINT "programmes_department_id_fkey" TO "programmes_module_id_fkey";
ALTER INDEX "programmes_department_id_code_key" RENAME TO "programmes_module_id_code_key";
ALTER TABLE "courses" RENAME CONSTRAINT "courses_department_id_fkey" TO "courses_module_id_fkey";
ALTER INDEX "courses_department_id_active_idx" RENAME TO "courses_module_id_active_idx";
ALTER INDEX "courses_department_id_code_key" RENAME TO "courses_module_id_code_key";
ALTER TABLE "users" RENAME CONSTRAINT "users_department_id_fkey" TO "users_module_id_fkey";
ALTER INDEX "users_department_id_status_idx" RENAME TO "users_module_id_status_idx";
ALTER INDEX "users_matric_no_key" RENAME TO "users_candidate_code_key";

-- ---------------------------------------------------------------------------
-- 5. Webcam proctoring removed. Text-based proctoring (heartbeat, tab-switch
--    flags, interventions, incidents) is unaffected.
-- ---------------------------------------------------------------------------
ALTER TABLE "sittings" DROP COLUMN "require_webcam";
