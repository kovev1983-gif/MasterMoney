ALTER TABLE budgets ADD COLUMN proportional boolean NOT NULL DEFAULT false
  CHECK (NOT proportional OR kind = 'expense');
