# Holmes cloud

Everything Holmes sends off the Mac goes to one Vercel project, `holmes-analytics`, at https://holmes-analytics.vercel.app. Its code is in `vercel/`, and its data is in a Neon Postgres database connected to the project.

| Route | What it does |
|---|---|
| `POST /api/auth/signup` | Creates an account from a name, email and password, and returns a session token. |
| `POST /api/auth/signin` | Checks an email and password and returns a session token. |
| `GET` or `DELETE /api/auth/session` | Returns the signed in account, or signs this Mac out. |
| `POST /api/track` | `install` events keep one row per Mac (Holmes version, macOS version, Mac model, Region setting, locale, country, first and last seen, launches). `signin` events also update one row per account, reading the email and name from the session, never from the request. |
| `GET /download` | Counts a click on a website Download button (country, referrer, browser), then redirects to the GitHub releases page. Crawlers are redirected but not counted. |
| `/` | Admin analytics in three sections: website downloads, accounts and installs. It asks for the admin password. |

## Data and access

* Passwords are stored as scrypt hashes and session tokens as SHA 256 hashes. Sessions last a year. Sign up, sign in and the admin password are limited per address.
* Email addresses are not verified, and there is no password reset yet. Both need an email sending service.
* Country comes from the header Vercel adds to each request.
* `lib/db.js` creates the tables the first time a route runs.
* `DATABASE_URL` comes from the Neon connection. `DASHBOARD_PASSWORD` is set by hand in the project's environment variables; changing it and deploying again signs every admin out.

## Deploying

From `holmes/cloud/vercel`, run `npx vercel@latest deploy --prod`. The project is not connected to GitHub, so a push does not deploy it.

## Data from before the move

Accounts and counts used to live in Appwrite. Passwords could not be moved, so people from that time create their account again. `npm run import-appwrite` copies the old counts if that Appwrite project is ever restored; see the script for the key it needs.
