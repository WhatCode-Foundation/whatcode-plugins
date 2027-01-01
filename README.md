# WhatCode plugins

The list of plugins that WhatCode can find and install. Each one is a public GitHub repository with a `plugin.json`.
To list yours, [open a "List a plugin" issue](https://github.com/WhatCode-Foundation/whatcode-plugins/issues/new?template=add-plugin.yml). Pull requests are not accepted and are closed automatically.

## Listing your plugin

1. Your repository must be public, with a valid `plugin.json` and its main JavaScript file. Listing `whatcode-plugin-sdk` in `package.json` is recommended; without it you only get a `no-sdk` label.
2. If the repository is not under your own account, add a file called `.whatcode-owner` to its default branch with your GitHub username in it.
3. Open the issue and enter your repository's address.
4. A bot checks it once and replies with everything that would be listed: id, name, version, releases, commands, permissions with their reasons, build command and more. The reply also logs every check: passed, failed, warning or not run.
5. If a check fails, fix it and comment `recheck`. Editing the issue does not start a check by itself.
6. A maintainer accepts or rejects it. Once listed, new versions appear within about six hours, with no new issue.

To change or remove a listing, open a blank issue.

## Comments

| Comment | Who | What happens |
| --- | --- | --- |
| `recheck` | The issue's author or a maintainer | The checks run again |
| `accept` or `approve` | A maintainer | The checks run again and the plugin is listed. If it changed since the last report, the new report has to be accepted |
| `reject: the reason` | A maintainer | The reason is posted and the issue is closed |

Capital letters do not matter. A maintainer is anyone with write access to this repository.

The bot checks that the files are valid. A second report lists what the code reaches for, and runs the main file against
a fake `whatcode` in a container with no network. New versions of listed plugins are compared, and an issue is opened
when they do something new. These are hints: they cannot tell whether a plugin works or is safe.

## Votes, ratings and reviews

Members of the WhatCode Discord upvote, downvote and rate plugins in `#plugins`. The bot writes the totals and reviews,
with Discord display names, to `feedback/<id>.json` on the `data` branch; do not edit those by hand. A workflow adds
them to the lists, ranks the top plugins by stars and votes together and writes the result to `data/` on that branch.
The branch is always one commit, so reviews never fill the history. `data/` on `main` has the lists without ratings.

<!-- registry:start -->
**1** plugin is registered.

## Last 5 added

| Plugin | Version | Author | Repository |
| --- | --- | --- | --- |
| Plugin Test | 0.4.0 | theforgottenmanofwild | [theforgottenmanofwild/plugin-test](https://github.com/theforgottenmanofwild/plugin-test) |
<!-- registry:end -->
