import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { materialSchema, reorderSchema, unitSchema } from '@eduorbit/shared';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { ApiZodBody, ZBody } from '../common/zod';
import { ContentService } from './content.service';

const id = new ParseUUIDPipe();

@ApiTags('content')
@Controller()
export class ContentController {
  constructor(private readonly svc: ContentService) {}

  @Get('offerings/:id/content')
  content(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.content(u, oid);
  }

  @Post('offerings/:id/units')
  @ApiZodBody(unitSchema)
  createUnit(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(unitSchema) b: z.infer<typeof unitSchema>) {
    return this.svc.createUnit(u, oid, b);
  }
  @Post('offerings/:id/units/reorder')
  @HttpCode(200)
  reorderUnits(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(reorderSchema) b: z.infer<typeof reorderSchema>) {
    return this.svc.reorderUnits(u, oid, b.ids);
  }
  @Patch('units/:id')
  updateUnit(@CurrentUser() u: AuthUser, @Param('id', id) uid: string, @ZBody(unitSchema) b: z.infer<typeof unitSchema>) {
    return this.svc.updateUnit(u, uid, b);
  }
  @Delete('units/:id')
  deleteUnit(@CurrentUser() u: AuthUser, @Param('id', id) uid: string) {
    return this.svc.deleteUnit(u, uid);
  }

  @Post('offerings/:id/materials')
  @ApiZodBody(materialSchema)
  createMaterial(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(materialSchema) b: z.infer<typeof materialSchema>) {
    return this.svc.createMaterial(u, oid, b);
  }
  @Post('offerings/:id/materials/reorder')
  @HttpCode(200)
  reorderMaterials(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(reorderSchema.extend({ unitId: z.string().uuid().nullable() })) b: { unitId: string | null; ids: string[] }) {
    return this.svc.reorderMaterials(u, oid, b);
  }
  @Patch('materials/:id')
  updateMaterial(@CurrentUser() u: AuthUser, @Param('id', id) mid: string, @ZBody(materialSchema) b: z.infer<typeof materialSchema>) {
    return this.svc.updateMaterial(u, mid, b);
  }
  @Delete('materials/:id')
  deleteMaterial(@CurrentUser() u: AuthUser, @Param('id', id) mid: string) {
    return this.svc.deleteMaterial(u, mid);
  }
  @Post('materials/:id/complete')
  @HttpCode(200)
  complete(@CurrentUser() u: AuthUser, @Param('id', id) mid: string) {
    return this.svc.setCompletion(u, mid, true);
  }
  @Delete('materials/:id/complete')
  uncomplete(@CurrentUser() u: AuthUser, @Param('id', id) mid: string) {
    return this.svc.setCompletion(u, mid, false);
  }
}
