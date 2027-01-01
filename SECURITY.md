# Security

Report suspected vulnerabilities privately through [GitHub Security Advisories](https://github.com/jiro-developers/dropshot-cli/security/advisories/new).
Include the CLI version, operating system and a minimal example using synthetic data.
Never attach credentials, OAuth callbacks, signed URLs, private media, or your session directory.
Do not post sensitive reports in public issues.

## Running the CLI

- Use a private OS account. OAuth credentials and upload recovery information are local files in `~/.dropshot-cli`, not encrypted by this client. On Unix, keep directories at 0700 and files at 0600. On Windows use account-specific ACLs.
- Even an estimate with `--file` uploads the selected file. Inspect the command and input files before allowing an agent to run it. Only approve `--run` for the intended spend.
- Shell history can contain prompts. Treat JSON results and download links as private.
- Run `dropshot logout` to clear this machine's session. If you suspect exposure, also revoke account access.
- Keep Node.js and FFmpeg updated. Run only trusted local media through the grid command.
