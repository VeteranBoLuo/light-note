-- Website-only label for each authorization. Existing credentials and deadlines are preserved.
ALTER TABLE agent_access_grants ADD COLUMN display_name VARCHAR(60) CHARACTER SET utf8mb4 NULL;
