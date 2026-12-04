# CHTF Exhibitors & Product Gallery + Remote MCP Server

Interactive catalog + Remote MCP Server (Streamable HTTP JSON-RPC 2.0) for **1,915 exhibitors** & **5,850 products** (**8,574 product image URLs**) from China Hi-Tech Fair (`e.chtf.com`), with Thai / English / Chinese support and full contact info (CN mobile/WeChat, Email, Tel, Website, Address).

- **Live Gallery (GitHub Pages):** https://mozzquito.github.io/chtf-exhibitors-gallery/
- **Remote MCP Endpoint (after Vercel deploy):** `https://<your-vercel-domain>/mcp` (or `/api/mcp`)

## 1-Click Deploy Remote MCP to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/mozzquito/chtf-exhibitors-gallery)

Or via CLI:
```bash
vercel login
vercel --prod
```

## Connect Claude to Remote MCP

### Claude Code
```bash
claude mcp add --transport http chtf-exhibitors https://<your-vercel-domain>/mcp
```

### Claude.ai / Claude Desktop (Custom Connector)
Add Remote MCP URL: `https://<your-vercel-domain>/mcp`

## MCP Tools (5)
1. `chtf_list_categories` — All 24 categories (TH/CN + counts)
2. `chtf_search_companies` — Search 1,915 companies (TH/EN/CN) with category, WeChat/mobile, email & product filters
3. `chtf_get_company` — Full company profile, contacts, and all products + image URLs
4. `chtf_search_products` — Search 5,850 products (TH/EN/CN) with image URLs and supplier contacts
5. `chtf_export_shortlist` — Markdown outreach table with contacts
