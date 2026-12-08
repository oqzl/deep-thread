# Deep Thread — Privacy Policy

Last updated: December 9, 2026

This policy describes what data the Deep Thread game ("the game") handles and why.

## Data the game receives from Reddit
When you open or play the game, Reddit's Devvit platform provides the game with
your Reddit user ID and username. The game does not receive your email address,
password, or any payment information, and it has no access to your private
messages or non-public account data.

## Data the game stores
The game stores, in its own app storage (Redis provided by the Devvit platform):
- your play record for each day you play: the spots you dug, your total score,
  and your finish time. This is used to enforce the one-dig-per-day rule and to
  show your result;
- daily leaderboard entries: your Reddit username, score, and finish time.
  Leaderboards are shown publicly inside the game post.

Play records and leaderboards are kept per calendar day (UTC). You can ask the
developer to remove your records by contacting u/Long_Exchange1177 on Reddit.

## Public content used as game material
Each day's site is built from a publicly available thread in a small set of
public subreddits. The game stores a snapshot of that thread's public comments
(text, public score, reply counts, and timestamps) to run the day's game.

## Third-party processing (AI clue generation)
Once per day, when a new site is prepared, the text of up to 15 public comments
from that day's thread (truncated, together with their public IDs and public
metadata such as reply count and depth) is sent to OpenAI's API to generate
short teaser clues.
No player data — no usernames, user IDs, scores, or play records — is sent to
OpenAI. OpenAI processes the request under its own API data policies.

## No sale, no advertising, no extra tracking
The game does not sell or share personal data, does not serve advertising, and
does not track you outside the game post.

## Changes
If this policy changes in a way that affects how data is handled, the updated
version will be posted at the same location as this policy with a new date.

## Contact
u/Long_Exchange1177 on Reddit.
