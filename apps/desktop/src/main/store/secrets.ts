import { readFile } from 'node:fs/promises'
import { writeAtomic } from './file'

export interface Cipher {
  available(): boolean
  encrypt(text: string): Buffer
  decrypt(data: Buffer): string
}

export type SecretName = 'apiKey' | 'sessionToken'

type Secrets = Partial<Record<SecretName, string>>

export function isTornApiKey(value: string): boolean {
  return /^[A-Za-z0-9]{16}$/.test(value)
}

export class SecretStore {
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private readonly path: string,
    private readonly cipher: Cipher
  ) {}

  private async read(): Promise<Secrets> {
    if (!this.cipher.available()) return {}
    try {
      const parsed: unknown = JSON.parse(this.cipher.decrypt(await readFile(this.path)))
      return typeof parsed === 'object' && parsed !== null ? (parsed as Secrets) : {}
    } catch {
      return {}
    }
  }

  async get(name: SecretName): Promise<string | null> {
    const value = (await this.read())[name]
    return typeof value === 'string' && value.length > 0 ? value : null
  }

  set(name: SecretName, value: string | null): Promise<void> {
    const run = this.queue.catch(() => undefined).then(async () => {
      if (!this.cipher.available()) {
        throw new Error('This computer cannot encrypt saved keys, so nothing was stored')
      }
      const secrets = await this.read()
      if (value === null) delete secrets[name]
      else secrets[name] = value
      await writeAtomic(this.path, this.cipher.encrypt(JSON.stringify(secrets)))
    })
    this.queue = run
    return run
  }
}
