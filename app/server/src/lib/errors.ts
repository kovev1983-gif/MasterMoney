export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, 'bad_request', message, details);

export const unauthorized = (message = 'Требуется вход в систему') =>
  new AppError(401, 'unauthorized', message);

export const forbidden = (message = 'Недостаточно прав') =>
  new AppError(403, 'forbidden', message);

export const notFound = (message = 'Не найдено') =>
  new AppError(404, 'not_found', message);

export const conflict = (message: string, details?: unknown) =>
  new AppError(409, 'conflict', message, details);
