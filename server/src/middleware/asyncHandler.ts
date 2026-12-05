import { RequestHandler } from 'express';

/** Forward rejected async Express 4 handlers to the central error middleware. */
export const asyncHandler = <T extends RequestHandler>(handler: T): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
