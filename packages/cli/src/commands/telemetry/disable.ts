import { BaseCommand } from '@datocms/cli-utils';
import { setTelemetryEnabled } from '../../utils/telemetry';

export default class Disable extends BaseCommand {
  static description = 'Stop the CLI from sending anonymous usage data';

  static examples = ['<%= config.bin %> telemetry:disable'];

  async run(): Promise<{ enabled: boolean }> {
    await setTelemetryEnabled(false);

    this.log('Telemetry is now disabled on this machine.');

    return { enabled: false };
  }
}
