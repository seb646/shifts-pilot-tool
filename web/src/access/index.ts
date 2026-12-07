import type { Access, FieldAccess, PayloadRequest } from 'payload'

export const ROLES = ['admin', 'researcher', 'participant'] as const
export type Role = (typeof ROLES)[number]

type MaybeUser =
  { id?: number | string; role?: Role | null; collection?: string } | null | undefined

export const roleOf = (user: MaybeUser): Role | null =>
  user && user.collection === 'users' && user.role ? user.role : null

export const userIsAdmin = (user: MaybeUser) => roleOf(user) === 'admin'
export const userIsStaff = (user: MaybeUser) => {
  const role = roleOf(user)
  return role === 'admin' || role === 'researcher'
}

/** Full access for admins only. */
export const isAdmin: Access = ({ req }) => userIsAdmin(req.user as MaybeUser)

/** Read access for the research team (admins and read-only researchers). */
export const isAdminOrResearcher: Access = ({ req }) => userIsStaff(req.user as MaybeUser)

/** Staff see everything; a participant sees only their own user record. */
export const isStaffOrSelf: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsStaff(user)) return true
  if (user?.id != null && roleOf(user) === 'participant') {
    return { id: { equals: user.id } }
  }
  return false
}

/** Admins can update anyone; a participant can update only their own record. */
export const isAdminOrSelf: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsAdmin(user)) return true
  if (user?.id != null && roleOf(user) === 'participant') {
    return { id: { equals: user.id } }
  }
  return false
}

/** Field-level: only admins may set or change this field. */
export const adminOnlyField: FieldAccess = ({ req }) => userIsAdmin(req.user as MaybeUser)

/** Field-level: staff may read this field; participants may not. */
export const staffOnlyField: FieldAccess = ({ req }) => userIsStaff(req.user as MaybeUser)

/** Who may open the Payload admin panel at /admin. */
export const canUseAdminPanel = ({ req }: { req: PayloadRequest }) =>
  userIsStaff(req.user as MaybeUser)

export const nobody: Access = () => false

const participantId = (user: MaybeUser) =>
  roleOf(user) === 'participant' && user?.id != null ? user.id : null

/** Survey versions: staff see all; participants only the published one. */
export const staffOrPublishedVersion: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsStaff(user)) return true
  return participantId(user) != null ? { status: { equals: 'published' } } : false
}

/** Sections and questions: staff see all; participants only those of the published version. */
export const staffOrPublishedContent: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsStaff(user)) return true
  return participantId(user) != null ? { 'surveyVersion.status': { equals: 'published' } } : false
}

/** Responses: staff see all; a participant sees only their own. */
export const staffOrOwnResponse: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsStaff(user)) return true
  const id = participantId(user)
  return id != null ? { user: { equals: id } } : false
}

/** Answers: staff see all; a participant sees only answers on their own response. */
export const staffOrOwnAnswers: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (userIsStaff(user)) return true
  const id = participantId(user)
  return id != null ? { 'response.user': { equals: id } } : false
}
