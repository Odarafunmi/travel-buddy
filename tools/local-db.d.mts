import type { PGlite } from '@electric-sql/pglite'

export function createDatabase(options?: { seed?: boolean; setupCode?: string }): Promise<PGlite>
export function hashCode(code: string): string
export function addSetupCode(db: PGlite, code: string): Promise<unknown>
export function signUp(db: PGlite, input: { email: string; password: string; data?: Record<string, unknown> }): Promise<string>
export function rpc<T = unknown>(db: PGlite, name: string, args?: Record<string, unknown>, uid?: string | null): Promise<T>
