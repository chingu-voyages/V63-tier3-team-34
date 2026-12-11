import { Router } from 'express'
import { requireAuth } from '../middleware/require-auth.js'
import { eventIdParamsSchema } from '../schemas/events-schema.js'
import {
  answerInvitationSchema,
  checkInSchema,
  eventInvitationParamsSchema,
  invitationTokenParamsSchema,
  inviteGuestsSchema,
  sendInvitationSchema,
} from '../schemas/invitations-schema.js'
import * as invitationsService from '../services/invitations-service.js'

/**
 * The host's side of invitations, mounted at /api/events/:id/invitations. Every route needs a
 * login, and the service checks that the logged-in user is the event's host, except for
 * GET /me: any user can read their own invitation.
 */
export const eventInvitationsRouter = Router({ mergeParams: true })

eventInvitationsRouter.use(requireAuth)

eventInvitationsRouter.post('/', async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  const input = inviteGuestsSchema.parse(req.body)
  const result = await invitationsService.inviteGuests(id, req.user!, input)
  res.status(201).json(result)
})

eventInvitationsRouter.get('/', async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  const invitations = await invitationsService.listInvitations(id, req.user!.id)
  res.json({ invitations })
})

// The host puts themselves on the guest list as going. Removing that invitation undoes it.
eventInvitationsRouter.put('/me', async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  res.json({ invitation: await invitationsService.attendOwnEvent(id, req.user!) })
})

// The signed-in user's own invitation to the event, for anyone: not only for the host.
eventInvitationsRouter.get('/me', async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  res.json({ invitation: await invitationsService.getMyInvitation(id, req.user!.id) })
})

eventInvitationsRouter.delete('/:invitationId', async (req, res) => {
  const { id, invitationId } = eventInvitationParamsSchema.parse(req.params)
  await invitationsService.removeInvitation(id, invitationId, req.user!.id)
  res.status(204).end()
})

// The host checks a guest in at the event, or out again.
eventInvitationsRouter.patch('/:invitationId', async (req, res) => {
  const { id, invitationId } = eventInvitationParamsSchema.parse(req.params)
  const { checkedIn } = checkInSchema.parse(req.body)
  res.json({
    invitation: await invitationsService.setCheckedIn(id, invitationId, req.user!.id, checkedIn),
  })
})

// Emails the guest their invitation again, for when the first email did not go out or got lost.
eventInvitationsRouter.post('/:invitationId/send', async (req, res) => {
  const { id, invitationId } = eventInvitationParamsSchema.parse(req.params)
  const input = sendInvitationSchema.parse(req.body ?? {})
  res.json(await invitationsService.sendInvitationEmail(id, invitationId, req.user!, input))
})

/**
 * The guest's side, mounted at /api/invitations. No login needed: the token in the URL comes
 * from the guest's personal link and is what identifies them.
 */
export const invitationsRouter = Router()

invitationsRouter.get('/:token', async (req, res) => {
  const { token } = invitationTokenParamsSchema.parse(req.params)
  res.json(await invitationsService.getInvitationByToken(token))
})

invitationsRouter.patch('/:token', async (req, res) => {
  const { token } = invitationTokenParamsSchema.parse(req.params)
  const input = answerInvitationSchema.parse(req.body)
  // Whoever holds the link answers for the invited guest, signed in or not: which account an
  // invitation is in depends on the invited email alone (invitations-repo.ts).
  res.json(await invitationsService.answerInvitation(token, input))
})
