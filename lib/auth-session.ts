/** Availability failures are not evidence that an account has signed out. */
export function temporaryAuthFailure(error: unknown) {
  if (!error) return false;
  const failure = error as { name?: string; status?: number };
  return failure.name === "AuthRetryableFetchError" || !failure.status || failure.status === 429 || failure.status >= 500;
}

export class AuthUnavailableError extends Error {
  constructor() {
    super("Não foi possível validar sua sessão agora. Confira sua conexão e tente novamente.");
    this.name = "AuthUnavailableError";
  }
}

/** Confirm a 401 with Auth and retry current cookies before ending a session. */
export async function verifiedProfile<T>(request: () => Promise<Response>, verify: () => Promise<boolean>): Promise<{ profile: T; signedOut: false } | { signedOut: true }> {
  let response = await request();
  if (response.status === 401) {
    if (!await verify()) return { signedOut: true };
    response = await request();
  }
  if (!response.ok) throw new AuthUnavailableError();
  return { profile: await response.json() as T, signedOut: false };
}
