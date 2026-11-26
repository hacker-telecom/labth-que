import { Module } from '@nestjs/common';
import { AcademicAdminController } from './academic-admin.controller.js';
import { AcademicAdminService } from './academic-admin.service.js';
import { AcademicPublicController } from './academic-public.controller.js';

@Module({
  controllers: [AcademicPublicController, AcademicAdminController],
  providers: [AcademicAdminService],
})
export class AcademicModule {}
