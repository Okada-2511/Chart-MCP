import { assertSafeNetworkConfig, loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const { warning } = assertSafeNetworkConfig(config);
const instance = createApp(config);

if (warning) {
  instance.logger.warn('unsafe_network_config', { warning });
}

const server = instance.app.listen(config.port, config.host, () => {
  const baseUrl = config.publicBaseUrl ?? `http://${config.host}:${config.port}`;
  instance.logger.info('server_started', {
    host: config.host,
    port: config.port,
    mcpEndpoint: `${baseUrl}/mcp`,
    healthEndpoint: `${baseUrl}/health`,
    authEnabled: Boolean(config.mcpApiKey),
    renderConcurrency: config.renderConcurrency,
  });
});

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  instance.logger.info('server_shutting_down', { signal });
  server.close(async () => {
    await instance.close();
    process.exit(0);
  });
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
