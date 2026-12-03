import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';

/** Uniform error envelope: { statusCode, error, message, fieldErrors?, requestId }. Never leaks stack traces or SQL. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();

    if (exception instanceof ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of exception.issues) {
        const key = issue.path.join('.') || '_';
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return res.status(400).json({ statusCode: 400, error: 'ValidationError', message: 'Please correct the highlighted fields.', fieldErrors, requestId });
    }
    if (exception instanceof ThrottlerException) {
      return res.status(429).json({ statusCode: 429, error: 'TooManyRequests', message: 'Too many requests. Please wait a moment and try again.', requestId });
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      const extra = typeof body === 'object' ? (body as Record<string, unknown>) : {};
      return res.status(status).json({
        statusCode: status,
        error: (extra.error as string) ?? HttpStatus[status] ?? 'Error',
        message: Array.isArray(message) ? message.join('; ') : message,
        ...(extra.fieldErrors ? { fieldErrors: extra.fieldErrors } : {}),
        requestId,
      });
    }
    const pgCode = (exception as { code?: string; cause?: { code?: string } })?.code ?? (exception as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      return res.status(409).json({ statusCode: 409, error: 'Conflict', message: 'A record with these details already exists.', requestId });
    }
    if (pgCode === '23503') {
      return res.status(409).json({ statusCode: 409, error: 'Conflict', message: 'This record is referenced by other data or references missing data.', requestId });
    }
    if (pgCode === '22P02') {
      return res.status(400).json({ statusCode: 400, error: 'BadRequest', message: 'Invalid identifier.', requestId });
    }
    this.logger.error(`[${requestId}] ${req.method} ${req.url}: ${(exception as Error)?.stack ?? String(exception)}`);
    return res.status(500).json({ statusCode: 500, error: 'InternalServerError', message: 'Something went wrong. Please try again.', requestId });
  }
}
