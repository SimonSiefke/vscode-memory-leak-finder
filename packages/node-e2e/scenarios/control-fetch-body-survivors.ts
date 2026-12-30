const responses: Response[] = []

export const run = async () => {
  responses.push(await fetch('data:text/plain,unread'))
}
