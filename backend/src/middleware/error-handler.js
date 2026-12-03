import { ZodError } from 'zod';
import { HttpError } from '../http.js';
export function notFoundHandler(_request, response) {
  response.status(404).json({ error: { message: 'Route not found.' } });
}

export function errorHandler(error, _request, response, _next) {
  if (error instanceof HttpError)
    return response.status(error.status).json({ error: { message: error.message } });
  if (error instanceof ZodError)
    return response
      .status(400)
      .json({
        error: {
          message: 'Invalid request fields.',
          fields: error.issues.slice(0, 10).map((i) => i.path.join('.')),
        },
      });
  if (error.code === '23503')
    return response
      .status(422)
      .json({ error: { message: 'Referenced record is missing from this source.' } });
  if (['ECONNREFUSED', '57P01', '28P01', '3D000'].includes(error.code))
    return response.status(503).json({ error: { message: 'Database unavailable.' } });
  if (error.type === 'entity.too.large') {
    return response.status(413).json({ error: { message: 'Request body is too large.' } });
  }

  if (error.message === 'Origin is not allowed by CORS.') {
    return response.status(403).json({ error: { message: 'Request origin is not allowed.' } });
  }

  const status =
    Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  const message = status === 500 ? 'An unexpected server error occurred.' : 'Invalid request.';
  return response.status(status).json({ error: { message } });
}
