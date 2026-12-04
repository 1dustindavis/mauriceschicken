# mauriceschicken

https://mauriceschicken.fun/

## Development

Open `index.html` in a browser or serve the directory with a static HTTP server. No build step or runtime dependencies are required.

Run `npm test` with Node.js 24. GitHub Actions runs the tests and checks browser JavaScript syntax on pushes and pull requests.

The game stores progress locally in the browser. Background-tab accrual and the eight-hour offline load cap are intentionally unchanged.

Lifetime statistics show cumulative eggs, clicks and purchases since the current save began. Nugget statistics appear after unlocking Maurice. Pause factory suspends all automatic nugget production, including offline production, without changing individual machine pause preferences, egg production or manual cooking.
