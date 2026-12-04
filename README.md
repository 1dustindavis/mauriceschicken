# mauriceschicken

https://mauriceschicken.fun/

## Development

Open `index.html` in a browser or serve the directory with a static HTTP server. No build step or runtime dependencies are required.

Run `npm test` with Node.js 24. GitHub Actions runs the tests and checks browser JavaScript syntax on pushes and pull requests.

The game stores progress locally in the browser. Background-tab accrual and the eight-hour offline load cap are intentionally unchanged.

## Deployment

In Settings → Pages → Build and deployment, select **GitHub Actions** as the source before using the custom deployment workflow. The workflow runs on main, tests the source, builds a static `dist/` directory, and publishes it with the existing CNAME. The build stamps a commit identifier in the footer and puts JS/CSS under a revision-specific directory. Local development can still serve the source directly. To preview a deployment locally, run `node scripts/build-pages.cjs` and serve `dist/`. No runtime dependencies are needed. Refreshing the page fetches the new asset URLs once the updated HTML is served; a cached HTML document may still require a refresh. Saves remain in the same browser origin and use the same storage key.
