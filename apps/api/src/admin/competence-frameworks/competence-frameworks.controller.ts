// SPDX-License-Identifier: EUPL-1.2
import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import {
  type AdminCompetenceFramework,
  type AdminCompetenceFrameworkList,
  type CompetenceFrameworkPatch,
  competenceFrameworkPatch,
} from '@oecp/schemas';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminJwtGuard } from '../auth/admin-jwt.guard.js';
import type { AdminPrincipal } from '../auth/claims.js';
import { CurrentAdmin, RequireRoles } from '../auth/decorators.js';
import { CompetenceFrameworksAdminService } from './competence-frameworks.service.js';

/**
 * The *Competence frameworks* page (ADR-0019): alliance_admin only. Errors:
 * 404 `oecp.request.not_found` (unknown or malformed key), 400 validation.
 */
@Controller('api/admin/v1')
@UseGuards(AdminJwtGuard)
@RequireRoles(['alliance_admin'])
export class CompetenceFrameworksController {
  constructor(private readonly frameworks: CompetenceFrameworksAdminService) {}

  @Get('competence-frameworks')
  async list(): Promise<AdminCompetenceFrameworkList> {
    return { items: await this.frameworks.list() };
  }

  @Patch('competence-frameworks/:key')
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('key') key: string,
    @Body(new ZodValidationPipe(competenceFrameworkPatch)) body: CompetenceFrameworkPatch,
  ): Promise<AdminCompetenceFramework> {
    return this.frameworks.update(admin, key, body);
  }
}
