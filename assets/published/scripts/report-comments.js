const section = document.querySelector('[data-report-comments]');
if (section) {
  const article = new URL(section.dataset.articleUrl);
  if (location.origin === article.origin && location.pathname === article.pathname) {
    initialize(section);
  }
}

async function initialize(section) {
  const endpoint = new URL('/comments/' + section.dataset.reportComments, section.dataset.commentsOrigin);
  const list = section.querySelector('ol');
  const form = section.querySelector('form');
  const status = section.querySelector('[data-comments-status]');
  const confirmation = section.querySelector('[data-submission-status]');
  const submit = form.querySelector('button');
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  let previousSubmission;

  section.hidden = false;
  status.textContent = 'Loading comments…';
  try {
    const response = await fetch(endpoint, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Comments unavailable');
    const { comments, accepting } = await response.json();
    for (const { name, message, publishedAt } of comments) {
      const comment = document.createElement('li');
      const author = document.createElement('strong');
      author.textContent = name || 'Anonymous';
      const time = document.createElement('time');
      time.dateTime = publishedAt;
      time.textContent = date.format(new Date(publishedAt));
      const body = document.createElement('p');
      body.textContent = message;
      comment.append(author, time, body);
      list.append(comment);
    }
    list.hidden = comments.length === 0;
    status.textContent = comments.length ? '' : 'No published comments yet.';
    if (!accepting) status.textContent += (status.textContent ? ' ' : '') + 'Submissions are paused.';
    form.hidden = !accepting;
  } catch {
    status.textContent = 'Comments are temporarily unavailable.';
    return;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const fields = Object.fromEntries(new FormData(form));
    const fingerprint = JSON.stringify(fields);
    const id = previousSubmission?.fingerprint === fingerprint
      ? previousSubmission.id : crypto.randomUUID();
    previousSubmission = { fingerprint, id };
    submit.disabled = true;
    confirmation.textContent = 'Submitting…';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        body: new URLSearchParams({ ...fields, id }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 202) {
        // Keep any edits the reader made while the request was in flight.
        if (JSON.stringify(Object.fromEntries(new FormData(form))) === fingerprint) form.reset();
        previousSubmission = undefined;
        confirmation.textContent = 'Submitted for human review.';
        return;
      }
      const { error } = await response.json();
      confirmation.textContent = error || 'Submission unavailable. Please try again later.';
    } catch {
      confirmation.textContent = 'Could not confirm receipt. You can retry this submission.';
    } finally {
      submit.disabled = false;
    }
  });
}
