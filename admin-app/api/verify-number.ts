interface ApiRequest {
  method?: string;
  body?: unknown;
  on?: (event: string, cb: (chunk: Buffer | string) => void) => void;
}

interface ApiResponse {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

function normalizeGhPhone(raw: unknown): string {
  const cleaned = String(raw ?? '').replace(/\D/g, '');
  if (cleaned.startsWith('233') && cleaned.length === 12) return `0${cleaned.slice(3)}`;
  if (cleaned.length === 9) return `0${cleaned}`;
  return cleaned;
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof req.on !== 'function') return {};
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on?.('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    req.on?.('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on?.('error', () => resolve({}));
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const sendJson = (statusCode: number, body: Record<string, unknown>) => {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method && req.method !== 'POST') {
    sendJson(405, { status: 'error', message: 'Method not allowed.' });
    return;
  }

  const body = await readJsonBody(req);
  const normalized = normalizeGhPhone(body.phoneNumber ?? body.phone);
  if (!/^0\d{9}$/.test(normalized)) {
    sendJson(400, {
      status: 'error',
      code: 'INVALID_PHONE',
      message: 'Enter a valid 10-digit Ghanaian phone number (e.g. 0551234567).',
    });
    return;
  }

  const apiKey = process.env.DATAMART_API_KEY?.trim();
  const apiSecret = process.env.DATAMART_API_SECRET?.trim();
  if (!apiKey || apiKey === 'MY_DATAMART_API_KEY') {
    sendJson(503, {
      status: 'error',
      code: 'MISSING_API_KEY',
      message:
        'DATAMART_API_KEY is not configured in Vercel Environment Variables for the Admin Portal.',
    });
    return;
  }

  const headers: Record<string, string> = {
    'X-API-Key': apiKey,
    ...(apiSecret ? { 'X-API-Secret': apiSecret } : {}),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const tryVerify = async (url: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ phoneNumber: normalized }),
        signal: controller.signal,
      });
      const text = await response.text();
      let parsed: Record<string, unknown>;
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = { status: 'error', message: 'Unexpected response from DataMart verification.' };
      }
      return { status: response.status, data: parsed };
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    let result = await tryVerify('https://api.datamartgh.shop/api/developer/verify-number');
    if (result.status === 404) {
      result = await tryVerify('https://api.datamartgh.shop/api/verify-number');
    }

    const rawMsg = typeof result.data.message === 'string' ? result.data.message : '';
    const isInternalNetError =
      /EHOSTUNREACH|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|10\.\d+\.\d+\.\d+|192\.168\./i.test(
        rawMsg
      );

    if (isInternalNetError || result.status >= 500) {
      sendJson(503, {
        status: 'error',
        code: 'VERIFY_UPSTREAM_DOWN',
        message:
          "DataMart's live MTN SIM-status checker is temporarily offline on their network.",
      });
      return;
    }

    sendJson(result.status, result.data);
  } catch {
    sendJson(503, {
      status: 'error',
      code: 'VERIFY_UPSTREAM_DOWN',
      message: 'Unable to reach DataMart number verification right now. Please retry.',
    });
  }
}
