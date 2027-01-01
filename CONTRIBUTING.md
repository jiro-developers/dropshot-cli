# Contributing

Use English for documentation, commit messages, pull request titles and descriptions, and release notes. Keep command names and identifiers exactly as they appear in the code.

## Commits

Use `type: summary` or `type(scope): summary`. Start the summary with an imperative verb, omit the trailing period and keep the subject under 72 characters. Use the body to explain why the change matters when the subject alone is insufficient.

- `feat: add local video references`
- `fix(auth): preserve the session after a failed refresh`
- `docs: explain how to compare image models`

## Before opening a pull request

Use Node.js 22.22.3 or later. Install FFmpeg to exercise local media rendering.

```sh
npm ci --ignore-scripts
npm test
npm run pack:check
```

Describe the behavior change and the checks you ran. Use mocks for generation tests. Keep session files, private media URLs and credentials out of commits and screenshots. See the [security policy](SECURITY.md) for private reports.

## Adding a skill

Put each user-facing skill in `skills/<name>/SKILL.md`. Use lowercase letters,
digits and single hyphens. Match the frontmatter name to the directory name.
List the exact file in `package.json` under `files` so setup and packaging use
the same list. Run `npm run pack:check` to test both agent installations.
