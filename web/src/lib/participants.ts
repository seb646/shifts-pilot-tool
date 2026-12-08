import { randomBytes } from 'crypto'

/**
 * Participant IDs are what staff see in exports and the response viewer instead of usernames.
 * Linked responses use the account number (P-0030); anonymized ones get a random ID (A-7f3a9c2e)
 * that can't be traced back to the account.
 */
export const participantIdFor = (userId: number | string) => `P-${String(userId).padStart(4, '0')}`

export const anonymousId = () => `A-${randomBytes(4).toString('hex')}`
