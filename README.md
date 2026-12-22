# PSDS hardest demon list

A Geometry Dash demon list with Discord login, record submissions and mods. Runs on Cloudflare Workers with a D1 database.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/johnnymfrussell2011-rgb/psds-demon-list)

## Setup

1. Make an app on the [Discord developer site](https://discord.com/developers/applications). Copy its Client ID and Client Secret from the OAuth2 page.
2. Press the button above and paste both in when it asks.
3. Back on the Discord OAuth2 page, add this redirect: `https://YOUR-SITE/auth/callback`
4. **Log in before you share the link.** The first person to log in becomes the owner.

## Ranks

- **Owner:** makes people mods.
- **Mod:** changes everything on the list and checks records.
- **Helper:** adds victors and videos, and checks records.

## What it stores

Discord ID, display name and picture, the player name people pick, their rank, and the records they send in. No passwords or emails. Anyone but the owner can delete their account on the account page.
