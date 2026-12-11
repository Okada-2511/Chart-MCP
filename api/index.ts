import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const config = loadConfig();
const instance = createApp(config, { useWorkerPool: false });

export default instance.app;
