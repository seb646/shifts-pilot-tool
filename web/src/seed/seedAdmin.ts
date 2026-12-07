/**
 * Creates the first admin account from SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD.
 * Safe to run repeatedly: does nothing if that username already exists.
 *
 *   pnpm seed
 */
import config from '@payload-config'
import { getPayload } from 'payload'

const username = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase()
const password = process.env.SEED_ADMIN_PASSWORD

if (!username || !password) {
  console.log('SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD not set; skipping admin seed.')
  process.exit(0)
}
if (password.length < 12) {
  console.error('SEED_ADMIN_PASSWORD must be at least 12 characters.')
  process.exit(1)
}

const payload = await getPayload({ config })

const existing = await payload.count({
  collection: 'users',
  where: { username: { equals: username } },
  overrideAccess: true,
})

if (existing.totalDocs > 0) {
  payload.logger.info(`Admin "${username}" already exists; nothing to do.`)
} else {
  await payload.create({
    collection: 'users',
    data: { username, password, role: 'admin', status: 'active' },
    overrideAccess: true,
    context: { auditActor: 'seed' },
  })
  payload.logger.info(`Created admin "${username}". Change the password after first login.`)
}

process.exit(0)
