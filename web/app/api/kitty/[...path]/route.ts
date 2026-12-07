// Server-side proxy for /kitty-chat. The browser only ever talks to this site; the chat API's address and the
// proxy key live in server env vars (KITTY_API_URL, KITTY_PROXY_KEY) and never reach the browser.
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // the live stream stays open this long; the page reconnects and catches up when it ends

const ALLOWED = new Set(['login', 'messages', 'typing', 'stream']);
const error = (message: string, status: number) => Response.json({ error: { message } }, { status });

async function forward(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { KITTY_API_URL: base, KITTY_PROXY_KEY: key } = process.env;
  if (!base || !key) return error('Chat is not configured.', 503);

  const { path } = await ctx.params;
  if (path.length !== 1 || !ALLOWED.has(path[0])) return error('Not found.', 404);

  const headers = new Headers({ 'x-proxy-key': key });
  for (const name of ['authorization', 'content-type']) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base.replace(/\/$/, '')}/chat/${path[0]}${new URL(request.url).search}`, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'DELETE' ? undefined : await request.text(),
      cache: 'no-store',
      signal: request.signal, // the browser leaving closes the upstream stream too
    });
  } catch {
    return error('Could not reach the chat server.', 502);
  }

  // stream the body straight through (this is what keeps the live connection open)
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}

export const GET = forward;
export const POST = forward;
export const DELETE = forward;
