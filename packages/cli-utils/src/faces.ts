/**
 * The text faces of the DatoCMS brand, for the terminal.
 *
 * This file has no dependency on oclif or on other packages. It writes to a
 * stream, and the caller selects the stream. Thus it works with each version
 * of oclif.
 *
 * The brand rule: one face for a moment, never a row of faces, never a face
 * in the middle of a sentence. A face comes after a full sentence, on the
 * same line, joined to the last word (`DESIGN.md` of the website, "The Text
 * Face Rule"). Thus:
 * - `createFaceSpinner` shows a face only while a task runs. When the task
 *   stops, the line becomes plain text.
 * - `playFace` shows one face at the end of the last line of a command. Use
 *   it one time for each command, at most. Do not put a face on a line of
 *   its own.
 *
 * The names of the faces are the names in the website
 * (`src/lib/motion/faces.ts`). The animations are shorter here (1 to 2
 * seconds): the command ends only after the face stops.
 *
 * Glyphs: each glyph in this file occupies one cell, and draws correctly in
 * Terminal.app, Ghostty, VS Code, the Windows console and Windows Terminal.
 * Do not add `﹏` (two cells) or `♡` (a color emoji on some Windows versions).
 * The headphones `◖ ◗` are the exception: the Windows console does not draw
 * them each time, thus it gets `d b` (see `EARS`).
 */

export interface FaceFrame {
  text: string;
  /** The time that the frame stays, in ms. */
  ms: number;
}

export interface TerminalFace {
  /** The final glyphs. */
  face: string;
  /** The frames before the final glyphs. Their total is 2.2s at most. */
  frames: FaceFrame[];
}

/** The part of a stream that the faces use. */
export interface FaceStream {
  isTTY?: boolean;
  columns?: number;
  write(text: string): unknown;
}

const f = (text: string, ms: number): FaceFrame => ({ text, ms });

// The timing of a reaction has three parts:
// 1. The face at rest, long enough to see it (350-450ms). Without this
//    part, the eye does not see that something changes.
// 2. The expression. A movement is quick (120-200ms). A feeling is held
//    (350-550ms).
// 3. The final glyphs, that stay on the line.
export const faces = {
  // The default. The face looks at you, then winks one time, quickly.
  wink: {
    face: '[••]',
    frames: [f('[••]', 550), f('[-•]', 200)],
  },
  // A task that ended well. The smile comes first, then the face beams
  // and holds it.
  happy: {
    face: '[•ᴗ•]',
    frames: [f('[••]', 400), f('[•ᴗ•]', 350), f('[^ᴗ^]', 550)],
  },
  // A login. The face smiles, then the hand moves two times. The hand
  // stays up longer than it stays down.
  wave: {
    face: '[•ᴗ•]/',
    frames: [
      f('[•ᴗ•]', 450),
      f('[•ᴗ•]/', 220),
      f('[•ᴗ•]|', 150),
      f('[•ᴗ•]/', 220),
      f('[•ᴗ•]|', 150),
    ],
  },
  // A logout. The face closes one eye, sends the kiss and holds it, and
  // a heart goes away.
  kiss: {
    face: '[•3•]',
    frames: [
      f('[•ᴗ•]', 450),
      f('[-ᴗ•]', 180),
      f('[-3•]', 400),
      f('[-3•]♥', 250),
      f('[•3•] ♥', 350),
    ],
  },
  // A promotion of an environment. The face goes down first, then jumps
  // two times. It stays up longer than it stays down.
  cheer: {
    face: '\\[^ᴗ^]/',
    frames: [
      f('_[•ᴗ•]_', 450),
      f('\\[^ᴗ^]/', 380),
      f('_[^ᴗ^]_', 150),
      f('\\[^ᴗ^]/', 380),
      f('_[^ᴗ^]_', 150),
    ],
  },
  // The end of a long import. The face gets ready, then dances on a
  // constant beat.
  dance: {
    face: '┌[^ᴗ^]┘',
    frames: [
      f('└[•ᴗ•]┐', 450),
      f('┌[^ᴗ^]┘', 260),
      f('└[^ᴗ^]┐', 260),
      f('┌[^ᴗ^]┘', 260),
      f('└[^ᴗ^]┐', 260),
    ],
  },
  // All the migrations passed. The face examines for a long moment, makes
  // its mark with one quick movement, then closes its eyes, satisfied.
  approved: {
    face: '[•✓•]',
    frames: [
      f('[•_•]', 700),
      f('[•v•]', 120),
      f('[•✓•]', 450),
      f('[-✓-]', 160),
    ],
  },
  // The maintenance mode is on. All is slow: one eye closes, then the
  // other, the face yawns, and the letters come one at a time.
  sleepy: {
    face: '[--]zz',
    frames: [
      f('[••]', 350),
      f('[-•]', 280),
      f('[--]', 300),
      f('[-o-]', 500),
      f('[--]', 300),
      f('[--]z', 380),
    ],
  },
  // A page that is not there, a goodbye. The face looks down, then closes
  // its eyes for a slow sigh.
  sad: {
    face: '[._.]',
    frames: [f('[••]', 350), f('[•_•]', 350), f('[._.]', 500), f('[-_-]', 480)],
  },
  // An error of the server. One eye starts to turn, quickly the other,
  // then the face loses its balance for a moment.
  dizzy: {
    face: '[@_@]',
    frames: [
      f('[•_•]', 400),
      f('[@_•]', 160),
      f('[@_@]', 380),
      f('[@o@]', 320),
    ],
  },
  // A fatal error. The first eye goes out, then the second, and the eyes
  // flicker one time.
  error: {
    face: '[x_x]',
    frames: [
      f('[•_•]', 450),
      f('[x_•]', 320),
      f('[x_x]', 400),
      f('[+_+]', 130),
    ],
  },
} satisfies Record<string, TerminalFace>;

export type FaceName = keyof typeof faces;

const HIDE_CURSOR = '\u001B[?25l';
const SHOW_CURSOR = '\u001B[?25h';
const ERASE_TO_END = '\u001B[K';
// biome-ignore lint/suspicious/noControlCharactersInRegex: this matches ANSI codes.
const ANSI_CODES = /\u001B\[[0-9;?]*[A-Za-z]/g;

/**
 * Tells if the faces can show on the stream. The faces are for a person at
 * a terminal. A pipe, a CI job and an agent get plain text.
 *
 * Set the environment variable `DATOCMS_NO_FACES` to stop the faces.
 */
export function facesEnabled(
  stream: FaceStream = process.stderr,
  env: NodeJS.ProcessEnv = process.env,
  platform: string = process.platform,
): boolean {
  if (!stream.isTTY) {
    return false;
  }

  if (env.DATOCMS_NO_FACES || env.CI) {
    return false;
  }

  // The text console of Linux has no font fallback.
  if (env.TERM === 'dumb' || env.TERM === 'linux') {
    return false;
  }

  // The Windows console gets Unicode text from Node in each code page.
  if (platform === 'win32') {
    return true;
  }

  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
  return /utf-?8/i.test(locale);
}

const BORED_AFTER_MS = 30_000;
const TICK_MS = 70;

// The headphones of the face that listens to music. The Windows console
// (not Windows Terminal, not VS Code) does not always find a font for
// `◖ ◗`, thus it gets letters.
const EARS: [string, string] =
  process.platform === 'win32' &&
  !process.env.WT_SESSION &&
  !process.env.TERM_PROGRAM
    ? ['d', 'b']
    : ['◖', '◗'];

const listen = (eyes: string, notes: string) =>
  `${EARS[0]}[${eyes[0]}ᴗ${eyes[1]}]${EARS[1]}${notes}`;

interface Motion {
  /** The frames of one loop, each one with its time. */
  frames: FaceFrame[];
  /** The number of loops before the face rests. */
  loops: number;
}

// The beat of the music, in ms.
const BEAT_MS = 280;

// The motions of the eyes while a task runs. Each one is short
// (approximately 2 seconds), then the face rests and the next one starts.
// A motion that continues for a long time becomes monotonous.
//
// The frames of a motion do not have the same time. A frame that the eyes
// only go through is quick. A frame where the eyes stop is long. This
// difference gives each motion its expression.
const MOTIONS: Motion[] = [
  // The face hops: the two eyes go down quickly, then up, and stay in the
  // air for a moment.
  {
    frames: [f('[..]', 120), f('[••]', 80), f('[˙˙]', 300), f('[••]', 80)],
    loops: 3,
  },
  // The face juggles: each eye goes up and down, one after the other. An
  // eye stays up longer than it stays down, as a ball that you throw.
  {
    frames: [f('[.•]', 130), f('[•˙]', 250), f('[˙•]', 250), f('[•.]', 130)],
    loops: 2,
  },
  // The face winks with each eye in turn: two slow winks, then four quick
  // ones.
  {
    frames: [
      f('[•-]', 300),
      f('[••]', 140),
      f('[-•]', 300),
      f('[••]', 140),
      f('[•-]', 140),
      f('[-•]', 140),
      f('[•-]', 140),
      f('[-•]', 140),
    ],
    loops: 1,
  },
  // The face has an idea: it looks up, it thinks (one dot at a time), then
  // its eyes open wide. The thought is slow and the idea is sudden.
  {
    frames: [
      f('[˙˙]', 380),
      f('[˙˙].', 240),
      f('[˙˙]..', 240),
      f('[˙˙]...', 380),
      f('[°°]!', 420),
      f('[••]!', 320),
    ],
    loops: 1,
  },
  // The face looks left, then right, and stops on each side. Then it
  // looks one more time, quickly.
  {
    frames: [
      f('[•• ]', 480),
      f('[ ••]', 620),
      f('[•• ]', 220),
      f('[ ••]', 280),
    ],
    loops: 1,
  },
  // The face listens to music. The notes change on each beat. The eyes
  // change one time for each loop only, thus the face stays calm. This
  // motion is longer than the others: a song is not short.
  {
    frames: [
      f(listen('--', ' ♪'), BEAT_MS),
      f(listen('--', '  ♫'), BEAT_MS),
      f(listen('--', ' ♫'), BEAT_MS),
      f(listen('--', '  ♪'), BEAT_MS),
      f(listen('--', ' ♪'), BEAT_MS),
      f(listen('--', '  ♫'), BEAT_MS),
      f(listen('^^', ' ♫'), BEAT_MS),
      f(listen('^^', '  ♪'), BEAT_MS),
    ],
    loops: 2,
  },
];

// The rest between two motions: the usual face for approximately 1.5
// seconds, with one quick blink in the middle. The rest is long enough to
// make each motion a separate event.
const REST: FaceFrame[] = [f('[••]', 750), f('[--]', 120), f('[••]', 650)];

// The rest of a long task: the face yawns. The yawn is slow: the eyes
// close, the mouth stays open, the eyes open again after a moment. The
// face does not sleep, because a face that sleeps tells the user that the
// task stopped.
const BORED_REST: FaceFrame[] = [
  f('[••]', 600),
  f('[--]', 280),
  f('[-o-]', 950),
  f('[--]', 420),
  f('[••]', 550),
];

/**
 * Gives the face of a task that runs, `elapsedMs` after its start.
 *
 * The face starts with a rest, then its eyes do one motion, then it rests
 * again, and so on. The motions come one after the other, and the eyes are
 * never still for more than 1 second: this shows that the task is not
 * blocked.
 * After 30 seconds, the face yawns one time for each sequence of motions.
 */
export function idleFace(elapsedMs: number): string {
  let rest = elapsedMs;
  let startedAt = 0;

  for (let index = 0; ; index++) {
    // The face yawns one time for each full sequence of motions.
    const bored = startedAt >= BORED_AFTER_MS && index % MOTIONS.length === 0;

    for (const frame of bored ? BORED_REST : REST) {
      if (rest < frame.ms) {
        return frame.text;
      }
      rest -= frame.ms;
      startedAt += frame.ms;
    }

    const motion = MOTIONS[index % MOTIONS.length] as Motion;
    const loopMs = motion.frames.reduce((sum, frame) => sum + frame.ms, 0);
    const motionMs = loopMs * motion.loops;

    if (rest < motionMs) {
      let inLoop = rest % loopMs;

      for (const frame of motion.frames) {
        if (inLoop < frame.ms) {
          return frame.text;
        }
        inLoop -= frame.ms;
      }
    }
    rest -= motionMs;
    startedAt += motionMs;
  }
}

/**
 * Gives the line of a task that runs, `elapsedMs` after its start: the
 * label and the face.
 */
export function spinnerLine(label: string, elapsedMs: number): string {
  return `${label}... ${idleFace(elapsedMs)}`;
}

export interface FaceOptions {
  /** The stream to write to. The default is `process.stderr`. */
  stream?: FaceStream;
  /** Set this to ignore `facesEnabled`. */
  animated?: boolean;
  /**
   * The sentence that the face ends. The face goes on the same line, after
   * one space.
   */
  text?: string;
  /**
   * Gives the color of the line. It gets the text and the face together,
   * thus the two always have the same color.
   */
  style?: (line: string) => string;
}

export interface FaceSpinner {
  /** Shows the label and starts the face. */
  start(): void;
  /** Stops the face. The line becomes `label... message`. */
  stop(message?: string): void;
  /**
   * Stops the face of the task, then plays the face `name` at the end of
   * the line: `label... message [••]`. When the faces are not enabled, the
   * result is the same as `stop`.
   */
  stopWithFace(name: FaceName, message?: string): Promise<void>;
  /** Stops the face with a failure message. */
  fail(message?: string): void;
}

/**
 * Hides the cursor of the terminal, and gives the function that shows it
 * again. The cursor also comes back when the process exits, and when the
 * user presses Ctrl+C.
 */
function hideCursor(write: (text: string) => unknown): () => void {
  const show = () => {
    write(SHOW_CURSOR);
  };

  const onInterrupt = () => {
    show();
    // This listener stopped the default effect of Ctrl+C. If no other
    // listener is there, send the signal again to stop the process.
    if (process.listenerCount('SIGINT') === 0) {
      process.kill(process.pid, 'SIGINT');
    }
  };

  write(HIDE_CURSOR);
  process.once('exit', show);
  process.once('SIGINT', onInterrupt);

  return () => {
    process.removeListener('exit', show);
    process.removeListener('SIGINT', onInterrupt);
    show();
  };
}

/**
 * Calls `onText` before each write of the process to the terminal, on
 * stdout or on stderr. Gives the function that stops this.
 *
 * The spinner uses it: a `console.log` of a migration script must not
 * write on the line of the face.
 */
function watchTerminalWrites(onText: (text: string) => void): () => void {
  const restores = [process.stdout, process.stderr]
    .filter((terminal) => terminal.isTTY)
    .map((terminal) => {
      const original = terminal.write;

      terminal.write = function (
        this: unknown,
        chunk: unknown,
        ...rest: unknown[]
      ) {
        onText(typeof chunk === 'string' ? chunk : String(chunk));
        return Reflect.apply(original, terminal, [chunk, ...rest]);
      } as typeof terminal.write;

      return () => {
        terminal.write = original;
      };
    });

  return () => {
    for (const restore of restores) {
      restore();
    }
  };
}

/**
 * Makes a spinner for a task: the label, then a face that moves its eyes
 * while the task runs.
 *
 * When the faces are not enabled, the spinner writes `label... ` at the
 * start and the message at the stop, with no animation.
 *
 * Only one spinner can run at a time.
 *
 * ```ts
 * const spinner = createFaceSpinner('Forking environment');
 * spinner.start();
 * await fork();
 * spinner.stop();
 * ```
 */
export function createFaceSpinner(
  label: string,
  options: FaceOptions = {},
): FaceSpinner {
  const stream = options.stream ?? process.stderr;
  // The spinner writes with this function. It is the write of the stream
  // before `watchTerminalWrites` replaces it.
  const write = stream.write.bind(stream);
  let animated = options.animated ?? facesEnabled(stream);
  let active = false;
  let startedAt = 0;
  let timer: NodeJS.Timeout | undefined;
  let showCursor: (() => void) | undefined;
  let unwatch: (() => void) | undefined;
  let drawn = '';
  // True while other text is on the line of the cursor, with no end of
  // line. The face cannot draw then.
  let lineInUse = false;

  const draw = () => {
    if (lineInUse) {
      return;
    }

    const line = spinnerLine(label, Date.now() - startedAt);
    if (line !== drawn) {
      drawn = line;
      write(`\r${line}${ERASE_TO_END}`);
    }
  };

  // Other text comes: remove the face from the line. The face comes back
  // below the text, at the next tick.
  const makeRoom = (text: string) => {
    if (text === '') {
      return;
    }
    if (!lineInUse) {
      write(`\r${ERASE_TO_END}`);
    }
    lineInUse = !text.endsWith('\n');
    drawn = '';
  };

  const stop = (message = 'done') => {
    if (!active) {
      return;
    }
    active = false;

    if (!animated) {
      write(`${message}\n`);
      return;
    }

    clearInterval(timer);
    unwatch?.();
    write(`${lineInUse ? '\n' : '\r'}${label}... ${message}${ERASE_TO_END}\n`);
    showCursor?.();
  };

  const stopWithFace = async (name: FaceName, message = 'done') => {
    if (!active || !animated) {
      stop(message);
      return;
    }
    active = false;

    clearInterval(timer);
    unwatch?.();
    if (lineInUse) {
      write('\n');
    }

    try {
      await playFace(name, {
        stream,
        animated: true,
        text: `${label}... ${message}`,
      });
    } finally {
      showCursor?.();
    }
  };

  return {
    start() {
      if (active) {
        return;
      }
      active = true;

      // A line that wraps cannot be drawn again in its place. A width of
      // 0 means that the terminal does not give its width.
      const width =
        label.replace(ANSI_CODES, '').length + '... ◖[-ᴗ-]◗  ♫'.length;
      if (stream.columns && width >= stream.columns) {
        animated = false;
      }

      if (!animated) {
        write(`${label}... `);
        return;
      }

      startedAt = Date.now();
      showCursor = hideCursor(write);
      unwatch = watchTerminalWrites(makeRoom);
      draw();
      timer = setInterval(draw, TICK_MS);
      // The timer must not keep the process alive.
      timer.unref();
    },
    stop,
    stopWithFace,
    fail(message = 'FAILED') {
      stop(message);
    },
  };
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Plays a face at the end of a line, and leaves its final glyphs there.
 *
 * `options.text` is the sentence that the face ends: the face comes after
 * it, on the same line. Each command that shows a face gives a text. With
 * no text, the face is alone on the line: the brand permits this only where
 * no sentence is possible.
 *
 * The promise resolves when the animation ends, after 1 to 2 seconds. For
 * a face with no wait (a fatal error), write `faces[name].face` instead.
 *
 * When the faces are not enabled, this function writes the text only.
 *
 * ```ts
 * await playFace('wave', { text: 'Logged in.' });
 * ```
 */
export async function playFace(
  name: FaceName,
  options: FaceOptions = {},
): Promise<void> {
  const stream = options.stream ?? process.stderr;
  const write = stream.write.bind(stream);
  const style = options.style ?? ((line: string) => line);

  // Only the last line of the text can be drawn again in its place. The
  // lines before it are written one time.
  const lines = options.text?.split('\n');
  const lastLine = lines?.pop();
  if (lines && lines.length > 0) {
    write(`${style(lines.join('\n'))}\n`);
  }

  const line = (glyphs: string) =>
    style(lastLine === undefined ? glyphs : `${lastLine} ${glyphs}`);

  if (!(options.animated ?? facesEnabled(stream))) {
    if (lastLine !== undefined) {
      write(`${style(lastLine)}\n`);
    }
    return;
  }

  const { face, frames } = faces[name];

  // A line that wraps cannot be drawn again in its place: write the final
  // glyphs one time, with no animation.
  const width =
    (lastLine ?? '').replace(ANSI_CODES, '').length +
    1 +
    Math.max(face.length, ...frames.map((frame) => frame.text.length));
  if (stream.columns && width >= stream.columns) {
    write(`${line(face)}\n`);
    return;
  }

  const showCursor = hideCursor(write);

  try {
    for (const frame of frames) {
      write(`\r${line(frame.text)}${ERASE_TO_END}`);
      await sleep(frame.ms);
    }
    write(`\r${line(face)}${ERASE_TO_END}\n`);
  } finally {
    showCursor();
  }
}
