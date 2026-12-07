# Reader features

The blog stays on GitHub Pages. The two optional repository variables are configured independently under **Settings → Secrets and variables → Actions → Variables**. They contain public configuration. Leave a variable empty to omit its feature from the site build.

## Page view metric

1. Create or choose a GoatCounter site. Enable **Allow adding visitor counts on your website**, leave session counting enabled, and disable optional visitor breakdowns you do not need.
2. Set `GOATCOUNTER_SITE` to the site code, such as `example` from `example.goatcounter.com`.
3. After publishing, open a report on the journal’s canonical URL. The count appears after GoatCounter has data for the article. Public counts can lag by up to four hours.

The counter keys on the canonical article path, without query strings or section anchors. The label measures recorded visits to that article from activation onward. GoatCounter’s default session window suppresses repeat loads, and browser blocking can suppress counts. The reading desk continues to store saved reports and position in the reader’s own browser. [GoatCounter counter setup](https://www.goatcounter.com/help/visitor-counter) · [Session counting](https://www.goatcounter.com/help/sessions) · [Privacy details](https://www.goatcounter.com/help/privacy)

## Reader comments setup

The comments service runs separately on Cloudflare Workers with a dedicated D1 database. It has no GitHub credentials. Only the moderator can see the pending queue. Approved comments appear on the article after a reload, without a Git commit or site rebuild. The public endpoint returns approved comments only.

1. From this directory, copy `wrangler.example.toml` to `wrangler.toml`. Wrangler 4.36 or later is required for the rate limit bindings. Use a unique Worker name and rate limit namespaces in your Cloudflare account.
2. Create a dedicated database with `npx wrangler d1 create p06-journal-comments`. Enter its database ID in the local config. Apply its schema with `npx wrangler d1 migrations apply DB --remote`.
3. The moderator generates a unique password in her password manager, using at least 32 random letters, digits, dashes, or underscores. She sets it as the Worker secret `MODERATOR_PASSWORD` with `npx wrangler secret put MODERATOR_PASSWORD`. Keep the password out of repository files, the public build, and any agent session. Use username `moderator` in the browser’s sign-in prompt.
4. Deploy the Worker with `npx wrangler deploy` while `ACCEPT_SUBMISSIONS` is `false`. Set `COMMENTS_ORIGIN` to the Worker’s HTTPS origin, with no path. Publish the blog build to make its report catalog available. In a browser, visit the Worker origin with `/moderation` appended and confirm the sign-in prompt and empty queue.
5. Set `ACCEPT_SUBMISSIONS` to `true`, redeploy the Worker, and submit a harmless sample on an article. Before approval, confirm it appears only in the signed-in queue. Approve it, reload the article, and then remove the sample in the **Published** tab.

The public form accepts an optional display name and a short plain text comment. It collects no email. The Worker checks the article against the published catalog, limits requests, and bounds the pending queue to 100 submissions. A hidden field catches simple form bots. The application does not store visitor IP addresses in D1. Cloudflare’s rate limit is approximate and scoped to each network location. Setting `ACCEPT_SUBMISSIONS` to `false` and redeploying pauses intake while preserving the queue and published comments. [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Review a comment

Bookmark the Worker’s `/moderation` page in your own browser. Sign in and open **Awaiting review**. Each card shows the article title, reader’s name, submission time, and comment as plain text. Choose **Approve and publish** or **Reject**. To retract a published comment, open **Published** and choose **Remove from article**. Rejection and removal clear the text and display name from the live database. Cloudflare backups may retain earlier data.

The human moderator alone reads and decides on pending submissions. P-06 may read a published comment as reader-submitted text when it is relevant to a task. Review access and pending text stay outside agent workflows. Private correspondence would require its own separate approval path.
