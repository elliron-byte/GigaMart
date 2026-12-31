interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const sendJson = (statusCode: number, body: Record<string, unknown>) => {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };

  if (req.method && req.method !== 'GET') {
    sendJson(405, { status: 'error', message: 'Method not allowed.' });
    return;
  }

  const apiKey = process.env.DATAMART_API_KEY?.trim();
  const apiSecret = process.env.DATAMART_API_SECRET?.trim();
  if (!apiKey || apiKey === 'MY_DATAMART_API_KEY') {
    sendJson(503, {
      status: 'error',
      code: 'MISSING_API_KEY',
      message:
        'Add DATAMART_API_KEY in Vercel Environment Variables (or set VITE_STOREFRONT_API_URL) to enable the live Delivery Tracker.',
    });
    return;
  }

  const headers: Record<string, string> = {
    'X-API-Key': apiKey,
    ...(apiSecret ? { 'X-API-Secret': apiSecret } : {}),
    Accept: 'application/json',
  };

  const tryFetch = async (url: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      const text = await response.text();
      let parsed: Record<string, unknown>;
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = { status: 'error', message: 'Unexpected response from DataMart tracker.' };
      }
      return { status: response.status, data: parsed };
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    let result = await tryFetch('https://api.datamartgh.shop/api/developer/delivery-tracker');
    if (result.status === 404) {
      result = await tryFetch('https://api.datamartgh.shop/api/delivery-tracker');
    }
    sendJson(result.status, result.data);
  } catch {
    sendJson(503, {
      status: 'error',
      message: 'Unable to reach DataMart Delivery Tracker right now. Please retry.',
    });
  }
}
