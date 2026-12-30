/**
 * The command line is wrong, so the message alone is enough and a stack trace would only be noise.
 */
export class CliArgumentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CliArgumentError'
  }
}
