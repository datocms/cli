import type { Hook } from '@oclif/core';
import { beginTelemetry } from '../utils/telemetry';

const hook: Hook.Init = async ({ id }) => {
  await beginTelemetry(id);
};

export default hook;
