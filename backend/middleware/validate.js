import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

/**
 * Zod validation middleware for req.body / req.query / req.params.
 * Rejects invalid input with 400 and structured field errors.
 */
export const validate = ({ body, query, params } = {}) => (req, res, next) => {
  const details = [];

  if (params) {
    const parsed = params.safeParse(req.params);
    if (!parsed.success) {
      details.push(...parsed.error.issues.map((i) => ({ location: 'params', path: i.path.join('.'), message: i.message })));
    } else {
      req.validatedParams = parsed.data;
    }
  }

  if (query) {
    const parsed = query.safeParse(req.query);
    if (!parsed.success) {
      details.push(...parsed.error.issues.map((i) => ({ location: 'query', path: i.path.join('.'), message: i.message })));
    } else {
      req.validatedQuery = parsed.data;
    }
  }

  if (body) {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) {
      details.push(...parsed.error.issues.map((i) => ({ location: 'body', path: i.path.join('.'), message: i.message })));
    } else {
      req.validatedBody = parsed.data;
    }
  }

  if (details.length > 0) {
    return res.status(400).json({
      message: details[0]?.message || 'Validation failed',
      errors: details,
    });
  }

  return next();
};
