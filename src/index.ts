#!/usr/bin/env node
/**
 * Civitai MCP Server v2.0
 *
 * A Model Context Protocol server for searching, browsing, and
 * getting details about AI models from Civitai.
 *
 * Tools:
 *   1. civitai_search_models  — Search & browse models (unified)
 *   2. civitai_get_model      — Get model details by ID
 *   3. civitai_get_model_version — Get version details by ID
 *   4. civitai_browse_tags    — Browse available tags
 *   5. civitai_get_download_info — Get download commands for ComfyUI
 *   6. civitai_get_model_images — Get example images with prompts
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import {
    CIVITAI_API_KEY,
    CHARACTER_LIMIT,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    ModelType,
    ModelSort,
    TimePeriod,
} from "./constants.js";

import {
    civitaiRequest,
    handleApiError,
    sanitizeQuery,
} from "./services/api.js";

import {
    formatModelSummary,
    formatModelDetail,
    formatVersionDetail,
    formatDownloadInfo,
    formatImageInfo,
} from "./formatters.js";

import type {
    CivitaiModel,
    CivitaiModelsResponse,
    CivitaiModelVersion,
    CivitaiTagsResponse,
} from "./types.js";

// ─── Server Instance ─────────────────────────────────────────────

const server = new McpServer({
    name: "civitai-mcp-server",
    version: "2.0.0",
});

// Shared MCP annotations for read-only API tools
const READ_ONLY_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
} as const;

// ═════════════════════════════════════════════════════════════════
// TOOL 1: Search Models (unified search + browse)
// ═════════════════════════════════════════════════════════════════

const SearchModelsSchema = z.object({
    query: z.string().max(200).optional()
        .describe("Search keywords. Optional if username or tag is provided. Model names with '|' are auto-sanitized."),
    username: z.string().optional()
        .describe("Filter by creator username. MOST RELIABLE search method — use this when text search fails."),
    type: z.nativeEnum(ModelType).optional()
        .describe("Model type: Checkpoint, LORA, LoCon (LyCORIS), TextualInversion, Hypernetwork, Controlnet, Poses."),
    baseModel: z.string().optional()
        .describe("Base model filter (e.g. 'SDXL 1.0', 'Illustrious', 'Pony', 'SD 1.5', 'Flux.1 D')."),
    tag: z.string().optional()
        .describe("Tag filter (e.g. 'anime', 'realistic', 'landscape')."),
    sort: z.nativeEnum(ModelSort).default(ModelSort.HighestRated)
        .describe("Sort: 'Highest Rated', 'Most Downloaded', 'Newest'."),
    period: z.nativeEnum(TimePeriod).default(TimePeriod.AllTime)
        .describe("Time period: AllTime, Year, Month, Week, Day. Use 'Week' for trending."),
    limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
        .describe("Results per page (1-100, default 10)."),
    page: z.number().int().min(1).default(1)
        .describe("Page number."),
    nsfw: z.boolean().default(false)
        .describe("Include NSFW models."),
}).strict();

server.registerTool(
    "civitai_search_models",
    {
        title: "Search Civitai Models",
        description: `Search and browse AI models on Civitai.

⚠️ CRITICAL: The Civitai REST API text search is weaker than the website.
- Model names with '|' (e.g. "shu | artist style") are NOT indexed by API text search.
- When text search fails, use 'username' (creator name) — it's the MOST RELIABLE method.
- If you know the model ID from a URL, use civitai_get_model instead.

SEARCH STRATEGY (reliability order):
1. By 'username' (creator name) — always works
2. By 'query' with a single unique keyword
3. By model ID via civitai_get_model
4. By 'tag' filter

TIPS:
- LyCORIS models: try type 'LoCon' or omit type filter entirely
- For trending/popular: set sort='Most Downloaded', period='Week'
- For new releases: set sort='Newest'`,
        inputSchema: SearchModelsSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            if (!params.query && !params.username && !params.tag) {
                return {
                    content: [{
                        type: "text" as const,
                        text: "Please provide at least one of: query, username, or tag.",
                    }],
                };
            }

            // Build API params
            const sanitized = params.query ? sanitizeQuery(params.query) : undefined;
            const apiParams: Record<string, unknown> = {
                limit: params.limit,
                page: params.page,
                sort: params.sort,
                period: params.period,
                nsfw: params.nsfw,
            };
            if (sanitized) apiParams.query = sanitized;
            if (params.type) apiParams.types = params.type;
            if (params.tag) apiParams.tag = params.tag;
            if (params.username) apiParams.username = params.username;
            if (params.baseModel) apiParams.baseModel = params.baseModel;

            let data = await civitaiRequest<CivitaiModelsResponse>("models", apiParams);

            // ── Progressive fallback when query search fails ──
            let fallback = "";
            if ((!data.items || data.items.length === 0) && sanitized) {
                const words = sanitized.split(" ").filter((w) => w.length > 0);

                // Fallback 1: first word only
                if (words.length >= 2) {
                    const fw = words[0];
                    data = await civitaiRequest<CivitaiModelsResponse>("models", { ...apiParams, query: fw });
                    if (data.items?.length) fallback = `"${sanitized}" → fallback to "${fw}"`;
                }

                // Fallback 2: first two words
                if (!data.items?.length && words.length >= 3) {
                    const tw = words.slice(0, 2).join(" ");
                    data = await civitaiRequest<CivitaiModelsResponse>("models", { ...apiParams, query: tw });
                    if (data.items?.length) fallback = `"${sanitized}" → fallback to "${tw}"`;
                }

                // Fallback 3: drop type filter
                if (!data.items?.length && params.type) {
                    const noType: Record<string, unknown> = { ...apiParams, query: sanitized };
                    delete noType.types;
                    data = await civitaiRequest<CivitaiModelsResponse>("models", noType);
                    if (data.items?.length) fallback = `Removed type="${params.type}" filter`;
                }
            }

            // No results after all fallbacks
            if (!data.items || data.items.length === 0) {
                const filters = [
                    params.query ? `query="${params.query}"` : "",
                    params.type ? `type=${params.type}` : "",
                    params.username ? `username=${params.username}` : "",
                    params.baseModel ? `baseModel=${params.baseModel}` : "",
                ].filter(Boolean).join(", ");

                return {
                    content: [{
                        type: "text" as const,
                        text: `No models found (${filters}).\n\nTips:\n- Use 'username' to search by creator (most reliable)\n- Use a single keyword instead of the full model name\n- Remove the type filter\n- Use civitai_get_model if you know the model ID`,
                    }],
                };
            }

            // Format results
            const label = params.query
                ? `"${params.query}"`
                : params.username
                    ? `@${params.username}`
                    : `${params.sort} (${params.period})`;

            const lines: string[] = [];
            if (fallback) lines.push(`> ⚠️ ${fallback}`, "");

            lines.push(
                `# Civitai: ${label}`,
                "",
                `**Found**: ${data.metadata.totalItems ?? "many"} | **Page**: ${data.metadata.currentPage}/${data.metadata.totalPages ?? "?"} | **Showing**: ${data.items.length}`,
                "",
            );

            for (let i = 0; i < data.items.length; i++) {
                lines.push(formatModelSummary(data.items[i], i));
            }

            if (data.metadata.totalPages && data.metadata.currentPage < data.metadata.totalPages) {
                lines.push(`\n*Next: page=${data.metadata.currentPage + 1}*`);
            }

            let text = lines.join("\n");
            if (text.length > CHARACTER_LIMIT) {
                text = text.slice(0, CHARACTER_LIMIT) + "\n\n...(truncated)";
            }

            return { content: [{ type: "text" as const, text }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// TOOL 2: Get Model Details
// ═════════════════════════════════════════════════════════════════

const GetModelSchema = z.object({
    model_id: z.number().int().positive()
        .describe("Civitai model ID (from URL: civitai.com/models/{id})."),
}).strict();

server.registerTool(
    "civitai_get_model",
    {
        title: "Get Model Details",
        description: `Get detailed info about a model by its ID.
Returns: description, all versions, trigger words, base models, files, images, prompts.
Use this when you know the model ID from a Civitai URL.`,
        inputSchema: GetModelSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            const model = await civitaiRequest<CivitaiModel>(`models/${params.model_id}`);
            return { content: [{ type: "text" as const, text: formatModelDetail(model) }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// TOOL 3: Get Model Version
// ═════════════════════════════════════════════════════════════════

const GetVersionSchema = z.object({
    version_id: z.number().int().positive()
        .describe("Civitai model version ID."),
}).strict();

server.registerTool(
    "civitai_get_model_version",
    {
        title: "Get Version Details",
        description: `Get details about a specific model version by its version ID.
Returns: download URLs, trigger words, base model, files, and example images.`,
        inputSchema: GetVersionSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            const version = await civitaiRequest<CivitaiModelVersion & { model?: { name: string; type: string } }>(
                `model-versions/${params.version_id}`,
            );
            return { content: [{ type: "text" as const, text: formatVersionDetail(version) }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// TOOL 4: Browse Tags
// ═════════════════════════════════════════════════════════════════

const BrowseTagsSchema = z.object({
    query: z.string().optional()
        .describe("Filter tags by name."),
    limit: z.number().int().min(1).max(100).default(20)
        .describe("Tags per page (default: 20)."),
    page: z.number().int().min(1).default(1)
        .describe("Page number."),
}).strict();

server.registerTool(
    "civitai_browse_tags",
    {
        title: "Browse Tags",
        description: `Browse available tags on Civitai.
Useful for discovering model categories and filtering searches by tag.`,
        inputSchema: BrowseTagsSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            const apiParams: Record<string, unknown> = {
                limit: params.limit,
                page: params.page,
            };
            if (params.query) apiParams.query = params.query;

            const data = await civitaiRequest<CivitaiTagsResponse>("tags", apiParams);

            if (!data.items?.length) {
                return {
                    content: [{
                        type: "text" as const,
                        text: `No tags found${params.query ? ` matching "${params.query}"` : ""}.`,
                    }],
                };
            }

            const lines: string[] = [
                `# Civitai Tags${params.query ? ` matching "${params.query}"` : ""}`,
                "",
                "| Tag | Model Count |",
                "|-----|------------|",
            ];

            for (const tag of data.items) {
                lines.push(`| ${tag.name} | ${tag.modelCount.toLocaleString()} |`);
            }

            lines.push("", `*Page ${data.metadata.currentPage}/${data.metadata.totalPages}*`);

            return { content: [{ type: "text" as const, text: lines.join("\n") }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// TOOL 5: Get Download Info
// ═════════════════════════════════════════════════════════════════

const DownloadInfoSchema = z.object({
    model_id: z.number().int().positive()
        .describe("Model ID."),
    version_id: z.number().int().positive().optional()
        .describe("Specific version ID (defaults to latest)."),
}).strict();

server.registerTool(
    "civitai_get_download_info",
    {
        title: "Get Download Info",
        description: `Get download URLs and ready-to-use commands for a Civitai model.
Provides PowerShell and curl commands with authentication.
Shows target ComfyUI installation paths.`,
        inputSchema: DownloadInfoSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            const model = await civitaiRequest<CivitaiModel>(`models/${params.model_id}`);

            let version: CivitaiModelVersion;
            if (params.version_id) {
                const found = model.modelVersions.find((v) => v.id === params.version_id);
                if (!found) {
                    return {
                        content: [{
                            type: "text" as const,
                            text: `Version ${params.version_id} not found. Available: ${model.modelVersions.map((v) => `${v.name}(${v.id})`).join(", ")}`,
                        }],
                    };
                }
                version = found;
            } else {
                version = model.modelVersions[0];
            }

            return { content: [{ type: "text" as const, text: formatDownloadInfo(model, version) }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// TOOL 6: Get Model Images
// ═════════════════════════════════════════════════════════════════

const ModelImagesSchema = z.object({
    model_id: z.number().int().positive()
        .describe("Model ID."),
    limit: z.number().int().min(1).max(20).default(5)
        .describe("Max images (default: 5)."),
}).strict();

server.registerTool(
    "civitai_get_model_images",
    {
        title: "Get Model Images",
        description: `Get example images generated with a model.
Returns image URLs with prompts, negative prompts, and generation parameters.`,
        inputSchema: ModelImagesSchema,
        annotations: READ_ONLY_ANNOTATIONS,
    },
    async (params) => {
        try {
            const data = await civitaiRequest<{ items: Array<Record<string, unknown>> }>("images", {
                modelId: params.model_id,
                limit: params.limit,
                sort: "Most Reactions",
            });

            if (!data.items?.length) {
                return {
                    content: [{
                        type: "text" as const,
                        text: `No images found for model ${params.model_id}.`,
                    }],
                };
            }

            return { content: [{ type: "text" as const, text: formatImageInfo(data.items, params.model_id) }] };
        } catch (error) {
            return { content: [{ type: "text" as const, text: handleApiError(error) }] };
        }
    },
);

// ═════════════════════════════════════════════════════════════════
// Server Startup
// ═════════════════════════════════════════════════════════════════

async function main() {
    if (!CIVITAI_API_KEY) {
        console.error("[civitai-mcp] WARNING: CIVITAI_API_KEY not set.");
        console.error("[civitai-mcp] Set via environment variable for full functionality.");
    }

    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("[civitai-mcp] Server running via stdio 🎨");
}

main().catch((error) => {
    console.error("[civitai-mcp] Fatal:", error);
    process.exit(1);
});
