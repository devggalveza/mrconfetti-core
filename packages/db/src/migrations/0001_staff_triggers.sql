CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_requires_verified_user
BEFORE INSERT ON staff_bootstrap_history
WHEN NOT EXISTS (
  SELECT 1 FROM user WHERE id = NEW.user_id AND email_verified = 1
)
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap requires a verified user');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_insert_no_collision
BEFORE INSERT ON staff_bootstrap_history
WHEN EXISTS (
  SELECT 1 FROM staff_bootstrap_history
  WHERE singleton = NEW.singleton OR user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history already exists');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_no_update
BEFORE UPDATE ON staff_bootstrap_history
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history is immutable');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_bootstrap_history_no_delete
BEFORE DELETE ON staff_bootstrap_history
BEGIN
  SELECT RAISE(ABORT, 'staff bootstrap history is immutable');
END;

--> statement-breakpoint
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

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_invitation_insert_pending
BEFORE INSERT ON staff_invitation
WHEN NEW.accepted_by_user_id IS NOT NULL
  OR NEW.accepted_at IS NOT NULL
  OR NEW.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'staff invitation insert must be pending');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_invitation_insert_no_collision
BEFORE INSERT ON staff_invitation
WHEN EXISTS (
  SELECT 1 FROM staff_invitation
  WHERE id = NEW.id OR token_digest = NEW.token_digest
)
BEGIN
  SELECT RAISE(ABORT, 'staff invitation id or digest already exists');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_invitation_core_immutable
BEFORE UPDATE OF id, destination_email, token_digest, invited_by_user_id, created_at, expires_at
ON staff_invitation
BEGIN
  SELECT RAISE(ABORT, 'staff invitation core fields are immutable');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_invitation_decision_immutable
BEFORE UPDATE ON staff_invitation
WHEN OLD.accepted_at IS NOT NULL OR OLD.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'staff invitation decision is immutable');
END;

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_membership_no_delete
BEFORE DELETE ON staff_membership
BEGIN
  SELECT RAISE(ABORT, 'staff membership cannot be deleted');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_membership_insert_no_collision
BEFORE INSERT ON staff_membership
WHEN EXISTS (SELECT 1 FROM staff_membership WHERE user_id = NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'staff membership already exists');
END;

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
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

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_audit_event_reject_tokens
BEFORE INSERT ON staff_audit_event
WHEN lower(NEW.details) LIKE '%token%'
  OR lower(NEW.details) LIKE '%digest%'
  OR lower(NEW.details) LIKE '%secret%'
  OR lower(NEW.details) LIKE '%password%'
BEGIN
  SELECT RAISE(ABORT, 'staff audit details must not contain tokens or secrets');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_audit_event_insert_no_collision
BEFORE INSERT ON staff_audit_event
WHEN EXISTS (SELECT 1 FROM staff_audit_event WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'staff audit event already exists');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_audit_event_no_update
BEFORE UPDATE ON staff_audit_event
BEGIN
  SELECT RAISE(ABORT, 'staff audit events are immutable');
END;

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS staff_audit_event_no_delete
BEFORE DELETE ON staff_audit_event
BEGIN
  SELECT RAISE(ABORT, 'staff audit events are immutable');
END;
