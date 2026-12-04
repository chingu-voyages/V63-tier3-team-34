import { z } from 'zod'
import { registrationStatuses } from '../db/schema.js'

export const createRegistrationSchema = z
  .object({
    referralSource: z
      .enum(['Email', 'Social Media', 'Referral', 'Other', 'Unknown'])
      .optional()
      .default('Unknown'),
    referralOther: z.string().trim().max(250).optional(),
  })
  .refine((data) => data.referralSource !== 'Other' || Boolean(data.referralOther?.trim()), {
    error: 'Please explain how you heard about this event',
    path: ['referralOther'],
  })

export const updateRegistrationSchema = z.object({
  status: z.enum(
    registrationStatuses.filter((status) => status !== 'open') as ['accepted', 'declined'],
  ),
})

export const registrationIdParamsSchema = z.object({
  id: z.uuid(),
  registrationId: z.uuid(),
})

export type CreateRegistrationInput = z.infer<typeof createRegistrationSchema>

export type UpdateRegistrationInput = z.infer<typeof updateRegistrationSchema>
