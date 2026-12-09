import { config } from '../config.js'
import { createDiskStorage } from './disk-storage.js'
import { createGcsStorage } from './gcs-storage.js'
import type { ImageStorage } from './image-storage.js'

/** True when images are files on this machine, which the server then has to serve itself. */
export const imagesOnDisk = !config.gcsBucket

/** Where uploaded images are public when they are on disk. Goes through the client's /api proxy. */
export const DISK_IMAGES_PATH = '/api/uploads'

export const imageStorage: ImageStorage = imagesOnDisk
  ? createDiskStorage(config.uploadsDir, `${config.clientOrigin}${DISK_IMAGES_PATH}`)
  : createGcsStorage(config.gcsBucket)
