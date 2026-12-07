import { createHash, timingSafeEqual } from 'node:crypto';
import { moderationPage } from './moderation-page.mjs';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const reviewPath = '/moderation';
const responseHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const reviewHeaders = {
  ...responseHeaders,
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Robots-Tag': 'noindex, nofollow',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === reviewPath) return await moderate(request, url, env);
      const match = /^\/comments\/([^/]+)$/.exec(url.pathname);
      if (match && match[1].length <= 120 && slugPattern.test(match[1])) {
        return await publicComments(request, match[1], env);
      }
      return new Response('Page not found.', { status: 404, headers: responseHeaders });
    } catch {
      // Never log request bodies or pending comments.
      if (url.pathname === reviewPath) {
        return new Response('Moderation is temporarily unavailable.', { status: 503, headers: responseHeaders });
      }
      return json({ error: 'Comments are temporarily unavailable.' }, 503, publicHeaders(env));
    }
  },
};

function publicHeaders(env) {
  return { ...responseHeaders, 'Access-Control-Allow-Origin': new URL(env.JOURNAL_URL).origin };
}

function json(body, status, headers) {
  return Response.json(body, { status, headers });
}

async function publicComments(request, slug, env) {
  const headers = publicHeaders(env);
  const accepting = env.ACCEPT_SUBMISSIONS === 'true';
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(
      "SELECT name, message, published_at AS publishedAt FROM comments WHERE slug = ? AND status = 'approved' ORDER BY published_at, id",
    ).bind(slug).all();
    return json({ comments: results, accepting }, 200, headers);
  }
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405, { ...headers, Allow: 'GET, POST' });
  }
  if (request.headers.get('Origin') !== headers['Access-Control-Allow-Origin']) {
    return json({ error: 'Submit from the journal’s article page.' }, 403, headers);
  }
  if (!accepting) return json({ error: 'Submissions are paused.' }, 503, headers);
  if (await rateLimited(request, env, 'submit')) {
    return json({ error: 'Too many attempts. Please wait a minute and try again.' }, 429, headers);
  }

  const fields = await readForm(request, 24 * 1024);
  if (!fields) return json({ error: 'The submission is missing or too large.' }, 400, headers);
  if (fields.get('website')) return json({ error: 'Leave the website field blank.' }, 400, headers);
  const id = fields.get('id') || '';
  const name = (fields.get('name') || '').trim();
  const message = (fields.get('message') || '').trim();
  if (!idPattern.test(id) || name.length > 60 || !message || message.length > 2000 ||
      /[\u0000-\u001f\u007f]/u.test(name) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(message)) {
    return json({ error: 'Enter a comment of 1–2,000 characters and a name of up to 60 characters.' }, 400, headers);
  }

  const title = await publishedReportTitle(slug, env);
  if (!title) return json({ error: 'This report is unavailable.' }, 404, headers);
  const result = await env.DB.prepare(
    `INSERT INTO comments (id, slug, title, name, message, submitted_at)
      SELECT ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM comments WHERE status = 'pending') < 100
      ON CONFLICT(id) DO NOTHING`,
  ).bind(id, slug, title, name, message, new Date().toISOString()).run();
  if (!result.meta.changes) {
    // Confirm retries without exposing other submissions or their status.
    const receipt = await env.DB.prepare('SELECT 1 FROM comments WHERE id = ? AND slug = ?').bind(id, slug).first();
    if (!receipt) return json({ error: 'The review queue is full. Please try again later.' }, 503, headers);
  }
  return json({ received: true }, 202, headers);
}

async function publishedReportTitle(slug, env) {
  const url = new URL('report-catalog.json', env.JOURNAL_URL);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Report catalog unavailable');
  const reports = await response.json();
  return reports.find((report) => report.slug === slug)?.title;
}

async function rateLimited(request, env, action) {
  const address = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limiter = action === 'submit' ? env.SUBMISSION_LIMIT : env.LOGIN_LIMIT;
  const { success } = await limiter.limit({ key: address });
  return !success;
}

function validLogin(request, password) {
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Basic ') || authorization.length > 512) return false;
  try {
    const digest = (value) => createHash('sha256').update(value).digest();
    return timingSafeEqual(digest(atob(authorization.slice(6))), digest('moderator:' + password));
  } catch {
    return false;
  }
}

async function moderate(request, url, env) {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(env.MODERATOR_PASSWORD || '')) {
    return new Response('Moderation is unavailable.', { status: 503, headers: responseHeaders });
  }
  if (!validLogin(request, env.MODERATOR_PASSWORD)) {
    if (await rateLimited(request, env, 'login')) {
      return new Response('Too many sign-in attempts. Please wait a minute.', { status: 429, headers: responseHeaders });
    }
    return new Response('Sign in to review comments.', {
      status: 401,
      headers: { ...responseHeaders, 'WWW-Authenticate': 'Basic realm="Journal moderation"' },
    });
  }

  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) {
      return new Response('Open the moderation page to review comments.', { status: 403, headers: responseHeaders });
    }
    const fields = await readForm(request, 512);
    const id = fields?.get('id') || '';
    const action = fields?.get('action');
    if (!idPattern.test(id) || !['approve', 'reject', 'remove'].includes(action)) {
      return new Response('Invalid review action.', { status: 400, headers: responseHeaders });
    }

    const result = action === 'approve'
      ? await env.DB.prepare(
        "UPDATE comments SET status = 'approved', published_at = ? WHERE id = ? AND status = 'pending'",
      ).bind(new Date().toISOString(), id).run()
      : await env.DB.prepare(
        "UPDATE comments SET status = 'discarded', name = '', message = '', published_at = NULL WHERE id = ? AND status = ?",
      ).bind(id, action === 'reject' ? 'pending' : 'approved').run();
    const next = new URL(reviewPath, url);
    if (action === 'remove') next.searchParams.set('view', 'published');
    next.searchParams.set('result', result.meta.changes ? action : 'already-reviewed');
    return new Response(null, { status: 303, headers: { ...responseHeaders, Location: next.pathname + next.search } });
  }

  if (request.method !== 'GET') {
    return new Response('Method not allowed.', { status: 405, headers: { ...responseHeaders, Allow: 'GET, POST' } });
  }
  const published = url.searchParams.get('view') === 'published';
  const rawPage = url.searchParams.get('page') || '';
  const page = /^\d{1,5}$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;
  const pageSize = 25;
  const { results } = await env.DB.prepare(
    `SELECT id, slug, title, name, message, submitted_at FROM comments
      WHERE status = ?
      ORDER BY CASE WHEN status = 'pending' THEN submitted_at END ASC, published_at DESC, id
      LIMIT ? OFFSET ?`,
  ).bind(published ? 'approved' : 'pending', pageSize + 1, (page - 1) * pageSize).all();
  return new Response(moderationPage({
    rows: results.slice(0, pageSize), published, page, hasNext: results.length > pageSize,
    journalURL: env.JOURNAL_URL, result: url.searchParams.get('result'),
  }), { headers: reviewHeaders });
}

async function readForm(request, limit) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded' ||
      !request.body || Number(request.headers.get('Content-Length')) > limit) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new URLSearchParams(body + decoder.decode());
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}
