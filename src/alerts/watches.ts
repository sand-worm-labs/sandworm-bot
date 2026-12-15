// Watches in the database: a token or a wallet one person wants to hear about
import { User, Watch } from '#root/db/entities.js'
import { db } from '#root/db/index.js'

export type { Fired } from '#root/db/entities.js'
export { Watch }

const watches = () => db.getRepository(Watch)

export function watchesOf(telegramId: number) {
  return watches().find({ where: { telegramId }, order: { createdAt: 'ASC' } })
}

export function getWatch(id: number, telegramId: number) {
  return watches().findOneBy({ id, telegramId })
}

export function findWatch(telegramId: number, kind: Watch['kind'], network: string, address: string) {
  return watches().findOneBy({ telegramId, kind, network, address })
}

// Watches whose owner can still be reached
export function activeWatches(kind: Watch['kind']) {
  return watches()
    .createQueryBuilder('watch')
    .leftJoin(User, 'owner', 'owner.telegramId = watch.telegramId')
    .where('watch.kind = :kind', { kind })
    .andWhere('owner.blocked IS NOT TRUE')
    .getMany()
}

// Saving again changes the rules and the label; a known pool is kept when none is given
export async function saveWatch(watch: Omit<Watch, 'id' | 'fired' | 'mutedUntil' | 'createdAt'>) {
  const changed = watch.pool ? ['rules', 'label', 'pool'] : ['rules', 'label']
  await watches()
    .createQueryBuilder()
    .insert()
    .values({ ...watch, createdAt: Date.now() })
    .orUpdate(changed, ['telegram_id', 'kind', 'network', 'address'])
    .execute()
}

export function countWatches(telegramId: number, kind: Watch['kind']) {
  return watches().countBy({ telegramId, kind })
}

export async function removeWatch(id: number, telegramId: number) {
  await watches().delete({ id, telegramId })
}

export async function muteWatch(id: number, telegramId: number, until: number) {
  await watches().update({ id, telegramId }, { mutedUntil: until })
}

export async function setFired(id: number, fired: Watch['fired']) {
  await watches().update({ id }, { fired })
}

export async function setCursor(id: number, cursor: string) {
  await watches().update({ id }, { cursor })
}

export async function setPool(network: string, address: string, pool: string) {
  await watches().update({ kind: 'token', network, address }, { pool })
}
