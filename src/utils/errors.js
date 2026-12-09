export class AppError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}
export const badRequest = (message, errors) => new AppError(400, message, errors);
export const unauthorized = (message = 'Authentication required') => new AppError(401, message);
export const forbidden = (message = 'You do not have permission to perform this action') => new AppError(403, message);
export const notFound = (entity = 'Resource') => new AppError(404, `${entity} not found`);
export const conflict = (message, errors) => new AppError(409, message, errors);
export const unprocessable = (message, errors) => new AppError(422, message, errors);
