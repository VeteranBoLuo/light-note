-- NULL represents access until revoked. Keep the original expiry of every existing grant.
ALTER TABLE agent_access_grants MODIFY COLUMN expires_at BIGINT UNSIGNED NULL;
