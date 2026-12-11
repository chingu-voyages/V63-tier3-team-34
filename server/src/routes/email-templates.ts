import { Router } from 'express'
import { requireAuth } from '../middleware/require-auth.js'
import {
  emailTemplateSchema,
  previewEmailTemplateSchema,
} from '../schemas/email-templates-schema.js'
import * as emailTemplatesService from '../services/email-templates-service.js'

/**
 * The signed-in host's own invitation email, mounted at /api/email-templates. Each host has
 * one, used for every event they invite guests to.
 */
export const emailTemplatesRouter = Router()

emailTemplatesRouter.use(requireAuth)

emailTemplatesRouter.get('/invitation', async (req, res) => {
  res.json(await emailTemplatesService.getInvitationTemplate(req.user!.id))
})

emailTemplatesRouter.put('/invitation', async (req, res) => {
  const input = emailTemplateSchema.parse(req.body)
  res.json(await emailTemplatesService.saveInvitationTemplate(req.user!.id, input))
})

emailTemplatesRouter.delete('/invitation', async (req, res) => {
  await emailTemplatesService.resetInvitationTemplate(req.user!.id)
  res.status(204).end()
})

// A POST, as it takes a body: nothing is saved.
emailTemplatesRouter.post('/invitation/preview', (req, res) => {
  const input = previewEmailTemplateSchema.parse(req.body)
  res.json(emailTemplatesService.previewInvitationTemplate(req.user!, input))
})
