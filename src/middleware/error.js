import { AppError, notFound } from '../utils/errors.js';

export const unknownRoute = () => {
  throw notFound('Route');
};

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = error instanceof AppError ? error.status : 500;
  let message = error.message;
  if (error.type === 'entity.parse.failed') [status, message] = [400, 'Request body is not valid JSON'];
  else if (error.type === 'entity.too.large') [status, message] = [413, 'Request body is too large'];
  else if (error.code === 11000) [status, message] = [409, 'A record with these unique values already exists'];
  else if (status === 500) {
    console.error(error);
    message = 'Something went wrong'; // never leak internals
  }
  res.status(status).json({ success: false, message, ...(error.errors ? { errors: error.errors } : {}) });
}
