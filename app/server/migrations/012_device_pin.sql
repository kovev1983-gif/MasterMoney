-- Защита принадлежит одной сессии устройства. Другие входы того же пользователя независимы.
ALTER TABLE refresh_tokens
  ADD COLUMN pin_hash text,
  ADD COLUMN pin_failures smallint NOT NULL DEFAULT 0;
