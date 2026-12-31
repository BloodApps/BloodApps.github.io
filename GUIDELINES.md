# Guidelines for every BloodApps app

They hold for every app and every repository of BloodApps. A repository can add rules of its own in its `CONTRIBUTING.md`, but not drop any of these.

## In short

1. The name starts with **Blood**: BloodRunner, BloodAppname.
2. A clear description says what the app does and for whom.
3. Commits follow Conventional Commits.
4. Security comes before features.
5. **Private data never gets into a repository.** A git hook checks every push.

## Name

`Blood` and a word that says what the app is about, written as one word with a capital letter each: `BloodRunner`. Use the same spelling in the app, the repository, the website and the documents. Commands and file names may be in lower case.

## Description

One sentence that somebody understands who has never heard of the app: what it does, and for whom. No slogans. It is in three places:

- the description of the repository on GitHub
- the first lines of `README.md`
- the app's place on [bloodapps.org](https://bloodapps.org/)

The README also says which systems the app runs on, how far it is, and what it cannot do yet.

## Every repository has

- `README.md`, `LICENSE` (open source), `CONTRIBUTING.md`, `SECURITY.md` and `CHANGELOG.md`
- the hooks in `.githooks/` and the workflow `private-data.yml`
- [`AGENTS.md`](AGENTS.md), which leads every AI model and coding tool to the shared [way of working](https://github.com/BloodApps/BloodFlow). Copy it unchanged from this repository
- code in [Blood](https://blood-lang.org/), or a plan for how it gets there

[BloodRunner](https://github.com/BloodApps/BloodRunner) is a good example to copy from. The [Code of Conduct](https://github.com/BloodApps/BloodRunner/blob/main/CODE_OF_CONDUCT.md) applies everywhere.

## Commits

Commit messages and the titles of pull requests follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<part>): <what the change does>

feat(engine): load models from a folder
fix: keep the settings when the port is busy
```

- Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `style`, `chore`, `revert`.
- Imperative, lower case after the colon, no period, at most 72 characters.
- A breaking change has a `!` before the colon, or a footer `BREAKING CHANGE: <what breaks>`.

The hook `commit-msg` checks the format when you commit, and GitHub Actions checks the title of a pull request. Whether the wording fits is up to you.

## Security

- Ask for no more rights and collect no more data than the app needs. Data that never leaves the user's computer cannot leak from ours.
- Nothing leaves the computer without the user knowing. No tracking.
- Check what you download, for example with a SHA-256 checksum, and pin the versions of dependencies.
- Keys and passwords of users belong in the key store of the system, never in a log, an error message or a repository.
- Report security problems privately, as the `SECURITY.md` of the app describes. Never in a public issue.

## Private data

Everything in a public repository is public for good. Others may have copied it a minute later, and deleting it does not bring it back. So this never gets into a repository, an issue or a pull request, and that includes private repositories:

- keys, tokens, passwords and certificates
- names, email addresses, phone numbers, street addresses, dates of birth and account numbers of real people, unless they want it there, as in a license or a credit
- paths with a user name, names of computers, logs, chats, databases and settings of real users
- pictures that show any of this, and photos with a location

Tests and examples use invented data: `erika@example.com`, `/home/user/`, `+1 555 010 9999`.

### Install the check

Once per clone:

```sh
sh .githooks/install.sh
```

It needs Perl, which is part of macOS, Git for Windows and most Linux systems. If Perl is missing, the hook stops the push.

Then write your own private words, such as your last name and your street, into the list that the installer names. The list stays on your computer. Names have no pattern, so without the list **the check does not find them**.

Git shows your email address in every commit. Use the address that GitHub gives you at [Settings, Emails](https://github.com/settings/emails), and turn on **Keep my email addresses private** and **Block command line pushes that expose my email** there. The first setting matters for merges too: GitHub writes those commits itself, so no hook on your computer sees them.

### What it checks

Every commit that a push would add, not only the last state: the new lines, file names, commit messages, tags, the name of the branch, and the name and address of the author.

| It finds | How |
|---|---|
| Keys and tokens | The formats of GitHub, GitLab, OpenAI, Anthropic, AWS, Google, Slack, Hugging Face and others, private keys, and values that look random next to words like `password` or `api_key` |
| People | Email addresses, home folders, phone numbers with a country code or in the Swiss format, IBANs, card numbers and Swiss social security numbers |
| Files | `.env`, key files, databases, address books, mail, recorded web traffic and the like |
| Photos and videos | A location in the file |
| Your own words | Everything on your private list |

The check does not print what it has found, only where and what kind.

### What it cannot find

- names, streets and dates of birth that are not on your list
- what a picture, a sound or a video shows. It only reminds you to look
- the content of archives, PDF and Office files, and of files over 100 MB. It names them so that you can look
- email addresses, phone numbers and account numbers inside programs and other binary files. There it only looks for keys, home folders and your own words with five or more letters
- passwords that look like normal words, values whose name does not say that they are secret, and text that is encoded, encrypted or spread over several lines
- phone numbers of other countries without the country code
- issues, comments, the text of pull requests and releases, and what somebody changes on github.com. They do not go through a push
- anything on a computer where the hook is not installed, or with `git push --no-verify`, or where git was told later to look for hooks in another folder (`core.hooksPath`)

That is why there are two more nets. **GitHub Actions** runs the same check for every pull request and for `main`. It comes after the push, so it cannot prevent anything, but somebody notices. It does not know your private list, and for the address of an author it only shows a warning, because some people want theirs to be public. A pull request can also change the check itself, so read changes to `.githooks/` and `.github/` closely. **Push protection** of GitHub refuses known keys before they are stored. It is free for public repositories, and the maintainer turns it on under Settings, Advanced Security.

The patterns are a safety net, and there will always be something that they miss. No check replaces reading your own diff before you push.

### If it stops something harmless

Add a line to `.githooks/private-data-allow.txt` in the repository. The file explains how. Everyone sees the exception in the review.

### If private data got out

1. **Replace a key or password at once.** That is the only thing that helps for sure.
2. Tell the maintainer privately, as `SECURITY.md` describes. Do not open an issue, it would point at the data.
3. The maintainer decides whether to rewrite the history. Copies, forks and old links can still have the data.

### Add the check to a repository

Copy `.githooks/` without `test.sh`, `.github/workflows/private-data.yml` and `.gitattributes` from [this repository](https://github.com/BloodApps/BloodApps.github.io). Take the lines out of `private-data-allow.txt` that the new repository does not need. Run `.githooks/pre-push --all` once to check the files that are there, and `.githooks/pre-push --range 0 HEAD` to check the whole history. Changes to the hooks start here and are then copied to every app.
