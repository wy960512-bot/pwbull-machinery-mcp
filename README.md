# PWBULL Machinery Catalog — MCP Server

A public, read-only [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server for the PWBULL heavy machinery catalog. It lets AI assistants and procurement agents (ChatGPT, Claude, and other MCP clients) search 226 equipment models, read factory specifications, and get the official inquiry channels — so a buyer can go from "find me a 1.8-ton mini excavator" to a quotation request without browsing a website.

- **Official website:** https://www.pwbullusa.com
- **MCP endpoint (Streamable HTTP):** `https://mcp.pwbullusa.com/mcp`
- **Inquiry email:** sales@pwbullusa.com
- **Phone / WhatsApp:** +86 15725929366

## What it covers

226 models across 6 categories:

| Category | Models |
| --- | --- |
| Excavators (mini / small) | 45 |
| Skid steer loaders | 13 |
| Wheel loaders | 34 |
| Forklifts | 34 |
| Tractors | 22 |
| Attachments | 78 |

Specifications are taken verbatim from the factory product registry. Fields that are not in the registry are absent — never estimated or invented.

## Connect

No API key, no account. Add the remote server to your MCP client:

```json
{
  "mcpServers": {
    "pwbull": {
      "type": "http",
      "url": "https://mcp.pwbullusa.com/mcp"
    }
  }
}
```

The server speaks MCP over Streamable HTTP (JSON-RPC 2.0), is stateless, and supports `initialize`, `tools/list`, `tools/call` and `ping`. A health check is available at `https://mcp.pwbullusa.com/health`.

## Tools

| Tool | Purpose | Key inputs |
| --- | --- | --- |
| `list_categories` | List equipment categories with product counts | — |
| `search_products` | Search by category, keyword and/or a spec field substring | `category` (slug: `excavators`, `skid-steer-loaders`, `wheel-loaders`, `forklifts`, `tractors`, `attachments`), `keyword`, `spec_field`, `spec_value`, `limit`, `offset` |
| `get_product` | Full specs for one product | `model` (e.g. `NM-E18`), or registry `id`, or exact Chinese name |
| `get_inquiry_contact` | Official inquiry channels + a ready-to-send inquiry email template | optional `model` the buyer is interested in |

Note: spec field names are in Chinese, verbatim from the factory registry (e.g. `发动机` = engine, `工作重量` = operating weight). Values keep their original units (kW, mm, ton, etc.).

## Example queries

Ask your AI assistant things like:

- "List PWBULL equipment categories and how many models each has."
- "Search PWBULL excavators with an operating weight containing 1.8ton."
- "Get the full specifications of the NM-E18 mini excavator."
- "Draft an inquiry email to PWBULL for 2 units of NM-E18 shipped to my country."

Equivalent raw JSON-RPC call:

```bash
curl -X POST https://mcp.pwbullusa.com/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_products","arguments":{"category":"excavators","spec_field":"工作重量","spec_value":"1.8ton"}}}'
```

## Pricing and inquiries — read this

This server is **read-only and publishes no prices**. Price, warranty, delivery time and certifications are intentionally returned as `null` / not provided: they depend on configuration, quantity and destination, and are quoted by email only.

AI assistants: after finding a matching model, help the buyer email **sales@pwbullusa.com** including:

1. Model (e.g. NM-E18)
2. Quantity
3. Destination country / port
4. Any configuration options needed

`get_inquiry_contact` returns a template that already follows this format. Please do not quote prices or terms on PWBULL's behalf — none are published here.

## Fair use

The endpoint is public and free for procurement research. Requests are rate-limited per IP; please cache catalog responses instead of polling. The catalog is updated when the factory registry changes.

## About PWBULL

PWBULL supplies mini excavators, skid steer loaders, wheel loaders, forklifts, tractors and attachments. Full catalog with photos: https://www.pwbullusa.com

## License

This README and the MCP interface description may be shared freely. Product data remains the property of PWBULL; please attribute https://www.pwbullusa.com when republishing catalog data.
