# Dropshot CLI

Generate images, video and audio from your terminal. Inspect current models and quote a comparison before spending credits.

## Try the release candidate

Use Node.js 22.22.3 or later. Install from source while the release candidate is in testing.

```sh
git clone https://github.com/jiro-developers/dropshot-cli.git
cd dropshot-cli
npm install --global --install-links --ignore-scripts . && dropshot
```

Run `dropshot login` to connect. Set `NO_COLOR=1` for plain text.
To run from source without installing globally, use the following commands.

```sh
npm ci --ignore-scripts
node cli.js login
node cli.js models
```

Login opens a browser on this computer. The CLI stores OAuth credentials in
`~/.dropshot-cli/session.json` with owner-only permissions on Unix. Keep this file private.
`node cli.js logout` removes the local session. It does not revoke remote consent.

Use the exact model names from the catalog. The examples use shell variables for those names.

```sh
node cli.js models show "$IMAGE_MODEL"
node cli.js image --model "$IMAGE_MODEL" --help
node cli.js image "A tiny observatory in a teacup" --model "$IMAGE_MODEL"
node cli.js compare "A tiny observatory in a teacup" --models "$IMAGE_MODEL,$SECOND_IMAGE_MODEL"
node cli.js video "Clouds rolling over a mountain" --model "$VIDEO_MODEL"
node cli.js voice "Welcome aboard" --model "$VOICE_MODEL"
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

## Compare and share

```sh
dropshot compare "A tiny orange rocket" --models "$IMAGE_MODEL,$SECOND_IMAGE_MODEL" --run --out ./renders
dropshot grid "A=./left.png" "B=./right.png" --out ./renders
```

For a common aspect ratio, the CLI prefers 1:1 for images and 16:9 for video.
Override with `--set aspect_ratio=3:4`. Without a shared ratio, each model uses its default.
With FFmpeg on PATH, comparison downloads produce a labeled PNG or silent H.264
MP4 with estimated credits. This uses the first file of each successful model
(2–6 images or 2–6 videos). Audio files stay separate. Use `--no-grid` to skip.
If rendering fails, keep the originals and use `grid` locally after fixing
FFmpeg. It needs no login and spends no credits.

## Agent setup

Run `dropshot setup all` after installing the executable, or replace `all`
with `codex` or `claude`. Restart the agent. Setup writes only the packaged
SKILL.md under ~/.agents/skills/dropshot-cli or ~/.claude/skills/dropshot-cli
and preserves existing edits.

## Run a paid job

Review the estimate first. Prices can change between estimate and submission.
Add `--run` to submit, and `--out` to wait for local media files.

```sh
node cli.js image "A tiny observatory in a teacup" --model "$IMAGE_MODEL" --run --out ./renders
node cli.js get "$JOB_ID" --out ./renders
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

## Usage reporting

Generation requests include the source `dropshot-cli` and the installed CLI version.
Each submitted model in a comparison is a separate job. Quotes, lookups and local
commands do not create generation records. No separate analytics endpoint is used.

For paid file submissions the CLI keeps a request fingerprint and private CDN
addresses in the environment's file-retries directory under ~/.dropshot-cli.
Retry within 24 hours using the same paths, file contents and command.
Signing out or signing in again removes recovery data. Check existing jobs before starting over.
