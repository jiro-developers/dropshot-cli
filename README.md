[![Dropshot CLI — AI Studio in your terminal. An orange rocket lifts off from a teacup.](docs/images/hero.jpg)](https://aistudio.dropshot.io/)

# Dropshot CLI

[**npm · @dropshot/cli**](https://www.npmjs.com/package/@dropshot/cli) · [Homebrew Tap](https://github.com/jiro-developers/homebrew-tap) · [GitHub Releases](https://github.com/jiro-developers/dropshot-cli/releases)

Generate images, video and voice from your terminal. Try the same prompt across models, see the estimated credits for each, and save the results side by side.

[Quickstart](#quickstart) · [Compare models](#compare-models) · [Codex & Claude](#agent-setup) · [Security](SECURITY.md) · [Open AI Studio](https://aistudio.dropshot.io/)

## About Dropshot

JIRO Inc. builds [Dropshot AI Studio](https://aistudio.dropshot.io/), a workspace where creators can sketch a scene, turn a still into a video and add a voiceover. You can work visually in Canvas or script those steps with the CLI. The CLI reads the live model catalog through Dropshot’s MCP server, so you can discover new models and their options with `dropshot models`.

## Quickstart

Try the CLI without a global install using Node.js 22.22.3 or later.

```sh
npx @dropshot/cli
```

To follow the examples below, install the [release candidate](https://github.com/jiro-developers/dropshot-cli/releases/tag/v0.1.0-rc.1) with **one** of these commands.

| Install with | Command |
| --- | --- |
| [npm](https://www.npmjs.com/package/@dropshot/cli) | `npm install -g @dropshot/cli` |
| [Homebrew](https://github.com/jiro-developers/homebrew-tap) | `brew install jiro-developers/tap/dropshot` |

Homebrew installs Node.js and FFmpeg. With npm, install FFmpeg separately for comparison grids.

<details>
<summary>Install from source with Node.js 22.22.3 or later</summary>

```sh
git clone https://github.com/jiro-developers/dropshot-cli.git
cd dropshot-cli
npm install --global --install-links --ignore-scripts .
```

</details>

Connect your Dropshot account and list the available models.

```sh
dropshot login
dropshot models
```

Login opens your browser. Pick two image models from the catalog and copy their **`name`** values into the A and B variables below.

<details>
<summary>Run without a global install</summary>

Clone the repository as shown above. From the cloned directory, run these commands and use `node cli.js` in place of `dropshot` below.

```sh
npm ci --ignore-scripts
node cli.js login
node cli.js models
```

</details>

## Compare models

**One prompt, two launches.** We generated both images through Dropshot MCP at 1K, then used `dropshot grid` to label them.

![Seedream 5.5 surrounds the rocket with clouds of milk. Flux 3.1 Image Fast catches the splash above the cup.](docs/images/compare.jpg)

Get an estimate in Bash or Zsh. **Generation only starts with `--run`.**

```sh
A='first-image-model-name'
B='second-image-model-name'
PROMPT='A tiny orange rocket launching from a porcelain teacup, billowing clouds of milk, deep cobalt blue backdrop, cinematic macro photography, warm rim light.'
dropshot compare "$PROMPT" --models "$A,$B"
```

Review the quote before running the next command. Each model creates a separate paid job. The automatic comparison grid requires FFmpeg, included with the Homebrew install.

```sh
dropshot compare "$PROMPT" --models "$A,$B" --run --out ./renders
```

Already have two files? Build a grid locally with FFmpeg, without signing in or spending credits.

```sh
dropshot grid "A=./left.png" "B=./right.png" --out ./renders
```

For a common aspect ratio, the CLI prefers 1:1 for images and 16:9 for video.
Override with `--set aspect_ratio=3:4`. Without a shared ratio, each model uses its default.
With FFmpeg on PATH, comparison downloads produce a labeled PNG or silent H.264
MP4 with estimated credits. This uses the first file of each successful model
(2–6 images or 2–6 videos). Audio files stay separate. Use `--no-grid` to skip.
If rendering fails, keep the originals and use `grid` locally after fixing
FFmpeg.

## Image, video and voice

Use the first image model from above. Set `VIDEO_MODEL` and `VOICE_MODEL` to the corresponding catalog names before trying the video and voice examples.

```sh
dropshot models show "$A"
dropshot image --model "$A" --help
dropshot image "$PROMPT" --model "$A"
dropshot video "A tiny rocket rises through clouds of milk" --model "$VIDEO_MODEL"
dropshot voice "Three, two, one. Lift off!" --model "$VOICE_MODEL"
```

Each command reads the current MCP catalog. Use repeated `--set key=value` flags
for options shown by the model. Strings are literal. Numbers, booleans, objects and
arrays use JSON, for example `--set duration=5` or `--set 'input_image=["URL"]'`
when supported. The server validates combinations. Use accepted media URLs or attach a local file.

## Local references

```sh
dropshot video "Slow camera push" --model "$VIDEO_MODEL" --file start_frame=./frame.png
```

Use the media field from `models show`. Repeat `--file` for arrays. Supported
extensions include JPG, PNG, WebP, GIF, MP4, MOV, MP3 and WAV. **Even an estimate
uploads the selected files to Dropshot.** Only use files you intend to share.
Each path is uploaded once per command, including multi-model comparisons.

## Agent setup

Run `dropshot setup all` after installing the executable, or replace `all`
with `codex` or `claude`. Restart the agent after setup.

The [Dropshot CLI skill](skills/dropshot-cli/SKILL.md) installs under
`~/.agents/skills/dropshot-cli/` for Codex or `~/.claude/skills/dropshot-cli/`
for Claude. Setup preserves local edits.

## Run a paid job

Review the estimate first. Prices can change between estimate and submission.
Add `--run` to submit, and `--out` to wait for local media files.

```sh
dropshot image "$PROMPT" --model "$A" --run --out ./renders
dropshot get "$JOB_ID" --out ./renders
```

Standard output is JSON for commands. Progress, request IDs and errors go to
standard error. Treat output URLs as private. A comparison creates separate jobs
of the same media type and returns each result.
If a submission fails, later submissions stop. Accepted jobs can still cost credits.
Check `jobs` and `incomplete` even on a nonzero exit.

After a timeout, use `get` with an accepted job ID. If the submission outcome
is unknown, retry the identical command with `--request-id` and the original UUID
in the same account and workspace. This reuses each model's server idempotency key.
Never retry a paid request with a new ID unless another charge is intended.

## Privacy and usage reporting

Generation requests include the source `dropshot-cli` and the installed CLI version.
Each submitted model in a comparison is a separate job. Quotes, lookups and local
commands do not create generation records. No separate analytics endpoint is used.

For paid file submissions the CLI keeps a request fingerprint and private CDN
addresses in the environment's file-retries directory under ~/.dropshot-cli.
Retry within 24 hours using the same paths, file contents and command.
Signing out or signing in again removes recovery data. Check existing jobs before starting over.

## Session and display

The CLI stores OAuth credentials in `~/.dropshot-cli/session.json` with owner-only permissions on Unix. Keep this file private. Run `dropshot logout` to remove the local session. This does not revoke remote consent. Set `NO_COLOR=1` for plain text.

## Contributing

See the [contribution guide](CONTRIBUTING.md) for commit conventions and local checks.

## License

[MIT](LICENSE) © 2027 JIRO Inc.
