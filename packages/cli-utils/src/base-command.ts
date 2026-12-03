import { ApiError } from '@datocms/cma-client-node';
import { Command } from '@oclif/core';
import chalk from 'chalk';
import { get } from 'lodash';
import TtyTable from 'tty-table';
import {
  type FaceName,
  type FaceSpinner,
  createFaceSpinner,
  playFace,
} from './faces';
import { formatApiError } from './format-api-error';

/** An error, with the properties that the error handler reads or sets. */
type ShownError = Error & {
  cause?: unknown;
  skipOclifErrorHandling?: boolean;
};

export abstract class BaseCommand extends Command {
  static flags = {};
  static baseFlags = {};

  static enableJsonFlag = true;

  /**
   * Gives the error that `--json` prints. For an error of the API, `errors`
   * is the list of errors of the response.
   */
  protected toErrorJson(err: any): any {
    return {
      error: {
        name: err.name,
        message: err.message,
        ...err,
        ...(err instanceof ApiError ? { errors: err.errors } : {}),
      },
    };
  }

  private spinner: FaceSpinner | undefined;

  protected startSpinner(action: string): void {
    if (this.jsonEnabled()) {
      return;
    }

    this.spinner?.stop();
    this.spinner = createFaceSpinner(action);
    this.spinner.start();
  }

  protected stopSpinner(message?: string): void {
    this.spinner?.stop(message);
    this.spinner = undefined;
  }

  protected stopSpinnerWithFailure(): void {
    this.spinner?.fail();
    this.spinner = undefined;
  }

  /**
   * Stops the spinner, and plays a face of the brand at the end of its
   * line: `Forking... done [••]`. Use it as the last output of a command.
   */
  protected async stopSpinnerWithFace(
    name: FaceName,
    message?: string,
  ): Promise<void> {
    const spinner = this.spinner;
    this.spinner = undefined;
    await spinner?.stopWithFace(name, message);
  }

  /**
   * Writes the last message of a command to stdout, and plays a face of
   * the brand at the end of its line. `style` gives the color of the
   * message and of the face together.
   *
   * The face shows only to a person at a terminal. In a pipe or in CI,
   * this function writes the message only. With `--json`, it writes
   * nothing. Use it one time for each command, at most.
   */
  protected async logWithFace(
    message: string,
    name: FaceName,
    style?: (line: string) => string,
  ): Promise<void> {
    if (this.jsonEnabled()) {
      return;
    }

    await playFace(name, { stream: process.stdout, text: message, style });
  }

  protected printTable<T extends Record<string, unknown>>(
    data: T[],
    columns: string[],
  ): void {
    if (this.jsonEnabled()) {
      return;
    }

    const table = TtyTable(
      columns.map((column) => ({ value: column, alias: column })),
      data.map((row) => columns.map((column) => get(row, column))),
    );

    this.log(table.render());
  }

  /**
   * Changes an error that we know into a short message for the user. To do
   * this, call `this.error` with a `code`. For an error that we do not know,
   * do nothing.
   */
  protected explainError(_error: Error): void {}

  protected async catch(
    error: Error & { exitCode?: number | undefined },
  ): Promise<any> {
    // A spinner that still runs must not draw on the text of the error.
    this.stopSpinnerWithFailure();

    // An error that we know gets its short message only. The full error
    // (the request, the response, the stack) is noise for the user then.
    let shown: ShownError = error;
    try {
      this.explainError(error);
    } catch (explained) {
      shown = explained as ShownError;
    }

    // With `--json`, stdout must contain JSON only. Print the error there
    // and tell oclif to print nothing more. The error is thrown in each
    // case: the exit code and the telemetry event come from it.
    if (this.jsonEnabled()) {
      this.logJson(this.toErrorJson(shown));
      shown.skipOclifErrorHandling = true;
      throw shown;
    }

    // oclif prints its own errors, and each error in debug mode (then it
    // adds the stack).
    if ('oclif' in shown || this.config.scopedEnvVarTrue('DEBUG')) {
      throw shown;
    }

    this.logToStderr();

    if (shown instanceof ApiError) {
      // The stack has only lines of our dependencies, thus it shows in
      // debug mode only.
      this.logToStderr(formatApiError(shown));
      this.logToStderr();
      this.logToStderr(
        chalk.dim(
          `To see the stack trace, set ${this.config.scopedEnvVarKey(
            'DEBUG',
          )}=1 and run the command again.`,
        ),
      );
    } else {
      // An error that we do not know is a defect, and the stack tells where
      // it is. The stack starts with the name and the message.
      let current: unknown = shown;
      let prefix = '';

      while (current instanceof Error) {
        this.logToStderr(
          `${prefix}${current.stack ?? `${current.name}: ${current.message}`}`,
        );
        prefix = 'Caused by: ';
        current = (current as ShownError).cause;
      }
    }

    this.logToStderr();
    (shown as ShownError).skipOclifErrorHandling = true;
    throw shown;
  }
}
