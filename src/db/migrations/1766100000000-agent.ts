// The chat agent: each person's own AI key. Its conversations are kept by Mastra, in tables of its own.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Agent1766100000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('CREATE TABLE model_keys (telegram_id bigint PRIMARY KEY, hash text NOT NULL, key text NOT NULL)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE model_keys')
  }
}
