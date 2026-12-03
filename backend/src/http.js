import { z } from 'zod';
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
export const id = z.string().uuid();
export const instant = z.iso.datetime({ offset: true });
export function check(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}
