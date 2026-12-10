import express, { Router, type ErrorRequestHandler } from 'express'
import { requireAuth } from '../middleware/require-auth.js'
import * as uploadsService from '../services/uploads-service.js'

export const uploadsRouter = Router()

// The request body is the image file itself, not JSON and not a multipart form.
const imageBody = express.raw({ type: 'image/*', limit: uploadsService.MAX_IMAGE_BYTES })

// The login is checked first, so the server does not read megabytes sent by an anonymous visitor.
uploadsRouter.post('/', requireAuth, imageBody, async (req, res) => {
  // express.raw only reads a body whose Content-Type is an image type.
  if (!Buffer.isBuffer(req.body)) throw uploadsService.unsupportedImage()
  const url = await uploadsService.saveEventImage(req.body, req.user!.id)
  res.status(201).json({ url })
})

// express.raw reports a body over the limit in its own words; say what the limit is instead.
const tooLarge: ErrorRequestHandler = (err, _req, _res, next) => {
  next(err?.type === 'entity.too.large' ? uploadsService.imageTooLarge() : err)
}
uploadsRouter.use(tooLarge)
