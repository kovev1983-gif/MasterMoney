import bcrypt from 'bcryptjs';

// bcryptjs (чистый JS) выбран намеренно: argon2 и нативный bcrypt требуют
// компиляции нативного модуля, которой на машинах разработки под Windows
// без build tools нет.
const ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
