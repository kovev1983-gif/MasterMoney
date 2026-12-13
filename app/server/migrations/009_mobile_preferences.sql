ALTER TABLE users ADD COLUMN ai_model text;
ALTER TABLE persons ADD COLUMN is_self boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX persons_one_self ON persons(user_id) WHERE is_self;

CREATE FUNCTION sync_self_person() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO persons(user_id, name, photo_id, sort, is_self)
  VALUES (NEW.id, NEW.name, NEW.photo_id, 0, true)
  ON CONFLICT (user_id) WHERE is_self DO UPDATE
  SET name = EXCLUDED.name, photo_id = EXCLUDED.photo_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_sync_self AFTER INSERT OR UPDATE OF name, photo_id ON users
FOR EACH ROW EXECUTE FUNCTION sync_self_person();

INSERT INTO persons(user_id, name, photo_id, sort, is_self)
SELECT id, name, photo_id, 0, true FROM users;
