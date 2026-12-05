export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function errorResponse(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  if (status === 500) console.error(e);
  return Response.json({ error: (e as Error).message }, { status });
}
