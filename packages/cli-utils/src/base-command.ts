import { Command } from '@oclif/core';
import { get } from 'lodash';
import { serializeError } from 'serialize-error';
import TtyTable from 'tty-table';
import {
  type FaceName,
  type FaceSpinner,
  createFaceSpinner,
  playFace,
} from './faces';

export abstract class BaseCommand extends Command {
  static flags = {};
  static baseFlags = {};

  static enableJsonFlag = true;

  protected toErrorJson(err: any): any {
    return { error: { message: err.message, ...err } };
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
   * Plays a face of the brand at the end of a command, for a person at a
   * terminal. With `--json`, in a pipe or in CI, this function does
   * nothing. Use it one time for each command, at most.
   */
  protected async playFace(name: FaceName): Promise<void> {
    if (this.jsonEnabled()) {
      return;
    }

    await playFace(name);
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

  protected catch(
    error: Error & { exitCode?: number | undefined },
  ): Promise<any> {
    // A spinner that still runs must not draw on the text of the error.
    this.stopSpinnerWithFailure();

    const serialized = serializeError(error);

    if (!('oclif' in serialized)) {
      console.log();
      console.dir(serialized, { depth: null, colors: true });
      console.log();
    }

    throw error;
  }
}
