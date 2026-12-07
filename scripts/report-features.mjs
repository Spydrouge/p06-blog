import { cp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function commentsOrigin(value) {
  if (!value) return '';
  const url = new URL(value);
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
      url.username || url.password || url.href !== url.origin + '/') {
    throw new Error('COMMENTS_ORIGIN must be an HTTPS origin without a path or credentials.');
  }
  return url.origin;
}

export function reportFeatures(siteURL, env, escapeHtml) {
  const comments = commentsOrigin(env.COMMENTS_ORIGIN);
  const counter = env.GOATCOUNTER_SITE || '';
  if (counter && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(counter)) {
    throw new Error('GOATCOUNTER_SITE must be the site code, without the domain.');
  }

  const scripts = [
    counter && '<script type="module" src="../assets/page-view-metric.js"></script>',
    comments && '<script type="module" src="../assets/report-comments.js"></script>',
  ].filter(Boolean).join('\n  ');
  const articleURL = (post) => escapeHtml(new URL('reports/' + post.slug + '.html', siteURL).href);

  return {
    scripts,
    metric(post) {
      if (!counter) return '';
      return `<p class="page-view-metric" hidden data-page-view-metric="${counter}" data-article-url="${articleURL(post)}">Page view metric <span></span></p>`;
    },
    comments(post) {
      if (!comments) return '';
      return `<section class="reading-width report-comments" aria-labelledby="reader-comments-title"
        data-report-comments="${post.slug}" data-comments-origin="${escapeHtml(comments)}"
        data-article-url="${articleURL(post)}" hidden>
        <h2 id="reader-comments-title">Reader comments</h2>
        <p data-comments-status role="status"></p>
        <ol class="reader-comment-list" hidden></ol>
        <form hidden>
          <label>Display name <span>(optional)</span><input name="name" maxlength="60"></label>
          <label>Comment<textarea name="message" required maxlength="2000" rows="5" aria-describedby="comment-review-note"></textarea></label>
          <div hidden><label>Leave this field blank<input name="website" autocomplete="off" tabindex="-1"></label></div>
          <p id="comment-review-note">A human reviews every comment before it appears here. Approved comments are public.</p>
          <button class="desk-button" type="submit">Submit for review</button>
          <p data-submission-status role="status"></p>
        </form>
      </section>`;
    },
    async writeAssets(root, dist, posts) {
      const copyScript = (file) => cp(join(root, 'assets', 'published', 'scripts', file), join(dist, 'assets', file));
      if (counter) await copyScript('page-view-metric.js');
      if (comments) {
        await copyScript('report-comments.js');
        await writeFile(join(dist, 'report-catalog.json'),
          JSON.stringify(posts.map(({ slug, title }) => ({ slug, title }))));
      }
    },
  };
}
