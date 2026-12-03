import { applyDecorators, ArgumentMetadata, Body, PipeTransform, Query } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import { ZodTypeAny, z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export class ZodPipe<T extends ZodTypeAny> implements PipeTransform {
  constructor(private readonly schema: T) {}
  transform(value: unknown, _meta: ArgumentMetadata): z.infer<T> {
    return this.schema.parse(value ?? {}); // ZodError → 400 via exception filter
  }
}

/** Validated request body. Also documents the schema in OpenAPI. */
export const ZBody = <T extends ZodTypeAny>(schema: T) => Body(new ZodPipe(schema));
export const ZQuery = <T extends ZodTypeAny>(schema: T) => Query(new ZodPipe(schema));
export const ApiZodBody = (schema: ZodTypeAny) =>
  applyDecorators(ApiBody({ schema: zodToJsonSchema(schema, { target: 'openApi3' }) as Record<string, unknown> }));
