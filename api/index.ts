import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server.js';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    const pathSegments = parsed.searchParams.getAll('__path');
    if (pathSegments.length > 0) {
      parsed.searchParams.delete('__path');
      const joined = pathSegments
        .map((segment) => segment.replace(/^\/+|\/+$/g, ''))
        .filter(Boolean)
        .join('/');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${joined}${qs ? `?${qs}` : ''}`;
    }
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          status: 'error',
          code: 'SERVERLESS_HANDLER_ERROR',
          message: err instanceof Error ? err.message : 'Serverless function failed.',
        })
      );
    }
  }
}
