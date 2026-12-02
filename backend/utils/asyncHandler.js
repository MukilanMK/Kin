/**
 * Wraps an async Express route handler so rejected promises
 * are forwarded to Express's error-handling middleware.
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export default asyncHandler;
