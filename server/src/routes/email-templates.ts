import { Router } from 'express'
import { requireAuth } from '../middleware/require-auth.js'
import {
  createEmailTemplateSchema,
  draftEmailMessageSchema,
  emailTemplateParamsSchema,
  previewEmailTemplateSchema,
  updateEmailTemplateSchema,
} from '../schemas/email-templates-schema.js'
import * as emailTemplatesService from '../services/email-templates-service.js'

/**
 * The signed-in host's own invitation emails, mounted at /api/email-templates. A host can have
 * several, and picks one when inviting guests (routes/invitations.ts).
 */
export const emailTemplatesRouter = Router()

emailTemplatesRouter.use(requireAuth)

emailTemplatesRouter.get('/', async (req, res) => {
  res.json(await emailTemplatesService.listEmailTemplates(req.user!.id))
})

emailTemplatesRouter.post('/', async (req, res) => {
  const input = createEmailTemplateSchema.parse(req.body)
  res.status(201).json(await emailTemplatesService.createEmailTemplate(req.user!.id, input))
})

// A POST, as it takes a body: nothing is saved. Before /:templateId, which it is not.
emailTemplatesRouter.post('/preview', (req, res) => {
  const input = previewEmailTemplateSchema.parse(req.body)
  res.json(emailTemplatesService.previewInvitationTemplate(req.user!, input))
})

// Has the AI write a message. It only answers with the message: saving it is up to the host.
emailTemplatesRouter.post('/draft', async (req, res) => {
  const input = draftEmailMessageSchema.parse(req.body)
  res.json(await emailTemplatesService.draftEmailMessage(req.user!.id, input))
})

emailTemplatesRouter.patch('/:templateId', async (req, res) => {
  const { templateId } = emailTemplateParamsSchema.parse(req.params)
  const input = updateEmailTemplateSchema.parse(req.body)
  res.json(await emailTemplatesService.updateEmailTemplate(templateId, req.user!.id, input))
})

emailTemplatesRouter.delete('/:templateId', async (req, res) => {
  const { templateId } = emailTemplateParamsSchema.parse(req.params)
  await emailTemplatesService.deleteEmailTemplate(templateId, req.user!.id)
  res.status(204).end()
})
