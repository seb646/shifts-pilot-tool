/**
 * Seeds the standing signup codes (TEST and JOIN-SHIFTS), then the first admin account from
 * SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD, placed in the JOIN-SHIFTS cohort.
 * Safe to run repeatedly: existing codes and accounts are left as they are (an existing admin
 * with no cohort yet is moved into JOIN-SHIFTS).
 *
 *   pnpm seed
 */
import config from '@payload-config'
import { getPayload } from 'payload'

/** No expiry and no use limit; both start at 0 uses. */
const CODES = [
  { code: 'TEST', label: 'Test Invitation', cohort: 'Testing' },
  { code: 'JOIN-SHIFTS', label: 'Shifts Team Invitation', cohort: 'Shifts Team' },
] as const
const ADMIN_CODE = 'JOIN-SHIFTS'

const payload = await getPayload({ config })

const codeIds: Record<string, number> = {}
for (const c of CODES) {
  const found = await payload.find({
    collection: 'signup-codes',
    where: { code: { equals: c.code } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (found.docs[0]) {
    codeIds[c.code] = found.docs[0].id
    continue
  }
  const created = await payload.create({
    collection: 'signup-codes',
    data: { ...c, active: true, useCount: 0 },
    overrideAccess: true,
    context: { auditActor: 'seed' },
  })
  codeIds[c.code] = created.id
  payload.logger.info(`Created signup code ${c.code} (cohort “${c.cohort}”).`)
}

const username = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase()
const password = process.env.SEED_ADMIN_PASSWORD

if (!username || !password) {
  payload.logger.info('SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD not set; skipping admin seed.')
  process.exit(0)
}
if (password.length < 12) {
  payload.logger.error('SEED_ADMIN_PASSWORD must be at least 12 characters.')
  process.exit(1)
}

const team = CODES.find((c) => c.code === ADMIN_CODE)!
const existing = await payload.find({
  collection: 'users',
  where: { username: { equals: username } },
  limit: 1,
  depth: 0,
  overrideAccess: true,
})
const admin = existing.docs[0]

if (admin) {
  if (!admin.cohort) {
    await payload.update({
      collection: 'users',
      id: admin.id,
      data: { cohort: team.cohort, signupCode: codeIds[ADMIN_CODE] },
      overrideAccess: true,
      context: { auditActor: 'seed' },
    })
    payload.logger.info(`Admin "${username}" already exists; moved into the ${ADMIN_CODE} cohort.`)
  } else {
    payload.logger.info(`Admin "${username}" already exists; nothing to do.`)
  }
} else {
  await payload.create({
    collection: 'users',
    data: {
      username,
      password,
      role: 'admin',
      status: 'active',
      signupCode: codeIds[ADMIN_CODE],
      cohort: team.cohort,
    },
    overrideAccess: true,
    context: { auditActor: 'seed' },
  })
  payload.logger.info(`Created admin "${username}". Change the password after first login.`)
}

process.exit(0)
