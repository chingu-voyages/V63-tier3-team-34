import { Router } from 'express'
import { requireAuth } from '../middleware/require-auth.js'
import {
  createEventSchema,
  eventIdParamsSchema,
  listEventsQuerySchema,
  shareTokenParamsSchema,
  updateEventSchema,
} from '../schemas/events-schema.js'
import * as eventsService from '../services/events-service.js'
import {
  createRegistrationSchema,
  registrationIdParamsSchema,
  updateRegistrationSchema,
} from '../schemas/registrations-schema.js'
import * as registrationsService from '../services/registrations-service.js'
import * as eventInsightsService from '../services/event-insights-service.js'

export const eventsRouter = Router()

eventsRouter.post('/', requireAuth, async (req, res) => {
  const input = createEventSchema.parse(req.body)
  const event = await eventsService.createEvent(input, req.user!.id)
  res.status(201).json(event)
})

// Only the logged-in user's own events: there is no list of everyone's events.
eventsRouter.get('/', requireAuth, async (req, res) => {
  const query = listEventsQuerySchema.parse(req.query)
  res.json(await eventsService.listEventsForHost(req.user!.id, query))
})

// The events of every host that the user can see: public ones, and their own private ones.
eventsRouter.get('/all', requireAuth, async (req, res) => {
  const query = listEventsQuerySchema.parse(req.query)

  res.json(await eventsService.listAllEvents(req.user!.id, query))
})

// The events the user is going to: an invitation in their account is accepted.
eventsRouter.get('/attending', requireAuth, async (req, res) => {
  const query = listEventsQuerySchema.parse(req.query)
  res.json(await eventsService.listAttendingEvents(req.user!.id, query))
})

eventsRouter.get('/share/:shareToken', async (req, res) => {
  const { shareToken } = shareTokenParamsSchema.parse(req.params)
  const event = await eventsService.getEventByShareToken(shareToken)
  res.json(event)
})

// Register the signed-in user for an event.
eventsRouter.post('/:id/registrations', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  const input = createRegistrationSchema.parse(req.body)

  const registration = await registrationsService.createRegistration(id, req.user!.id, input)

  res.status(201).json(registration)
})

// Get the signed-in user's registration for an event: `null` when they have none.
eventsRouter.get('/:id/registrations/me', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)

  const registration = await registrationsService.getMyRegistration(id, req.user!.id)

  // Without the `?? null` the body would be empty, which is not JSON.
  res.json(registration ?? null)
})

// Organizer-only: list registrations for an event.
eventsRouter.get('/:id/registrations', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)

  const registrations = await registrationsService.listRegistrations(id, req.user!.id)

  res.json(registrations)
})

// Organizer-only: accept or decline a registration.
eventsRouter.patch('/:id/registrations/:registrationId', requireAuth, async (req, res) => {
  const { id, registrationId } = registrationIdParamsSchema.parse(req.params)
  const input = updateRegistrationSchema.parse(req.body)

  const registration = await registrationsService.updateRegistration(
    id,
    registrationId,
    req.user!.id,
    input,
  )

  res.json(registration)
})

// Organizer-only: generate AI insights for an event.
eventsRouter.post('/:id/insights', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)

  const insights = await eventInsightsService.createEventInsights(id, req.user!.id)

  res.json(insights)
})

eventsRouter.get('/:id', async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  const event = await eventsService.getEventById(id)
  res.json(event)
})

eventsRouter.patch('/:id', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  const input = updateEventSchema.parse(req.body)
  const event = await eventsService.updateEvent(id, input, req.user!.id)
  res.json(event)
})

eventsRouter.delete('/:id', requireAuth, async (req, res) => {
  const { id } = eventIdParamsSchema.parse(req.params)
  await eventsService.deleteEvent(id, req.user!.id)
  res.status(204).end()
})
