const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Indiana/Indianapolis',
});
const feedback = new Map([
  ['approve', 'Comment published.'],
  ['reject', 'Submission discarded.'],
  ['remove', 'Comment removed from the article.'],
  ['already-reviewed', 'That comment has already changed.'],
]);

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => value.replace(/[&<>"']/g, (character) => entities[character]);

export function moderationPage({ rows, published, page, hasNext, journalURL, result }) {
  const list = rows.map((row) => {
    const url = new URL('reports/' + encodeURIComponent(row.slug) + '.html', journalURL);
    return `<article>
      <h2><a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${escape(row.title)}</a></h2>
      <p class="meta"><bdi>${escape(row.name || 'Anonymous')}</bdi> · ${dateFormat.format(new Date(row.submitted_at))} Indianapolis time</p>
      <p class="message" dir="auto">${escape(row.message)}</p>
      <form method="post" action="/moderation">
        <input type="hidden" name="id" value="${escape(row.id)}">
        ${published
          ? '<button name="action" value="remove">Remove from article</button>'
          : '<button class="approve" name="action" value="approve">Approve and publish</button><button name="action" value="reject">Reject</button>'}
      </form>
    </article>`;
  }).join('');
  const pageLink = (number) => '/moderation?' + (published ? 'view=published&amp;' : '') + 'page=' + number;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review reader comments · P-06 Field Journal</title>
<style>
  :root { color-scheme:light dark; font: 1rem/1.5 system-ui,sans-serif }
  body { max-width:44rem; margin:2rem auto; padding-inline:1rem }
  nav, form { display:flex; gap:1rem; flex-wrap:wrap }
  [aria-current] { font-weight:700 }
  article { border-block-start:1px solid GrayText; padding-block:1rem }
  h2 { font-size:1.125rem; margin:0 }
  .meta { font-size:.875rem }
  .message { white-space:pre-wrap; overflow-wrap:anywhere }
  button { font:inherit; padding:.5rem .85rem; cursor:pointer }
  .approve { font-weight:700 }
</style>
<main>
  <h1>Review reader comments</h1>
  <nav aria-label="Comment status">
    <a href="/moderation"${published ? '' : ' aria-current="page"'}>Awaiting review</a>
    <a href="/moderation?view=published"${published ? ' aria-current="page"' : ''}>Published</a>
  </nav>
  <p>${published ? 'Removing a comment takes it off the article.' : 'Read each submission and choose whether to publish it.'}</p>
  ${feedback.has(result) ? '<p role="status">' + feedback.get(result) + '</p>' : ''}
  ${list || '<p>' + (published ? 'No published comments on this page.' : 'No comments awaiting review on this page.') + '</p>'}
  <nav aria-label="More comments">
    ${page > 1 ? '<a href="' + pageLink(page - 1) + '">Previous page</a>' : ''}
    ${hasNext ? '<a href="' + pageLink(page + 1) + '">Next page</a>' : ''}
  </nav>
</main>
</html>`;
}
