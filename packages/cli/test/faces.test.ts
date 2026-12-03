import {
  type FaceStream,
  createFaceSpinner,
  faces,
  facesEnabled,
  idleFace,
  playFace,
} from '@datocms/cli-utils';
import { describe, expect, it } from 'vitest';
import { run } from './helpers/run';

/** A stream that keeps what it gets. */
function recorder(options: { isTTY?: boolean; columns?: number } = {}) {
  const written: string[] = [];
  const stream: FaceStream = {
    ...options,
    write: (text) => written.push(text),
  };

  return { stream, written };
}

const utf8 = { LANG: 'en_US.UTF-8' };

describe('the faces of the brand', () => {
  it('shows them only to a person at a terminal', () => {
    const terminal = recorder({ isTTY: true }).stream;
    const pipe = recorder().stream;

    expect(facesEnabled(terminal, utf8, 'darwin')).toBe(true);
    expect(facesEnabled(terminal, {}, 'win32')).toBe(true);
    expect(facesEnabled(pipe, utf8, 'darwin')).toBe(false);
    expect(facesEnabled(terminal, { ...utf8, CI: 'true' }, 'linux')).toBe(
      false,
    );
    expect(
      facesEnabled(terminal, { ...utf8, DATOCMS_NO_FACES: '1' }, 'darwin'),
    ).toBe(false);
    expect(facesEnabled(terminal, { ...utf8, TERM: 'dumb' }, 'darwin')).toBe(
      false,
    );
    expect(facesEnabled(terminal, { LANG: 'C' }, 'linux')).toBe(false);
  });

  it('uses only glyphs that draw correctly in each terminal', () => {
    for (const { face, frames } of Object.values(faces)) {
      const glyphs = face + frames.map((frame) => frame.text).join('');
      // `﹏` occupies two cells, and `♡` is a color emoji on some Windows versions.
      expect(glyphs).not.toMatch(/[﹏♡]/);
    }
  });

  it('keeps each reaction short', () => {
    for (const { frames } of Object.values(faces)) {
      const total = frames.reduce((sum, frame) => sum + frame.ms, 0);
      expect(total).toBeLessThanOrEqual(2200);
    }
  });

  it('starts a task with the usual face, and never stops the eyes for long', () => {
    expect(idleFace(0)).toBe('[••]');

    let longest = 0;
    let last = idleFace(0);
    let since = 0;

    for (let ms = 0; ms < 120_000; ms += 10) {
      const face = idleFace(ms);
      if (face !== last) {
        longest = Math.max(longest, ms - since);
        last = face;
        since = ms;
      }
    }

    expect(longest).toBeLessThanOrEqual(1000);
  });

  it('yawns only when the task is long', () => {
    const yawns = (fromMs: number, toMs: number) => {
      for (let ms = fromMs; ms < toMs; ms += 10) {
        if (idleFace(ms) === '[-o-]') {
          return true;
        }
      }
      return false;
    };

    expect(yawns(0, 30_000)).toBe(false);
    expect(yawns(30_000, 90_000)).toBe(true);
  });

  it('leaves a plain line when the spinner stops', () => {
    const { stream, written } = recorder({ isTTY: true, columns: 80 });
    const spinner = createFaceSpinner('Forking', { stream, animated: true });

    spinner.start();
    spinner.stop();
    spinner.stop('again');

    expect(written.join('')).toContain('Forking... [••]');
    expect(written.at(-2)).toBe('\rForking... done\u001B[K\n');
    expect(written.at(-1)).toBe('\u001B[?25h');
  });

  it('writes plain text when the faces are not enabled', async () => {
    const { stream, written } = recorder();
    const spinner = createFaceSpinner('Forking', { stream });

    spinner.start();
    spinner.fail();
    await playFace('wave', { stream });

    expect(written).toEqual(['Forking... ', 'FAILED\n']);
  });

  it('does not animate a line that is too long for the terminal', () => {
    const { stream, written } = recorder({ isTTY: true, columns: 20 });
    const spinner = createFaceSpinner('A long label here', {
      stream,
      animated: true,
    });

    spinner.start();
    spinner.stop();

    expect(written).toEqual(['A long label here... ', 'done\n']);
  });

  it('ends the sentence with the face, on the same line', async () => {
    const { stream, written } = recorder({ isTTY: true, columns: 80 });

    await playFace('wink', {
      stream,
      animated: true,
      text: 'Logged in.',
      style: (line) => `<${line}>`,
    });

    // The style gets the text and the face together.
    expect(written.at(-2)).toBe('\r<Logged in. [••]>\u001B[K\n');
    expect(written.every((text) => !text.includes('\n['))).toBe(true);
  });

  it('writes only the sentence when the faces are not enabled', async () => {
    const { stream, written } = recorder();

    await playFace('wink', { stream, text: 'Logged in.' });

    expect(written).toEqual(['Logged in.\n']);
  });

  it('does not animate a sentence that is too long for the terminal', async () => {
    const { stream, written } = recorder({ isTTY: true, columns: 12 });

    await playFace('wink', { stream, animated: true, text: 'Logged in.' });

    expect(written).toEqual(['Logged in. [••]\n']);
  });

  it('plays the face at the end of the line of the spinner', async () => {
    const { stream, written } = recorder({ isTTY: true, columns: 80 });
    const spinner = createFaceSpinner('Forking', { stream, animated: true });

    spinner.start();
    await spinner.stopWithFace('wink');

    expect(written.at(-3)).toBe('\rForking... done [••]\u001B[K\n');
  });

  it('plays a reaction and leaves its final glyphs', async () => {
    const { stream, written } = recorder();

    await playFace('wink', { stream, animated: true });

    expect(written.at(-2)).toBe('\r[••]\u001B[K\n');
    expect(written.at(-1)).toBe('\u001B[?25h');
  });

  it('keeps the faces out of the output that a program reads', async () => {
    const { stdout } = await run(['help']);

    expect(stdout).toContain('$ datocms [COMMAND]');
    expect(stdout).not.toContain('[••]');
  });
});
