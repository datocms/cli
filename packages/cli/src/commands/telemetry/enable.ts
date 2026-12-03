import { BaseCommand } from '@datocms/cli-utils';
import {
  TELEMETRY_DOCS_URL,
  environmentOptOut,
  setTelemetryEnabled,
} from '../../utils/telemetry';

export default class Enable extends BaseCommand {
  static description = 'Let the CLI send anonymous usage data';

  static examples = ['<%= config.bin %> telemetry:enable'];

  async run(): Promise<{ enabled: boolean }> {
    await setTelemetryEnabled(true);

    const optOut = environmentOptOut();

    if (optOut) {
      this.warn(
        `Your choice is saved, but telemetry stays disabled while ${optOut}.`,
      );
    } else {
      this.log('Telemetry is now enabled on this machine. Thank you!');
    }

    this.log(`Details on what the CLI collects: ${TELEMETRY_DOCS_URL}`);

    return { enabled: !optOut };
  }
}
