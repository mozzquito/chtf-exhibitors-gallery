// CHTF Exhibitors Remote MCP Server (Streamable HTTP, JSON-RPC 2.0, zero external dependencies)
// Works on Vercel Serverless Functions (/api/mcp and /mcp) with Claude.ai, Claude Desktop, and Claude Code.

const fs = require("fs");
const path = require("path");

const FALLBACK_DATA_URL =
  "https://mozzquito.github.io/chtf-exhibitors-gallery/chtf_data.js";

let _statePromise = null;

async function loadState() {
  if (_statePromise) return _statePromise;
  _statePromise = (async () => {
    let raw = null;
    const candidates = [
      path.join(process.cwd(), "chtf_data.js"),
      path.join(__dirname, "..", "chtf_data.js"),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        raw = fs.readFileSync(p, "utf8");
        break;
      }
    }
    if (!raw) {
      const resp = await fetch(FALLBACK_DATA_URL);
      if (!resp.ok) {
        throw new Error(`Failed to fetch chtf_data.js: HTTP ${resp.status}`);
      }
      raw = await resp.text();
    }

    let trimmed = raw.trim();
    const prefix = "window.CHTF_DATA = ";
    if (trimmed.startsWith(prefix)) trimmed = trimmed.slice(prefix.length);
    if (trimmed.endsWith(";")) trimmed = trimmed.slice(0, -1);
    const data = JSON.parse(trimmed);

    const catMap = {};
    for (const c of data.categories || []) {
      catMap[c.cn] = c.th;
    }

    const companies = data.companies || [];
    const byId = new Map();
    const allProducts = [];
    const prodCountByCat = {};

    for (const co of companies) {
      byId.set(co.id, co);
      const c = co.c || {};
      const prods = co.prods || [];
      for (const catCn of co.cats || []) {
        prodCountByCat[catCn] = (prodCountByCat[catCn] || 0) + prods.length;
      }

      co._hay = [
        co.cn || "",
        co.en || "",
        co.tp_th || "",
        co.tp || "",
        co.p_th || "",
        co.p_en || "",
        co.p_cn || "",
        co.booth || "",
        c.n || "",
        c.pt || "",
        c.p || "",
        c.m || "",
        c.wx || "",
        c.e || "",
        c.t || "",
        c.w || "",
        c.ac || "",
        ...(co.cats || []).map((x) => `${catMap[x] || x} ${x}`),
        ...prods.map((p) => `${p.nt || ""} ${p.n || ""}`),
      ]
        .join(" ")
        .toLowerCase();

      for (const p of prods) {
        allProducts.push({
          p,
          co,
          _hay: [
            p.nt || "",
            p.n || "",
            p.ne || "",
            p.s || "",
            p.d || "",
            co.cn || "",
            co.en || "",
            co.booth || "",
            ...(co.cats || []).map((x) => `${catMap[x] || x} ${x}`),
          ]
            .join(" ")
            .toLowerCase(),
        });
      }
    }

    return { data, catMap, companies, byId, products: allProducts, prodCountByCat };
  })();
  return _statePromise;
}

class ToolError extends Error {}

function matchesCategory(co, category, catMap) {
  if (!category) return true;
  const q = String(category).trim().toLowerCase();
  for (const cn of co.cats || []) {
    const th = catMap[cn] || "";
    if (cn.toLowerCase().includes(q) || th.toLowerCase().includes(q)) return true;
  }
  return false;
}

function matchesQuery(hay, query) {
  if (!query) return true;
  const tokens = String(query)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return tokens.every((t) => hay.includes(t));
}

function formatContact(co) {
  const c = co.c || {};
  const out = {};
  if (c.n) out.contact_name = c.n;
  if (c.pt || c.p) {
    out.position_th = c.pt || "";
    out.position_cn = c.p || "";
  }
  if (c.wx) out.wechat_id = c.wx;
  if (c.m) out.mobile_wechat_cn = c.m;
  if (c.e) out.email = c.e;
  if (c.t) out.tel = c.t;
  if (c.qq) out.qq = c.qq;
  if (c.w) out.website = c.w;
  if (c.so && c.so.length) out.socials = c.so;
  if (c.ac) out.address_cn = c.ac;
  if (c.ae) out.address_en = c.ae;
  return out;
}

function companySummary(co, catMap) {
  const prods = co.prods || [];
  const sampleImgs = [];
  for (const p of prods) {
    const imgs = p.imgs || [];
    if (imgs.length) {
      sampleImgs.push({ product_th: p.nt || p.n || "", image_url: imgs[0] });
    }
    if (sampleImgs.length >= 3) break;
  }
  return {
    id: co.id,
    company_cn: co.cn || "",
    company_en: co.en || "",
    categories_th: (co.cats || []).map((x) => catMap[x] || x),
    categories_cn: co.cats || [],
    booth: co.booth || "",
    main_products_th: co.tp_th || co.tp || "",
    main_products_cn: co.tp || "",
    profile_th: (co.p_th || co.p_en || co.p_cn || "").slice(0, 360),
    contact: formatContact(co),
    product_count: prods.length,
    sample_product_images: sampleImgs,
    chtf_url: `https://e.chtf.com/#/exhorDetails/${co.id}`,
  };
}

const TOOLS = [
  {
    name: "chtf_list_categories",
    description:
      "List all 24 official CHTF (China Hi-Tech Fair) exhibitor categories with Thai and Chinese names, company counts, and product counts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "chtf_search_companies",
    description:
      "Search and filter the 1,915 CHTF exhibitors using Thai, English, or Chinese keywords (e.g. 'หุ่นยนต์', 'drone', 'battery', '半导体'). Supports filtering by category, CN mobile/WeChat availability, email, and product presence.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search keywords in Thai, English, or Chinese (space-separated AND tokens).",
        },
        category: {
          type: "string",
          description: "Filter by category name (partial match in Thai or Chinese).",
        },
        has_wechat_mobile: {
          type: "boolean",
          description: "Only return companies with a CN 11-digit mobile number (WeChat-searchable) or WeChat ID.",
          default: false,
        },
        has_email: { type: "boolean", default: false },
        has_products: { type: "boolean", default: false },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 15 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chtf_get_company",
    description:
      "Get full details for a single CHTF exhibitor (by numeric id or company name): Thai/EN/CN profile, complete contacts (WeChat/CN mobile, email, tel, contact person + position, website, address), and all products with image URLs.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Numeric serveCatalogueId of the company." },
        name: { type: "string", description: "Partial or full company name in Chinese or English." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chtf_search_products",
    description:
      "Search across all 5,850 CHTF products in Thai, English, or Chinese. Returns product names, specs, descriptions, image URLs (8,574 total), and supplier contact info.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Product search keywords in Thai, English, or Chinese." },
        category: { type: "string", description: "Optional category filter (Thai or Chinese partial match)." },
        has_image: { type: "boolean", default: false },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chtf_export_shortlist",
    description:
      "Generate a clean Markdown outreach table of matching CHTF suppliers with booth, Thai business summary, contact person, WeChat/CN mobile, email, and website.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        category: { type: "string" },
        company_ids: { type: "array", items: { type: "integer" } },
        has_wechat_mobile: { type: "boolean", default: false },
        has_email: { type: "boolean", default: false },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
  },
];

async function runTool(name, args = {}) {
  const st = await loadState();
  const { catMap, companies, byId, products, prodCountByCat, data } = st;

  if (name === "chtf_list_categories") {
    const rows = (data.categories || []).map((c, i) => ({
      rank: i + 1,
      category_th: c.th,
      category_cn: c.cn,
      company_count: c.count,
      product_count: prodCountByCat[c.cn] || 0,
    }));
    return JSON.stringify(
      {
        total_unique_companies: data.total_companies,
        total_products: data.total_products,
        categories_count: rows.length,
        categories: rows,
      },
      null,
      2
    );
  }

  if (name === "chtf_search_companies") {
    const query = String(args.query || "").trim();
    const category = String(args.category || "").trim();
    const hasWx = Boolean(args.has_wechat_mobile);
    const hasEmail = Boolean(args.has_email);
    const hasProducts = Boolean(args.has_products);
    const limit = Math.max(1, Math.min(Number(args.limit || 15), 50));
    const offset = Math.max(0, Number(args.offset || 0));

    const matched = companies.filter((co) => {
      const c = co.c || {};
      if (category && !matchesCategory(co, category, catMap)) return false;
      if (hasWx && !(c.m || c.wx)) return false;
      if (hasEmail && !c.e) return false;
      if (hasProducts && !(co.prods && co.prods.length)) return false;
      if (query && !matchesQuery(co._hay, query)) return false;
      return true;
    });

    const page = matched.slice(offset, offset + limit);
    return JSON.stringify(
      {
        total_matched: matched.length,
        offset,
        returned: page.length,
        companies: page.map((co) => companySummary(co, catMap)),
      },
      null,
      2
    );
  }

  if (name === "chtf_get_company") {
    let co = null;
    if (args.id !== undefined && args.id !== null) {
      co = byId.get(Number(args.id));
      if (!co) throw new ToolError(`Company ID ${args.id} not found`);
    } else if (args.name) {
      const q = String(args.name).trim().toLowerCase();
      co = companies.find(
        (x) => (x.cn || "").toLowerCase().includes(q) || (x.en || "").toLowerCase().includes(q)
      );
      if (!co) throw new ToolError(`No company matching '${args.name}'`);
    } else {
      throw new ToolError("Provide either 'id' or 'name'");
    }

    const prods = (co.prods || []).map((p) => ({
      product_id: p.id,
      name_th: p.nt || "",
      name_cn: p.n || "",
      name_en: p.ne || "",
      spec: p.s || "",
      description: p.d || "",
      images: p.imgs || [],
      product_url: p.id ? `https://e.chtf.com/#/exhDetails/${p.id}` : "",
    }));

    return JSON.stringify(
      {
        id: co.id,
        company_cn: co.cn || "",
        company_en: co.en || "",
        categories_th: (co.cats || []).map((x) => catMap[x] || x),
        categories_cn: co.cats || [],
        booth: co.booth || "",
        main_products_th: co.tp_th || "",
        main_products_cn: co.tp || "",
        profile_th: co.p_th || "",
        profile_en: co.p_en || "",
        profile_cn: co.p_cn || "",
        logo_url: co.logo || "",
        company_pic_url: co.pic || "",
        contact: formatContact(co),
        chtf_url: `https://e.chtf.com/#/exhorDetails/${co.id}`,
        product_count: prods.length,
        products: prods,
      },
      null,
      2
    );
  }

  if (name === "chtf_search_products") {
    const query = String(args.query || "").trim();
    const category = String(args.category || "").trim();
    const hasImage = Boolean(args.has_image);
    const limit = Math.max(1, Math.min(Number(args.limit || 20), 50));
    const offset = Math.max(0, Number(args.offset || 0));

    const matched = products.filter((item) => {
      if (category && !matchesCategory(item.co, category, catMap)) return false;
      if (hasImage && !(item.p.imgs && item.p.imgs.length)) return false;
      if (query && !matchesQuery(item._hay, query)) return false;
      return true;
    });

    const page = matched.slice(offset, offset + limit);
    return JSON.stringify(
      {
        total_matched: matched.length,
        offset,
        returned: page.length,
        products: page.map(({ p, co }) => {
          const c = co.c || {};
          return {
            product_id: p.id,
            name_th: p.nt || "",
            name_cn: p.n || "",
            name_en: p.ne || "",
            spec: p.s || "",
            description: p.d || "",
            images: p.imgs || [],
            product_url: p.id ? `https://e.chtf.com/#/exhDetails/${p.id}` : "",
            company_id: co.id,
            company_cn: co.cn || "",
            company_en: co.en || "",
            booth: co.booth || "",
            categories_th: (co.cats || []).map((x) => catMap[x] || x),
            supplier_contact: {
              contact_name: c.n || "",
              mobile_wechat_cn: c.m || "",
              email: c.e || "",
              website: c.w || "",
            },
          };
        }),
      },
      null,
      2
    );
  }

  if (name === "chtf_export_shortlist") {
    const limit = Math.max(1, Math.min(Number(args.limit || 25), 100));
    let selected = [];
    if (Array.isArray(args.company_ids) && args.company_ids.length) {
      selected = args.company_ids
        .map((id) => byId.get(Number(id)))
        .filter(Boolean)
        .slice(0, limit);
    } else {
      const query = String(args.query || "").trim();
      const category = String(args.category || "").trim();
      const hasWx = Boolean(args.has_wechat_mobile);
      const hasEmail = Boolean(args.has_email);
      for (const co of companies) {
        const c = co.c || {};
        if (category && !matchesCategory(co, category, catMap)) continue;
        if (hasWx && !(c.m || c.wx)) continue;
        if (hasEmail && !c.e) continue;
        if (query && !matchesQuery(co._hay, query)) continue;
        selected.push(co);
        if (selected.length >= limit) break;
      }
    }

    if (!selected.length) return "ไม่พบบริษัทที่ตรงตามเงื่อนไขครับ";

    const lines = [
      `### CHTF Supplier Shortlist (${selected.length} บริษัท)`,
      "",
      "| # | บริษัท | บูธ | ทำอะไร (ไทย) | ผู้ติดต่อ | มือถือ/WeChat | Email | เว็บไซต์ |",
      "|---:|---|---|---|---|---|---|---|",
    ];
    selected.forEach((co, idx) => {
      const c = co.c || {};
      const coLabel = `${co.cn || ""}${co.en ? ` (${co.en})` : ""}`.replace(/\|/g, "/");
      const what = (co.tp_th || co.tp || "-").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 90);
      const pos = c.pt || c.p || "";
      const person = `${c.n || "-"}${pos ? ` (${pos})` : ""}`.replace(/\|/g, "/");
      const wx = c.wx || c.m || "-";
      const email = c.e || "-";
      const web = c.w || `https://e.chtf.com/#/exhorDetails/${co.id}`;
      lines.push(`| ${idx + 1} | ${coLabel} | ${co.booth || "-"} | ${what} | ${person} | ${wx} | ${email} | ${web} |`);
    });
    return lines.join("\n");
  }

  throw new ToolError(`Unknown tool: ${name}`);
}

async function handleJsonRpc(msg) {
  if (!msg || typeof msg !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  }
  const { method, id, params = {} } = msg;

  // Notification (no id) -> no JSON-RPC response body
  if (id === undefined || id === null) {
    return null;
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "chtf-exhibitors", version: "1.0.0" },
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const toolName = params.name;
    const toolArgs = params.arguments || {};
    const valid = TOOLS.some((t) => t.name === toolName);
    if (!valid) {
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${toolName}` } };
    }
    try {
      const text = await runTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text }], isError: false },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `${err.name || "Error"}: ${err.message}` }],
          isError: true,
        },
      };
    }
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization"
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, MCP-Protocol-Version");
}

async function readBody(req) {
  if (req.body !== undefined) {
    return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  }
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(raw);
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === "DELETE") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === "GET") {
    const accept = String(req.headers.accept || "");
    if (accept.includes("text/event-stream")) {
      res.statusCode = 405;
      res.setHeader("Allow", "POST, DELETE, OPTIONS");
      res.end("SSE stream not used; use POST JSON-RPC");
      return;
    }
    const st = await loadState();
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify(
        {
          name: "chtf-exhibitors",
          version: "1.0.0",
          protocol: "MCP Streamable HTTP (JSON-RPC 2.0)",
          companies: st.data.total_companies,
          products: st.data.total_products,
          categories: (st.data.categories || []).length,
          tools: TOOLS.map((t) => t.name),
          usage: "POST JSON-RPC 2.0 to this endpoint (or add URL as Remote MCP in Claude)",
        },
        null,
        2
      )
    );
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, POST, DELETE, OPTIONS");
    res.end("Method Not Allowed");
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
    return;
  }

  try {
    if (Array.isArray(body)) {
      const results = (await Promise.all(body.map(handleJsonRpc))).filter(Boolean);
      if (!results.length) {
        res.statusCode = 202;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(results));
      return;
    }

    const result = await handleJsonRpc(body);
    if (result === null) {
      res.statusCode = 202;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(result));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        id: body && body.id ? body.id : null,
        error: { code: -32603, message: String(err.message || err) },
      })
    );
  }
};
