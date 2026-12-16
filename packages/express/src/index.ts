import type { Auth, AnyAuthPlugin, PublicSession, PublicUser } from "@yourscope/auth-core";
import { AuthError } from "@yourscope/auth-core";
import type {
  Request as ExpressRequest,
  RequestHandler,
  Response as ExpressResponse,
} from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth` and `optionalAuth`. */
      user?: PublicUser;
      /** Set by `requireAuth` and `optionalAuth`. */
      session?: PublicSession;
    }
  }
}

type AnyAuth = Auth<readonly AnyAuthPlugin[]>;

/** Just above the core's own limit, so the core is the one to reject larger bodies. */
const MAX_BODY_BYTES = 101 * 1024;

function toHeaders(req: ExpressRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    // Recomputed from the body, which may have been parsed and serialized again.
    if (name === "content-length" || name === "transfer-encoding") continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) headers.append(name, item);
    }
  }
  return headers;
}

/** Reads the raw body, stopping once it is certain to be too large. */
function readStream(req: ExpressRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = () => resolve(Buffer.concat(chunks).toString("utf8"));
    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.off("data", onData);
        req.resume();
        finish();
      }
    };
    req.on("data", onData);
    req.once("end", finish);
    req.once("error", reject);
    req.once("aborted", () => reject(new Error("The client closed the connection.")));
  });
}

async function readBody(req: ExpressRequest): Promise<string | undefined> {
  const hasBody =
    req.headers["transfer-encoding"] !== undefined || Number(req.headers["content-length"]) > 0;
  if (req.method === "GET" || req.method === "HEAD" || !hasBody) return undefined;
  // `express.json()` may have consumed the stream already.
  if (req.readableEnded) return JSON.stringify(req.body ?? {});
  return readStream(req);
}

async function sendResponse(res: ExpressResponse, response: Response): Promise<void> {
  res.status(response.status);
  response.headers.forEach((value, name) => {
    if (name !== "set-cookie") res.setHeader(name, value);
  });
  for (const cookie of response.headers.getSetCookie()) res.append("Set-Cookie", cookie);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/**
 * Serves the auth routes from Express 4 or 5. Mount it at the same path as `basePath`.
 *
 * The client IP comes from `req.ip`, so set Express's `trust proxy` when behind a proxy.
 *
 * @example
 * ```ts
 * app.use("/api/auth", toExpressHandler(auth));
 * ```
 */
export function toExpressHandler(auth: Pick<AnyAuth, "handler">): RequestHandler {
  return async (req, res, next) => {
    try {
      // The host is a placeholder: the Host header is not trustworthy and the core ignores it.
      const request = new Request(`http://localhost${req.originalUrl}`, {
        method: req.method,
        headers: toHeaders(req),
        body: await readBody(req),
      });
      await sendResponse(res, await auth.handler(request, { clientIp: req.ip ?? null }));
    } catch (error) {
      next(error);
    }
  };
}

type SessionReader = { api: Pick<AnyAuth["api"], "getSession"> };

/** Sets `req.user` and `req.session` when somebody is signed in, and continues either way. */
export function optionalAuth(auth: SessionReader): RequestHandler {
  return async (req, _res, next) => {
    try {
      const current = await auth.api.getSession(toHeaders(req));
      if (current) Object.assign(req, current);
    } catch (error) {
      next(error);
      return;
    }
    next();
  };
}

/**
 * Sets `req.user` and `req.session`, or answers 401 when nobody is signed in.
 *
 * It does not check the request's origin. The default `SameSite=Lax` cookie stops cross-site
 * POSTs, but add your own CSRF protection if you use `sameSite: "none"`.
 *
 * @example
 * ```ts
 * app.get("/me", requireAuth(auth), (req, res) => res.json(req.user));
 * ```
 */
export function requireAuth(auth: SessionReader): RequestHandler {
  const load = optionalAuth(auth);
  return (req, res, next) =>
    load(req, res, (error?: unknown) => {
      if (error) next(error);
      else if (req.user) next();
      else res.status(401).json(new AuthError("UNAUTHORIZED").toJSON());
    });
}
