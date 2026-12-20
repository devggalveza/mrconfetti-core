CREATE TABLE IF NOT EXISTS staff_bootstrap_history (
  singleton INTEGER PRIMARY KEY NOT NULL CHECK (singleton = 1),
  user_id TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  bootstrapped_at INTEGER NOT NULL CHECK (typeof(bootstrapped_at) = 'integer' AND bootstrapped_at >= 0)
);

CREATE TABLE IF NOT EXISTS staff_invitation (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  destination_email TEXT NOT NULL CHECK (
    length(destination_email) > 3
    AND destination_email = lower(trim(destination_email))
    AND instr(destination_email, '@') > 1
    AND instr(destination_email, '@') < length(destination_email)
    AND destination_email NOT GLOB '* *'
  ),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(trim(token_digest)) > 0),
  invited_by_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  expires_at INTEGER NOT NULL CHECK (expires_at = created_at + 86400000),
  accepted_by_user_id TEXT REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  accepted_at INTEGER CHECK (
    accepted_at IS NULL
    OR (
      typeof(accepted_at) = 'integer'
      AND accepted_at >= created_at
      AND accepted_at <= expires_at
    )
  ),
  revoked_at INTEGER CHECK (
    revoked_at IS NULL
    OR (typeof(revoked_at) = 'integer' AND revoked_at >= created_at)
  ),
  CHECK ((accepted_by_user_id IS NULL) = (accepted_at IS NULL)),
  CHECK (accepted_by_user_id IS NULL OR revoked_at IS NULL)
);

CREATE TABLE IF NOT EXISTS staff_invitation_role (
  invitation_id TEXT NOT NULL REFERENCES staff_invitation(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('administration', 'sales', 'fulfillment')),
  PRIMARY KEY (invitation_id, role)
);

CREATE TABLE IF NOT EXISTS staff_membership (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  provenance TEXT NOT NULL CHECK (provenance IN ('bootstrap', 'invitation')),
  invitation_id TEXT UNIQUE REFERENCES staff_invitation(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= 0),
  CHECK (updated_at >= created_at),
  CHECK (
    (provenance = 'bootstrap' AND invitation_id IS NULL)
    OR (provenance = 'invitation' AND invitation_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS staff_membership_role (
  user_id TEXT NOT NULL REFERENCES staff_membership(user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('administration', 'sales', 'fulfillment')),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE IF NOT EXISTS staff_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  event_type TEXT NOT NULL CHECK (length(trim(event_type)) > 0),
  actor_user_id TEXT REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  target_user_id TEXT REFERENCES user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  target_invitation_id TEXT REFERENCES staff_invitation(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  occurred_at INTEGER NOT NULL CHECK (typeof(occurred_at) = 'integer' AND occurred_at >= 0),
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details) AND json_type(details) = 'object'),
  CHECK (target_user_id IS NOT NULL OR target_invitation_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS staff_invitation_destination_idx
  ON staff_invitation(destination_email, created_at);

CREATE INDEX IF NOT EXISTS staff_invitation_expires_idx
  ON staff_invitation(expires_at);

CREATE INDEX IF NOT EXISTS staff_membership_role_role_idx
  ON staff_membership_role(role, user_id);

CREATE INDEX IF NOT EXISTS staff_audit_event_target_user_idx
  ON staff_audit_event(target_user_id, occurred_at);

CREATE INDEX IF NOT EXISTS staff_audit_event_target_invitation_idx
  ON staff_audit_event(target_invitation_id, occurred_at);

CREATE INDEX IF NOT EXISTS staff_audit_event_actor_idx
  ON staff_audit_event(actor_user_id, occurred_at);

CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_requires_verified_user
BEFORE INSERT ON staff_bootstrap_history
WHEN NOT EXISTS (
  SELECT 1 FROM user WHERE id = NEW.user_id AND email_verified = 1
)
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap requires a verified user');
END;

CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_insert_no_collision
BEFORE INSERT ON staff_bootstrap_history
WHEN EXISTS (
  SELECT 1 FROM staff_bootstrap_history
  WHERE singleton = NEW.singleton OR user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history already exists');
END;

CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_no_update
BEFORE UPDATE ON staff_bootstrap_history
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history is immutable');
END;

CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_no_delete
BEFORE DELETE ON staff_bootstrap_history
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history is immutable');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_requires_active_administrator
BEFORE INSERT ON staff_invitation
WHEN NOT EXISTS (
  SELECT 1
  FROM staff_membership AS membership
  JOIN staff_membership_role AS membership_role ON membership_role.user_id = membership.user_id
  WHERE membership.user_id = NEW.invited_by_user_id
    AND membership.active = 1
    AND membership_role.role = 'administration'
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation issuer must be an active administrator');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_insert_pending
BEFORE INSERT ON staff_invitation
WHEN NEW.accepted_by_user_id IS NOT NULL
  OR NEW.accepted_at IS NOT NULL
  OR NEW.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'staff invitation insert must be pending');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_insert_no_collision
BEFORE INSERT ON staff_invitation
WHEN EXISTS (
  SELECT 1 FROM staff_invitation
  WHERE id = NEW.id OR token_digest = NEW.token_digest
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation id or digest already exists');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_core_immutable
BEFORE UPDATE OF id, destination_email, token_digest, invited_by_user_id, created_at, expires_at
ON staff_invitation
BEGIN
  SELECT RAISE(ABORT, 'staff invitation core fields are immutable');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_decision_immutable
BEFORE UPDATE ON staff_invitation
WHEN OLD.accepted_at IS NOT NULL OR OLD.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'staff invitation decision is immutable');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_acceptance_verified_email
BEFORE UPDATE OF accepted_by_user_id, accepted_at ON staff_invitation
WHEN NEW.accepted_by_user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM user
    WHERE id = NEW.accepted_by_user_id
      AND email_verified = 1
      AND lower(trim(email)) = NEW.destination_email
  )
BEGIN
  SELECT RAISE(ABORT, 'staff invitation acceptance requires verified destination email');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_role_insert_after_decision
BEFORE INSERT ON staff_invitation_role
WHEN EXISTS (
  SELECT 1
  FROM staff_invitation
  WHERE id = NEW.invitation_id
    AND (accepted_at IS NOT NULL OR revoked_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation roles are immutable after decision');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_role_update_after_decision
BEFORE UPDATE ON staff_invitation_role
WHEN EXISTS (
  SELECT 1
  FROM staff_invitation
  WHERE id IN (OLD.invitation_id, NEW.invitation_id)
    AND (accepted_at IS NOT NULL OR revoked_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation roles are immutable after decision');
END;

CREATE TRIGGER IF NOT EXISTS staff_invitation_role_delete_after_decision
BEFORE DELETE ON staff_invitation_role
WHEN EXISTS (
  SELECT 1
  FROM staff_invitation
  WHERE id = OLD.invitation_id
    AND (accepted_at IS NOT NULL OR revoked_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation roles are immutable after decision');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_bootstrap_requires_verified_history
BEFORE INSERT ON staff_membership
WHEN NEW.provenance = 'bootstrap'
  AND (
    NOT EXISTS (
      SELECT 1 FROM staff_bootstrap_history WHERE user_id = NEW.user_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM user WHERE id = NEW.user_id AND email_verified = 1
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap membership requires verified user and history');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_invitation_requires_acceptance
BEFORE INSERT ON staff_membership
WHEN NEW.provenance = 'invitation'
  AND NOT EXISTS (
    SELECT 1
    FROM staff_invitation
    WHERE id = NEW.invitation_id
      AND accepted_by_user_id = NEW.user_id
      AND accepted_at IS NOT NULL
      AND revoked_at IS NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'staff membership invitation must be accepted by user');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_update_invariants
BEFORE UPDATE OF active, updated_at, user_id, provenance, invitation_id, created_at
ON staff_membership
WHEN NEW.user_id <> OLD.user_id
  OR NEW.created_at <> OLD.created_at
  OR NEW.updated_at < OLD.updated_at
  OR (OLD.active <> NEW.active AND NEW.updated_at <= OLD.updated_at)
  OR (
    NEW.active = 0
    AND (
      NEW.provenance <> OLD.provenance
      OR NEW.invitation_id IS NOT OLD.invitation_id
    )
  )
  OR (OLD.provenance = 'invitation' AND NEW.provenance = 'bootstrap')
  OR (
    NEW.provenance = 'invitation'
    AND NOT EXISTS (
      SELECT 1
      FROM staff_invitation
      WHERE id = NEW.invitation_id
        AND accepted_by_user_id = NEW.user_id
        AND accepted_at IS NOT NULL
        AND revoked_at IS NULL
    )
  )
  OR (
    NEW.provenance = 'bootstrap'
    AND (
      NEW.invitation_id IS NOT NULL
      OR NOT EXISTS (
        SELECT 1 FROM staff_bootstrap_history WHERE user_id = NEW.user_id
      )
      OR NOT EXISTS (
        SELECT 1 FROM user WHERE id = NEW.user_id AND email_verified = 1
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'staff membership update is not allowed');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_reactivation_guard
BEFORE UPDATE OF active ON staff_membership
WHEN OLD.active = 0
  AND NEW.active = 1
  AND (
    NEW.provenance <> 'invitation'
    OR NEW.invitation_id IS NULL
    OR OLD.invitation_id IS NEW.invitation_id
    OR NOT EXISTS (
      SELECT 1
      FROM staff_invitation
      WHERE id = NEW.invitation_id
        AND accepted_by_user_id = NEW.user_id
        AND accepted_at IS NOT NULL
        AND revoked_at IS NULL
        AND accepted_at > OLD.updated_at
        AND accepted_at <= NEW.updated_at
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'staff membership reactivation requires a fresh accepted invitation');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_no_delete
BEFORE DELETE ON staff_membership
BEGIN
  SELECT RAISE(ABORT, 'staff membership cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_insert_no_collision
BEFORE INSERT ON staff_membership
WHEN EXISTS (SELECT 1 FROM staff_membership WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'staff membership already exists');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_role_insert_authorized
BEFORE INSERT ON staff_membership_role
WHEN NOT EXISTS (
  SELECT 1
  FROM staff_membership AS membership
  WHERE membership.user_id = NEW.user_id
    AND (
      (membership.provenance = 'bootstrap' AND NEW.role = 'administration')
      OR (
        membership.provenance = 'invitation'
        AND EXISTS (
          SELECT 1
          FROM staff_invitation AS invitation
          JOIN staff_invitation_role AS invitation_role
            ON invitation_role.invitation_id = invitation.id
          WHERE invitation.id = membership.invitation_id
            AND invitation.accepted_by_user_id = membership.user_id
            AND invitation.accepted_at IS NOT NULL
            AND invitation.revoked_at IS NULL
            AND invitation_role.role = NEW.role
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'staff membership role is not authorized');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_role_update_authorized
BEFORE UPDATE ON staff_membership_role
WHEN NOT EXISTS (
  SELECT 1
  FROM staff_membership AS membership
  WHERE membership.user_id = NEW.user_id
    AND (
      (membership.provenance = 'bootstrap' AND NEW.role = 'administration')
      OR (
        membership.provenance = 'invitation'
        AND EXISTS (
          SELECT 1
          FROM staff_invitation AS invitation
          JOIN staff_invitation_role AS invitation_role
            ON invitation_role.invitation_id = invitation.id
          WHERE invitation.id = membership.invitation_id
            AND invitation.accepted_by_user_id = membership.user_id
            AND invitation.accepted_at IS NOT NULL
            AND invitation.revoked_at IS NULL
            AND invitation_role.role = NEW.role
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'staff membership role is not authorized');
END;

CREATE TRIGGER IF NOT EXISTS staff_membership_reactivation_roles
AFTER UPDATE OF active ON staff_membership
WHEN OLD.active = 0 AND NEW.active = 1
BEGIN
  DELETE FROM staff_membership_role WHERE user_id = NEW.user_id;
  INSERT INTO staff_membership_role (user_id, role)
  SELECT NEW.user_id, role
  FROM staff_invitation_role
  WHERE invitation_id = NEW.invitation_id;
END;

CREATE TRIGGER IF NOT EXISTS staff_audit_event_reject_tokens
BEFORE INSERT ON staff_audit_event
WHEN lower(NEW.details) LIKE '%token%'
  OR lower(NEW.details) LIKE '%digest%'
  OR lower(NEW.details) LIKE '%secret%'
  OR lower(NEW.details) LIKE '%password%'
BEGIN
  SELECT RAISE(ABORT, 'staff audit details must not contain tokens or secrets');
END;

CREATE TRIGGER IF NOT EXISTS staff_audit_event_insert_no_collision
BEFORE INSERT ON staff_audit_event
WHEN EXISTS (SELECT 1 FROM staff_audit_event WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'staff audit event already exists');
END;

CREATE TRIGGER IF NOT EXISTS staff_audit_event_no_update
BEFORE UPDATE ON staff_audit_event
BEGIN
  SELECT RAISE(ABORT, 'staff audit events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS staff_audit_event_no_delete
BEFORE DELETE ON staff_audit_event
BEGIN
  SELECT RAISE(ABORT, 'staff audit events are immutable');
END;
