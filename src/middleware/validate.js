import { badRequest } from '../utils/errors.js';
import { idParam } from '../validators/common.js';

const parse = (schema, value, where) => {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    throw badRequest('Validation failed', result.error.issues.map((i) => ({ field: [where, ...i.path].join('.'), message: i.message })));
  }
  return result.data;
};

/** Parsed values land in req.valid; controllers never read raw input. */
export const validate = ({ body, query, params } = {}) => (req, res, next) => {
  req.valid = {
    body: body && parse(body, req.body, 'body'),
    query: query && parse(query, req.query, 'query'),
    params: params && parse(params, req.params, 'params'),
  };
  next();
};

export const withId = (schemas = {}) => validate({ ...schemas, params: idParam });

export function requireIdempotencyKey(req, res, next) {
  const key = req.get('idempotency-key');
  if (!key || !/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw badRequest('An Idempotency-Key header (8-80 letters, digits, - or _) is required');
  req.idempotencyKey = key;
  next();
}
