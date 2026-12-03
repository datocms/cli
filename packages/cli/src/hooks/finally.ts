import type { Hook } from '@oclif/core';
import { recordCommandRun } from '../utils/telemetry';

const hook: Hook.Finally = async ({ config, id, argv, Command, error }) => {
  await recordCommandRun({ config, id, argv, Command, error });
};

export default hook;
