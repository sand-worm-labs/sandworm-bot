// Which way a stored sign-in was made: the person's own Sandworm account, or the one their Telegram account signs in to
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AccountVia1766000000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE accounts ADD COLUMN via text NOT NULL DEFAULT 'sandworm' CONSTRAINT accounts_via_check CHECK (via IN ('sandworm', 'telegram'))`)
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE accounts DROP COLUMN via')
  }
}
