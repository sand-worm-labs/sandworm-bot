// The bot's tables. Each column names its type: tsx does not emit the metadata TypeORM would otherwise read.
import type { RuleKey, Rules } from '#root/alerts/rules.js'
import type { Run, Thread } from '#root/sandworm/store.js'
import { Check, Column, Entity, PrimaryColumn, PrimaryGeneratedColumn, Unique } from 'typeorm'

const nullableText = { type: 'text', nullable: true } as const

@Entity('settings')
export class Setting {
  @PrimaryColumn({ type: 'text' })
  key!: string

  @Column({ type: 'jsonb' })
  value!: unknown
}

@Entity('users')
export class User {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @Column(nullableText)
  timezone!: string | null

  @Column({ ...nullableText, name: 'workspace_id' })
  workspaceId!: string | null

  @Column({ type: 'boolean', default: false })
  blocked!: boolean

  @Column({ type: 'boolean', name: 'live_updates', default: false })
  liveUpdates!: boolean
}

// The person's own Sandworm account, or the one their Telegram account signs in to
export type SignedInVia = 'sandworm' | 'telegram'

@Entity('accounts')
export class Account {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @Column({ type: 'text' })
  access!: string

  @Column({ type: 'text' })
  refresh!: string

  @Column({ type: 'bigint', name: 'expires_at' })
  expiresAt!: number

  @Column({ type: 'text', default: 'sandworm' })
  via!: SignedInVia
}

@Entity('runs')
export class RunRow {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @Column({ type: 'jsonb' })
  run!: Run
}

@Entity('threads')
export class ThreadRow {
  @PrimaryColumn({ type: 'text', name: 'message_key' })
  messageKey!: string

  @Column({ type: 'jsonb' })
  thread!: Thread

  @Column({ type: 'bigint', name: 'created_at' })
  createdAt!: number
}

export interface Fired { at: number, size: number }

@Entity('watches')
@Unique('watches_one_per_target', ['telegramId', 'kind', 'network', 'address'])
@Check('watches_kind_check', `kind IN ('token', 'wallet')`)
export class Watch {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'BY DEFAULT' })
  id!: number

  @Column({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @Column({ type: 'text' })
  kind!: 'token' | 'wallet'

  @Column({ type: 'text' })
  network!: string

  @Column({ type: 'text' })
  address!: string

  @Column({ type: 'text' })
  label!: string

  @Column(nullableText)
  pool!: string | null

  @Column({ type: 'jsonb' })
  rules!: Rules

  @Column({ type: 'jsonb', default: () => '\'{}\'' })
  fired!: Partial<Record<RuleKey, Fired>>

  @Column(nullableText)
  cursor!: string | null

  @Column({ type: 'bigint', name: 'muted_until', default: 0 })
  mutedUntil!: number

  @Column({ type: 'bigint', name: 'created_at' })
  createdAt!: number
}

// One price and liquidity reading of a watched token
@Entity('samples')
export class Sample {
  @PrimaryColumn({ type: 'text' })
  network!: string

  @PrimaryColumn({ type: 'text' })
  address!: string

  @PrimaryColumn({ type: 'bigint' })
  at!: number

  @Column({ type: 'double precision', nullable: true })
  price!: number | null

  @Column({ type: 'double precision', nullable: true })
  liquidity!: number | null
}

@Entity('seen')
export class Seen {
  @PrimaryColumn({ type: 'text' })
  key!: string

  @Column({ type: 'bigint' })
  at!: number
}

// A notebook whose new results are sent to a chat. `once` is a single run someone started from Telegram.
@Entity('reports')
export class Report {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @PrimaryColumn({ type: 'text', name: 'notebook_id' })
  notebookId!: string

  @Column({ type: 'text', name: 'workspace_id' })
  workspaceId!: string

  @Column({ type: 'text' })
  title!: string

  @Column({ ...nullableText, name: 'last_run' })
  lastRun!: string | null

  @Column({ type: 'boolean', default: false })
  once!: boolean
}

// Each person's own OpenRouter key for the chat agent, made the first time they need it. The key is told once and can't
// be read again, so it is kept, like a sign-in.
@Entity('model_keys')
export class ModelKey {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @Column({ type: 'text' })
  hash!: string

  @Column({ type: 'text' })
  key!: string
}

// The notebook a question's research went into, so asking it again updates that notebook instead of making another.
// `question` is the question as questionKey writes it; quick answers all share one.
@Entity('research_notebooks')
export class ResearchNotebook {
  @PrimaryColumn({ type: 'bigint', name: 'telegram_id' })
  telegramId!: number

  @PrimaryColumn({ type: 'text' })
  question!: string

  @Column({ type: 'text', name: 'workspace_id' })
  workspaceId!: string

  @Column({ type: 'text', name: 'notebook_id' })
  notebookId!: string

  @Column({ type: 'text' })
  url!: string

  @Column({ type: 'bigint', name: 'updated_at' })
  updatedAt!: number
}

export const ENTITIES = [Setting, User, Account, RunRow, ThreadRow, Watch, Sample, Seen, Report, ModelKey, ResearchNotebook]
