import { Body, Controller, Get, Inject, Module, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AppException } from '../../../src/common/errors/app.exception.js';
import type { Database } from '../../../src/database/client.js';
import { faculties, roles } from '../../../src/database/schema/index.js';
import { DATABASE } from '../../../src/infra/database/database.module.js';

export const echoSchema = z.object({
  title: z.string().min(3),
  examYear: z.coerce.number().int().min(1950).max(2100),
  tags: z.array(z.string()).default([]),
});

/**
 * Routes réservées aux tests de bout en bout : elles exercent la chaîne
 * réelle (validation, filtre d'erreurs, base, limitation) sans dépendre
 * d'un module métier. Jamais chargées par l'application.
 */
@Controller('__test')
class TestRoutesController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Post('echo')
  echo(@Body({ schema: echoSchema }) body: z.infer<typeof echoSchema>) {
    return body;
  }

  @Get('items/:id')
  item(@Param('id', { schema: z.uuid() }) id: string) {
    return { id };
  }

  @Get('boom')
  boom(): never {
    throw new Error('détail interne confidentiel : chemin /srv/secret');
  }

  @Get('app-error')
  appError(): never {
    throw new AppException(404, 'PROGRAM_NOT_FOUND', 'Filière introuvable.');
  }

  @Post('duplicate')
  async duplicate() {
    const code = `TEST_${Date.now()}`;
    await this.db.insert(roles).values({ code, label: 'Test' });
    await this.db.insert(roles).values({ code, label: 'Test' });
  }

  @Post('rule-violation')
  async ruleViolation() {
    await this.db.insert(faculties).values({ kind: 'FACULTE', name: `F ${Date.now()}`, slug: 'Slug Invalide' });
  }

  @Get('limited')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  limited() {
    return { ok: true };
  }
}

@Module({ controllers: [TestRoutesController] })
export class TestRoutesModule {}
