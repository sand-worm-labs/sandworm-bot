// Which notebook each question's research went into
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ResearchNotebooks1766200000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('CREATE TABLE research_notebooks (telegram_id bigint NOT NULL, question text NOT NULL, workspace_id text NOT NULL, notebook_id text NOT NULL, url text NOT NULL, updated_at bigint NOT NULL, PRIMARY KEY (telegram_id, question))')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE research_notebooks')
  }
}
