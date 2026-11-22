# PrintHub

Run `npm start` with Node.js 24 or newer. The default port is 3000. The local server stores records in `.data/printhub.sqlite`. Set `PRINTHUB_ADMIN_EMAIL` and `PRINTHUB_ADMIN_PASSWORD` to enable owner sign-in at `/admin`. Configure the storefront name, theme, carousel and WhatsApp number in Settings.

`node build.mjs` creates the Sites deployment output. The deployed Worker uses the DB binding and the same application API as the local server. Build output and local records are excluded from source.
