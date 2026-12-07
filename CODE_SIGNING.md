# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This applies once the project's application to the SignPath Foundation is approved. Until then, releases are unsigned and come with a SHA-256 checksum and a VirusTotal report.

## What gets signed

Only the Windows installer, `TDFW-Setup-<version>.exe`, built by GitHub Actions from a tagged commit in this public repository, using `.github/workflows/release.yml`. Nothing built on a personal computer is ever signed.

## Team roles

| Role | Who |
| --- | --- |
| Committer and reviewer | [KevTheDev01](https://github.com/KevTheDev01) |
| Approver | [KevTheDev01](https://github.com/KevTheDev01) |

Every signing request is approved by hand.

## Privacy

TDFW stores the player's Torn API key encrypted on their own PC and only ever sends it to api.torn.com. It does not send personal data anywhere unless the player makes an optional account, which stores their email address and, after a premium payment, their Torn ID. The full policy is at https://tdfw.hexly.nexus/#privacy.

## Security

Maintainer accounts on GitHub and SignPath use multi-factor authentication. Report security problems privately through GitHub's security advisories on this repository.
