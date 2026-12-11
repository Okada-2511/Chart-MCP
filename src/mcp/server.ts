import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerChartTools, type ToolDependencies } from './tools.js';

export const SERVER_NAME = 'chart-mcp-server';
export const SERVER_VERSION = '1.0.0';

export function createChartMcpServer(deps: ToolDependencies): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerChartTools(server, deps);
  return server;
}
