// The bot's state in Postgres: sign-ins, research, alerts and reports. It holds account access, so keep the database private.
import { config } from '#root/config.js'
import { ENTITIES, Seen } from '#root/db/entities.js'
import { importSqlite } from '#root/db/import-sqlite.js'
import { Start1765900000000 } from '#root/db/migrations/1765900000000-start.js'
import { AccountVia1766000000000 } from '#root/db/migrations/1766000000000-account-via.js'
import { Agent1766100000000 } from '#root/db/migrations/1766100000000-agent.js'
import { ResearchNotebooks1766200000000 } from '#root/db/migrations/1766200000000-research-notebooks.js'
import pg from 'pg'
import { DataSource } from 'typeorm'

// Telegram ids and millisecond times are bigint; all of them fit in a JS number
pg.types.setTypeParser(pg.types.builtins.INT8, Number)

export const db = new DataSource({
  type: 'postgres',
  url: config.databaseUrl,
  entities: ENTITIES,
  migrations: [Start1765900000000, AccountVia1766000000000, Agent1766100000000, ResearchNotebooks1766200000000],
  migrationsTransactionMode: 'each',
})

// Connects, brings the tables up to date, then takes in an old SQLite file if one is left
export async function openDatabase() {
  await db.initialize()
  await db.runMigrations()
  await importSqlite(db)
}

// Remembers a key once; true the first time it is seen
export async function firstSight(key: string) {
  const result = await db.createQueryBuilder().insert().into(Seen).values({ key, at: Date.now() }).orIgnore().returning('key').execute()
  return result.raw.length > 0
}
