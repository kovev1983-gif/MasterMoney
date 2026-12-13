import type { NextFunction, Request, Response, RequestHandler } from 'express';

/**
 * Express 4 не ловит отказы промисов сам — без этой обёртки любая ошибка
 * в async-обработчике повисает и запрос уходит в таймаут.
 */
export function ah(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
