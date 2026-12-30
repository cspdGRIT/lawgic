/** Reads a `data: {...}` event stream. The network can split a reply anywhere, including
 *  inside an event or a multi-byte character (every Hindi letter), so only complete lines
 *  are parsed and the rest waits for the next piece. */
export async function readEvents(response: Response, onEvent: (event: any) => void): Promise<void> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()!
    for (const line of lines) {
      if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)))
    }
    if (done) return
  }
}
