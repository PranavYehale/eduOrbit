import { Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { limit } from '../common/throttle';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, Public } from '../common/decorators';
import { ZBody, ZQuery } from '../common/zod';
import { FilesService } from './files.service';

const uploadBody = z.object({
  purpose: z.enum(['MATERIAL', 'SUBMISSION', 'AVATAR', 'DISCUSSION', 'ANNOUNCEMENT']),
  offeringId: z.string().uuid().optional(),
  assignmentId: z.string().uuid().optional(),
});

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @Throttle(limit(60))
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 200 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, purpose: { type: 'string' }, offeringId: { type: 'string' }, assignmentId: { type: 'string' } } } })
  upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File, @ZBody(uploadBody) b: z.infer<typeof uploadBody>) {
    return this.files.upload(u, file, b);
  }

  /** Returns a short-lived signed URL after checking the caller may access the file. */
  @Get(':id/url')
  url(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZQuery(z.object({ disposition: z.enum(['inline', 'attachment']).default('inline') })) q: { disposition: 'inline' | 'attachment' }) {
    return this.files.signedUrl(u, id, q.disposition);
  }

  /** Direct streaming avatar endpoint for authenticated users in the same institution. */
  @Get(':id/avatar')
  async avatar(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { file, stream } = await this.files.openAvatar(u, id);
    res.set({
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, max-age=3600',
    });
    return new StreamableFile(stream);
  }

  @Public()
  @Get(':id/content')
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('exp') exp: string,
    @Query('disp') disp: string,
    @Query('sig') sig: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { file, stream, disposition } = await this.files.openSigned(id, Number(exp), disp, sig ?? '');
    res.set({
      'Content-Type': file.mimeType,
      'Content-Length': String(file.sizeBytes),
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-site',
    });
    return new StreamableFile(stream);
  }
}
