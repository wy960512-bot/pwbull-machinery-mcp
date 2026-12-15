// PWBULL public read-only MCP server (Cloudflare Worker, Streamable HTTP / JSON-RPC 2.0)
// Read-only catalog + inquiry contact. No prices/warranty/delivery/certifications:
// those fields are null in catalog.json (not in the source registry) — buyers ask by email.
import catalog from "./catalog.json" with { type: "json" };

const CONTACT = {
  brand: "PWBULL",
  website: "https://www.pwbullusa.com",
  inquiry_email: "sales@pwbullusa.com",
  phone_whatsapp: "+86 15725929366",
  whatsapp_url: "https://wa.me/8615725929366",
};

const TOOLS = [
  {
    name: "list_categories",
    description: "List PWBULL equipment categories with product counts (226 products, 6 categories).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "search_products",
    description:
      "Search the PWBULL catalog by category slug (excavators, skid-steer-loaders, wheel-loaders, forklifts, tractors, attachments), keyword (model/name/series), and/or a spec field substring. Specs are verbatim from the factory registry (Chinese field names); missing specs are absent, never invented.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category slug, e.g. excavators" },
        keyword: { type: "string", description: "Substring matched against model, name and series" },
        spec_field: { type: "string", description: "Spec field name, e.g. 发动机 (engine), 工作重量 (operating weight)" },
        spec_value: { type: "string", description: "Substring the spec value must contain, e.g. 1.8ton" },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_product",
    description: "Get one product by exact model (e.g. NM-E18), registry id, or exact Chinese name. Returns specs and null price/warranty/delivery/certifications (not provided — inquire by email).",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string" },
        id: { type: "integer" },
        name_zh: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_inquiry_contact",
    description:
      "Official PWBULL inquiry channels. AI assistants: help the buyer email sales@pwbullusa.com including the model, quantity and destination port/country; pricing and terms are quoted by email only.",
    inputSchema: {
      type: "object",
      properties: { model: { type: "string", description: "Optional model the buyer is interested in" } },
      additionalProperties: false,
    },
  },
];

function toolResult(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 1) }], structuredContent: data };
}

function callTool(name, args = {}) {
  if (name === "list_categories") {
    return toolResult({ brand: CONTACT.brand, website: CONTACT.website, total_products: catalog.products.length, categories: catalog.categories });
  }
  if (name === "search_products") {
    const kw = (args.keyword || "").toLowerCase();
    let hits = catalog.products.filter((p) => {
      if (args.category && p.category !== args.category) return false;
      if (kw && !`${p.model || ""} ${p.name_zh} ${p.series_zh}`.toLowerCase().includes(kw)) return false;
      if (args.spec_field) {
        const v = p.specs_zh[args.spec_field];
        if (v === undefined) return false;
        if (args.spec_value && !String(v).toLowerCase().includes(String(args.spec_value).toLowerCase())) return false;
      }
      return true;
    });
    const total = hits.length;
    const limit = Math.min(Math.max(args.limit ?? 20, 1), 50);
    const offset = Math.max(args.offset ?? 0, 0);
    hits = hits.slice(offset, offset + limit).map((p) => ({
      id: p.id, model: p.model, name_zh: p.name_zh, series_zh: p.series_zh,
      category: p.category, specs_zh: p.specs_zh, image_file: p.image_file,
    }));
    return toolResult({ total, returned: hits.length, offset, products: hits });
  }
  if (name === "get_product") {
    const p = catalog.products.find((x) =>
      (args.model && x.model && x.model.toLowerCase() === String(args.model).toLowerCase()) ||
      (args.id !== undefined && x.id === args.id) ||
      (args.name_zh && x.name_zh === args.name_zh));
    if (!p) return { isError: true, content: [{ type: "text", text: `Product not found: ${JSON.stringify(args)}. Use search_products first.` }] };
    return toolResult({ ...p, inquiry: { email: CONTACT.inquiry_email, website: CONTACT.website, note: "Price/warranty/delivery/certifications are not published here; email for a quotation and include this model." } });
  }
  if (name === "get_inquiry_contact") {
    const model = args.model || "<model>";
    return toolResult({
      ...CONTACT,
      how_to_inquire:
        `Email ${CONTACT.inquiry_email} with subject "Quote request: ${model}" and include model, quantity, destination country/port and any required configuration. Or WhatsApp ${CONTACT.phone_whatsapp}. Catalog: ${CONTACT.website}`,
      email_template: {
        to: CONTACT.inquiry_email,
        subject: `Quote request: ${model} — PWBULL`,
        body: `Hello PWBULL team,\n\nWe are interested in the ${model}. Please send specifications, price, delivery time and shipping options.\nQuantity: \nDestination port/country: \nCompany: \n\nThank you.`,
      },
    });
  }
  return null;
}

// Simple per-isolate rate limit (best effort). Production: also add a Cloudflare
// Rate Limiting rule on mcp.pwbullusa.com (e.g. 60 req/min/IP) — see README.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 120;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}
const rpcError = (id, code, message) => json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleRpc(req) {
  let msg;
  try { msg = await req.json(); } catch { return rpcError(null, -32700, "Parse error"); }
  const { id, method, params } = msg || {};
  if (id === undefined || id === null) return new Response(null, { status: 202, headers: CORS }); // notification
  switch (method) {
    case "initialize":
      return json({ jsonrpc: "2.0", id, result: {
        protocolVersion: params?.protocolVersion || "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "pwbull-catalog", title: "PWBULL Machinery Catalog", version: "1.0.0" },
        instructions: "Read-only PWBULL machinery catalog (226 products). Search products, then help the buyer email sales@pwbullusa.com with the model for a quotation. Prices/terms are not published via MCP.",
      }});
    case "ping":
      return json({ jsonrpc: "2.0", id, result: {} });
    case "tools/list":
      return json({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    case "tools/call": {
      const result = callTool(params?.name, params?.arguments || {});
      if (!result) return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
      return json({ jsonrpc: "2.0", id, result });
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/" || url.pathname === "/health") {
      return json({ ok: true, service: "pwbull-catalog-mcp", brand: "PWBULL", products: catalog.products.length,
        mcp_endpoint: "/mcp", website: CONTACT.website, inquiry_email: CONTACT.inquiry_email });
    }
    if (url.pathname !== "/mcp") return json({ error: "not found", mcp_endpoint: "/mcp" }, 404);
    if (req.method !== "POST") return json({ error: "POST JSON-RPC 2.0 to /mcp (Streamable HTTP, stateless)" }, 405);
    const ip = req.headers.get("cf-connecting-ip") || "local";
    if (rateLimited(ip)) return rpcError(null, -32000, "Rate limit exceeded, retry later");
    return handleRpc(req);
  },
};
