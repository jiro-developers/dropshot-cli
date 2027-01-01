import pkg from './package.json' with { type: 'json' };

const logo = [
  '████▄  ████▄  ▄███▄ ████▄  ▄████ █   █ ▄███▄ █████',
  '█   █  █   █  █   █ █   █  █     █   █ █   █   █',
  '█   █  ████▀  █   █ ████▀  ▀███▄ █████ █   █   █',
  '█   █  █  ▀▄  █   █ █          █ █   █ █   █   █',
  '████▀  █   █  ▀███▀ █      ████▀ █   █ ▀███▀   █',
];

export function welcome(stream, mode = 'start', env = process.env) {
  const interactive = stream.isTTY && !env.CI && env.TERM !== 'dumb';
  const width = stream.columns || 80;
  const depth =
    interactive && !env.NO_COLOR ? (stream.getColorDepth?.() ?? 1) : 1;
  const paint = (value, row = 0) => {
    if (depth < 4) return value;
    const code = depth >= 8 ? '38;5;' + [51, 45, 39, 69, 99][row] : '36';
    return '\x1b[1;' + code + 'm' + value + '\x1b[0m';
  };
  const wide = interactive && width >= 54;
  const version =
    'v' + pkg.version + (env.DROPSHOT_ENV === 'dev' ? '  [dev]' : '');
  const title = wide
    ? [
        '',
        ...logo.map((line, i) => '  ' + paint(line, i)),
        '',
        '  AI Studio in your terminal  /  ' + version,
      ].join('\n')
    : paint('Dropshot') + '  ' + version;
  if (mode === 'login')
    return interactive ? title + '\n\n  Continue in your browser.\n' : '';
  if (wide && mode === 'start')
    return [
      title,
      '',
      '  ' + paint('01') + '  dropshot login          Connect your account',
      '  ' + paint('02', 1) + '  dropshot models         Explore models',
      '  ' + paint('03', 2) + '  dropshot --help         See all commands',
      '',
      '  ' + paint('Image   /   Video   /   Voice   /   Compare', 3),
      '  Preview costs first. Use --run to spend credits.',
      '',
    ].join('\n');
  const start = wide
    ? [
        '  ' + paint('01') + '  dropshot login        Connect your account',
        '  ' + paint('02', 1) + '  dropshot models       Explore models',
        '  ' + paint('03', 2) + '  dropshot models show MODEL',
      ]
    : ['  dropshot login | logout', '  dropshot models [show MODEL]'];
  return [
    title,
    '',
    ...start,
    '',
    '  ' + paint('Create', 2),
    '  dropshot image|video|voice "PROMPT" --model MODEL',
    '  dropshot compare "PROMPT" --models MODEL_A,MODEL_B',
    '  dropshot grid LABEL=FILE LABEL=FILE --out DIRECTORY',
    '  dropshot setup codex|claude|all',
    '  dropshot get JOB_ID [--out DIRECTORY]',
    '',
    '  ' + paint('Options', 3),
    '  --file KEY=PATH    Upload a reference, even for estimates.',
    '  --no-grid          Skip local comparison rendering.',
    '  --set KEY=VALUE    Set a model option. Repeat as needed.',
    '  --model MODEL --help    Show current options.',
    '  --run              Spend credits. Default is estimate only.',
    '  --out DIRECTORY    Wait and save files.',
    '  --request-id UUID  Retry the same submission.',
    ...(wide ? ['  dropshot logout    Remove the local session.'] : []),
  ].join('\n');
}
