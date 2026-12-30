# Listing a plugin

[Open a "List a plugin" issue](../../issues/new?template=add-plugin.yml) with your repository's address. Pull requests are not accepted and are closed automatically, except those of maintainers.

A bot checks the repository and replies with a log of every check (passed, failed, warning or not run) and everything that would be listed. These are the checks:

- `plugin.json` is valid, its id is not taken, and the repository is not already listed.
- The main file is there and is valid JavaScript. It is not run.
- You own the repository. Otherwise add a file called `.whatcode-owner` to its default branch with your GitHub username.
- `package.json` lists `whatcode-plugin-sdk`. This one is only a warning.

The issue is checked once, when you open it. After fixing something, comment `recheck`. To change or remove a listing, open a blank issue.

## For maintainers

Comment `accept` or `approve` (any case) on the issue. The checks run again, and if the plugin changed since the last report you are asked to accept the new one.

To turn a plugin down, comment `reject: ` followed by the reason. The reason is posted and the issue is closed.
