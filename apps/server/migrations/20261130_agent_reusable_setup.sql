-- Permit new grants to use only a token. Retain digests for existing setup codes.
ALTER TABLE agent_access_grants MODIFY COLUMN code_hash BINARY(32) NULL;
