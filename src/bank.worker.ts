import { NAMES, render } from './bank'

const send = self.postMessage.bind(self) as unknown as (m: unknown, move: ArrayBuffer[]) => void
for (const name of NAMES) { const c = render(name); send(c, c.ch.map((x) => x.buffer)) }
