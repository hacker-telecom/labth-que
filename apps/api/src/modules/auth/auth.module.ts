import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { SessionService } from './session.service.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [SessionService, LoginAttemptsService],
  exports: [SessionService],
})
export class AuthModule {}
