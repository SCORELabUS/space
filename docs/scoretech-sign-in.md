# Sign in to SPACE with SCORETech Identity

SPACE reads `AUTH_PROVIDER=local|scoretech` at API startup. The default
`local` keeps password sign-in and the optional SPHERE sign-in configured in
[SPHERE sign-in](sphere-sign-in.md). The SPA reads `GET /api/v1/auth/config`,
so the same frontend build works with either mode.

In SCORETech Identity, register a confidential backend application for SPACE
with the authorization code flow and S256 PKCE. Set its exact callback to
`https://space.example.com/api/v1/auth/identity/callback` and configure any
application access requirements there. Include the OIDC `email` client scope
with `email` and `email_verified` in the ID token, plus the OIDC `profile` scope.
Deploy the SCORETech provider with its updated authentication-policy mapper.
On the SPACE OIDC client set the Keycloak client attribute
`scoretech.shared-display-name` to the string `true` to receive
`scoretech_display_name` on issuance and renewal. SPACE shows it in
the sidebar and picks up edits during session renewal. SPACE assigns its own
roles and organization permissions.

## Account avatar

With `AUTH_PROVIDER=scoretech`, edit SPACE in Identity Admin → Applications.
Under **User data shared with this application**, preserve the fields already in use
(in particular Email and Display name) and enable **Avatar design** and **Uploaded
avatar photo**. Sign out and back in. The sidebar and Settings read the current
account through `GET /api/v1/auth/identity/avatar` on focus and every minute while
visible. The backend uses the issuer's gateway and the existing proxy settings.
Design and permission changes apply on session renewal. No storage URLs or
Identity credentials reach the browser. Local and legacy accounts retain their
initials. No additional environment variable or database migration is required.

## Production Compose

Deploy the API and frontend from the same revision. On the managed machine,
merge these values into the existing `docker/production/.env`. Keep this file
private. The Compose server reads it at runtime.

```dotenv
AUTH_PROVIDER=scoretech
SPACE_HOST=https://space.score.us.es
SPACE_FRONTEND_URL=https://space.score.us.es/
SCORETECH_IDENTITY_ISSUER=https://sphere.score.us.es/identity/auth/realms/score
SCORETECH_IDENTITY_CLIENT_ID=<SPACE application client ID>
SCORETECH_IDENTITY_CLIENT_SECRET=<SPACE application client secret>
SCORETECH_LEGACY_PASSWORD_LOGIN=true
```

Use the actual public URLs of the deployment. Register the exact callback
`https://space.score.us.es/api/v1/auth/identity/callback` for this example.
The API must be served under the frontend's public origin. For a deployment at
`/space/`, keep `SPACE_HOST=https://space.score.us.es`, use `BASE_PATH=/space`
and `SPACE_FRONTEND_URL=https://space.score.us.es/space/`, and register
`https://space.score.us.es/space/api/v1/auth/identity/callback`. If
`ALLOWED_ORIGINS` is set, include the public origin without a path. The
optional `SCORETECH_IDENTITY_CALLBACK_URL` must match the derived public
callback. Set `SCORETECH_IDENTITY_ACCOUNT_URL` only if the account portal is
at a different URL from the one derived from the issuer. The server must be
able to reach the public issuer for discovery, JWKS, token exchange and
renewal. Existing outbound proxy settings apply. Loopback HTTP is supported
for development.

Before switching, verify that a SPACE administrator can use their existing
local password and that the deployment no longer uses a default admin
password. Changing `ADMIN_PASSWORD` in Compose only affects the first seed.
It does not reset an existing account's password.

From the deployed checkout:

```sh
cd docker/production
docker compose config --quiet
docker compose up -d --build space-server space-client nginx
docker compose ps
```

Open SPACE in a private browser window. Sign in to an existing account using
its SPACE password, connect its SCORETech Identity in Settings, sign out,
then sign in through SCORETech and confirm the account and organizations
are the same. Confirm that the public `/api/v1/auth/config` (with any path
prefix) reports `provider: scoretech`.

## First sign-in and existing accounts

In SCORETech mode, users sign in and register through SCORETech Identity.
After a successful first sign-in with a verified email, SPACE creates its
internal profile and default organization. The profile has a generated
username based on the part of the email before `@`, with a suffix when
necessary to keep usernames unique, and no SPACE password. Existing
usernames remain the keys for organizations and contracts. The sidebar and member directory show the current SCORETech username for
every linked account. Change the sign-in address in SCORETech and verify it
there; SPACE updates the username on the next successful session renewal. The
part before `@` is the visible username and may be shared by accounts from
different domains. Directory searches also accept the stable SPACE reference.

SPACE checks for existing profiles by their stored SCORETech email or by a
legacy username that matches the email, ignoring case. For legacy accounts
with a non-email username, connect SCORETech Identity before using the main
sign-in button. If someone already signed in with SCORETech and got a second
profile, contact a SPACE administrator before proceeding.

The SPACE user directory, roles and organization permissions are still
managed in SPACE. Creating and deleting local accounts and changing local
credentials are available only in local mode.

The main button signs in directly with SCORETech Identity. An existing
account with a local password can choose **Use an existing SPACE password**.
Under **Settings → Connect SCORETech Identity**, confirm the SPACE password
and authenticate with the desired SCORETech identity. The link is stored as
the verified issuer and subject on the existing account. A SCORETech
identity already linked elsewhere cannot be used. In managed mode, once an
account is linked its password stops working for browser sign-in. Set
`SCORETECH_LEGACY_PASSWORD_LOGIN=false` to retire the fallback for the
deployment after users have linked their accounts.

### Recover accounts that signed in through SPHERE

The recovery reads the SPHERE user ID stored in SPACE, the verified SCORETech
binding on that SPHERE user, and the matching account ID in SCORETech's
`score` realm. The running SPACE API must already support SCORETech and
have created its unique identity index.

If SPACE runs on a separate machine, use a SPACE checkout with this script on
the SPHERE and Identity host to export the source bindings. Use your actual
checkout paths.

```sh
umask 077
bash docker/link-sphere-scoretech export ../SPHERE ../SCORETech-identity > space-links.jsonl
```

Transfer `space-links.jsonl` to the SPACE host over SSH or SCP. The file
contains identity IDs and binding hashes. Keep it private and transfer it
only between the servers you administer. If SPHERE and Identity also run on
separate hosts, run `export-sphere <SPHERE checkout>` and
`export-identity <Identity checkout>` separately from a checkout containing
the script on each source host. Combine the two output files on the SPACE
host with the SPHERE line first and the Identity line second.

On the SPACE host, from the updated SPACE checkout, run the dry run and
review the report. Apply after checking the proposed count.

```sh
bash docker/link-sphere-scoretech import ./space-links.jsonl
bash docker/link-sphere-scoretech import ./space-links.jsonl --apply
```

The dry run writes nothing. Apply writes the verified identity link on the
original SPACE account, preserving its ID, roles, organizations, password
and API keys. Run the dry run again to confirm that recovered accounts are
counted as `alreadyLinked`. Users can then sign in with SCORETech immediately.
Remove the transferred export when you finish.

If all three stacks run on one host, you can still stream the exports
directly into SPACE from its checkout:

```sh
bash docker/link-sphere-scoretech ../SPHERE ../SCORETech-identity
bash docker/link-sphere-scoretech ../SPHERE ../SCORETech-identity --apply
```

`noSphereLink` means the original SPHERE user is absent or lacks a verified
SCORETech link. `missingInIdentity` means the binding has no corresponding
account ID in the current SCORETech realm. A copy of the user record or a
matching email is insufficient. Resolve those cases and any reported conflicts
individually. A SPACE administrator can verify the owner and set a unique
temporary password on the existing SPACE account if manual linking is needed.

The browser receives an opaque HttpOnly SPACE session cookie. Redis stores
the refresh token. Once a verification is a minute old, the next authenticated request
renews it with SCORETech Identity. SPACE logout ends the local session and
requests revocation for its refresh token. It leaves the user's central
sign-in available to other applications. The existing API keys still
authenticate programmatic requests and event subscriptions.

To revert, set `AUTH_PROVIDER=local` in `docker/production/.env` and run
`docker compose up -d --no-deps --force-recreate space-server` from that
directory. Reload the browser. Existing local passwords and any configured
SPHERE login work again. Account links and persistent volumes remain in place.
