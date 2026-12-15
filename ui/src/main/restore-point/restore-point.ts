import { logger } from '../logger/logger'

// Use the same verified Windows checkpoint operation as the dashboard.
const utility: { dispatch: (action: string) => Promise<{id: string}> } = require('../../../utility-service.cjs')

export async function createRestorePoint(): Promise<{ success: boolean; message: string }> {
  try {
    const result = await utility.dispatch('checkpoint')
    return { success: true, message: 'Created Windows restore point #' + result.id }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not create a restore point.'
    logger.info(message)
    return { success: false, message }
  }
}
