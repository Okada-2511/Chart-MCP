# Chart MCP Server (Apache ECharts + Streamable HTTP)

MCP Server tạo biểu đồ tĩnh (**PNG** / **SVG**) dùng **TypeScript / Node.js**, **Apache ECharts SSR**, **@resvg/resvg-js** và giao thức **Stateless Streamable HTTP** (`POST /mcp`).

- **Font tiếng Việt nhất quán trên Windows & Linux/Docker**: Bundle sẵn **Noto Sans** (Regular + Bold, giấy phép SIL OFL 1.1 trong `assets/fonts/OFL.txt`) với `loadSystemFonts: false`.
- **10 loại biểu đồ có schema chặt**: `bar`, `line`, `area`, `combo` (2 trục Y), `pie`, `donut`, `scatter`, `radar`, `heatmap`, `funnel` + tool nâng cao `render_echarts_option`.
- **An toàn & không chặn event loop**: Chạy render trong `worker_threads` pool (có hàng đợi giới hạn & timeout cưỡng bức), giới hạn ngân sách pixel (≤ 16 MP), sanitizer chặn JS code / prototype pollution / SSRF (`image://`, `file://`, `<image>` SVG), bảo vệ DNS rebinding (Host/Origin guard), CORS, rate limit và fail-closed Bearer Auth.

## Cài đặt & Chạy

```bash
npm install
npm run dev          # Chạy dev với tsx watch
# hoặc build production:
npm run build
npm start
```

Kiểm tra trạng thái:
```bash
curl http://127.0.0.1:3000/health
```

## Cấu hình kết nối từ AI Agent (Streamable HTTP)

### Local (Antigravity / Cursor / Claude / MCP Client)
```json
{
  "mcpServers": {
    "chart": {
      "url": "http://127.0.0.1:3000/mcp"
    }
  }
}
```

### Remote (có Bearer API Key)
```json
{
  "mcpServers": {
    "chart": {
      "url": "https://chart-mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_SECRET_API_KEY"
      }
    }
  }
}
```

> **Lưu ý khi chạy sau Reverse Proxy (Nginx / Caddy / Traefik)**:
> - Đặt `PUBLIC_BASE_URL=https://chart-mcp.example.com` để các link ảnh trong `outputMode: "url"` trỏ đúng domain bên ngoài.
> - Khi `HOST=0.0.0.0`, bắt buộc phải đặt `MCP_API_KEY` (server sẽ từ chối khởi động nếu thiếu, trừ khi đặt rõ `ALLOW_UNAUTHENTICATED_REMOTE=true`).
> - Endpoint `GET /charts/:uuid.png` được thiết kế mở theo mô hình *Capability URL* (UUIDv4 128-bit) để trình duyệt / Markdown renderer (`![chart](url)`) tải được ảnh mà không cần gắn header auth.

## Chạy bằng Docker

```bash
docker build -t chart-mcp-server .
docker run -p 3000:3000 \
  -e MCP_API_KEY=your-strong-secret \
  -e PUBLIC_BASE_URL=http://localhost:3000 \
  -e ALLOWED_HOSTS=localhost \
  chart-mcp-server
```

## Giới hạn của ECharts SSR SVG
- Không hỗ trợ WebGL (`echarts-gl`) hay tooltip/zoom tương tác (đầu ra là ảnh tĩnh PNG/SVG).
- `animation` luôn bị tắt (`false`).
- Chế độ `outputMode: "inline"` hoàn toàn stateless và scale ngang tự do; chế độ `outputMode: "url"` mặc định dùng đĩa cục bộ (`LocalDiskChartStore`, tự dọn sau `CHART_TTL_MINUTES`) — nếu scale nhiều replica cần volume dùng chung / sticky routing hoặc triển khai adapter `ChartStore` (S3/R2).

## Kiểm thử

```bash
npm run typecheck
npm test
```
