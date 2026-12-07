import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** API hataları; hepsi ProblemDetail ({type,title,status,detail,instance}) olarak döner. */
export class ApiError extends Error {
  constructor(readonly status: ContentfulStatusCode, message: string) {
    super(message);
  }
}

/** 404; başka kullanıcıya ait kayıtlar da "bulunamadı" sayılır. */
export class NotFoundError extends ApiError {
  constructor(message: string) {
    super(404, message);
  }
}

/** 422; mesaj kullanıcıya gösterilir, Türkçe olmalı. */
export class BusinessRuleError extends ApiError {
  constructor(message: string) {
    super(422, message);
  }
}

/** 400; istek biçimi/doğrulama hatası. */
export class BadRequestError extends ApiError {
  constructor(message = 'Invalid request content.') {
    super(400, message);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Unauthorized') {
    super(401, message);
  }
}

const TITLES: Partial<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
};

export function problem(c: Context, status: ContentfulStatusCode, detail: string) {
  return c.json(
    { type: 'about:blank', title: TITLES[status] ?? 'Error', status, detail, instance: c.req.path },
    status,
    { 'Content-Type': 'application/problem+json' },
  );
}
