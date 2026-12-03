-- MFA (TOTP) por usuario.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mfa_secret text;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mfa_enabled smallint NOT NULL DEFAULT 0;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mfa_recovery_codes text;
