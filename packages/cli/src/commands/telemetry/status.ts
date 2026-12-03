import { BaseCommand } from '@datocms/cli-utils';
import {
  TELEMETRY_DOCS_URL,
  environmentOptOut,
  readTelemetryState,
} from '../../utils/telemetry';

export default class Status extends BaseCommand {
  static description = 'Show if the CLI sends anonymous usage data';

  static examples = ['<%= config.bin %> telemetry:status'];

  async run(): Promise<{ enabled: boolean; reason: string | null }> {
    const state = await readTelemetryState();
    const optOut = environmentOptOut();

    const reason =
      optOut ??
      (state && !state.enabled ? '"datocms telemetry:disable" was run' : null);

    const enabled = reason === null;

    this.log(
      enabled
        ? 'Telemetry is enabled. To turn it off, run "datocms telemetry:disable".'
        : `Telemetry is disabled, because ${reason}.`,
    );
    this.log(`Details on what the CLI collects: ${TELEMETRY_DOCS_URL}`);

    return { enabled, reason };
  }
}
