import { faces, facesEnabled, oclif } from '@datocms/cli-utils';

/**
 * The help of the CLI. It is the help of oclif, with one change: the main
 * help (`datocms`, `datocms --help`, `datocms help`) ends its first line
 * with the face of the brand, as a hero of the website does.
 *
 * The face is static here. An animation makes the user wait, and the help
 * is the output that a user asks for most frequently.
 */
export default class Help extends oclif.Help {
  formatRoot(): string {
    const root = super.formatRoot();

    // The help goes to stdout. A pipe, a CI job and the README get the
    // text of oclif, with no face.
    if (this.opts.stripAnsi || !facesEnabled(process.stdout)) {
      return root;
    }

    const [first = '', ...rest] = root.split('\n');

    return [`${first} ${faces.wink.face}`, ...rest].join('\n');
  }
}
