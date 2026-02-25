/**
 * Markdown formatters for Civitai model data.
 * Centralizes all output formatting logic.
 */

import {
    CIVITAI_WEB_BASE,
    CIVITAI_API_KEY,
    COMFYUI_MODELS_PATH,
    MODEL_TYPE_FOLDERS,
} from "./constants.js";

import { formatFileSize, stripHtml, normalizeTags } from "./services/api.js";
import type { CivitaiModel, CivitaiModelVersion } from "./types.js";

// ─── Model Summary (for search results) ─────────────────────────

export function formatModelSummary(model: CivitaiModel, index?: number): string {
    const tags = normalizeTags(model.tags);
    const v = model.modelVersions?.[0];
    const prefix = index !== undefined ? `### ${index + 1}. ` : "### ";

    const lines: string[] = [
        `${prefix}${model.name} (ID: ${model.id})`,
        `- **Type**: ${model.type} | **Rating**: ⭐ ${model.stats.rating.toFixed(1)} (${model.stats.ratingCount})`,
        `- **Downloads**: ${model.stats.downloadCount.toLocaleString()} | **Favorites**: ${model.stats.favoriteCount.toLocaleString()}`,
        `- **Creator**: ${model.creator.username}`,
    ];

    if (tags.length > 0) {
        lines.push(`- **Tags**: ${tags.slice(0, 8).join(", ")}`);
    }

    if (v) {
        lines.push(`- **Latest**: ${v.name} (Base: ${v.baseModel})`);
        if (v.trainedWords?.length > 0) {
            lines.push(`- **Trigger Words**: \`${v.trainedWords.join("`, `")}\``);
        }
        const pf = v.files.find((f) => f.primary) || v.files[0];
        if (pf) {
            lines.push(`- **File**: ${formatFileSize(pf.sizeKB)} (${pf.metadata.format || "?"})`);
        }
    }

    lines.push(`- **Link**: ${CIVITAI_WEB_BASE}/${model.id}`, "");
    return lines.join("\n");
}

// ─── Model Detail (full info) ────────────────────────────────────

export function formatModelDetail(model: CivitaiModel): string {
    const tags = normalizeTags(model.tags);
    const lines: string[] = [
        `# ${model.name}`,
        "",
        `**Model ID**: ${model.id}`,
        `**Type**: ${model.type}`,
        `**Creator**: ${model.creator.username}`,
        `**Rating**: ⭐ ${model.stats.rating.toFixed(1)} (${model.stats.ratingCount} ratings)`,
        `**Downloads**: ${model.stats.downloadCount.toLocaleString()}`,
        `**Favorites**: ${model.stats.favoriteCount.toLocaleString()}`,
        `**Comments**: ${model.stats.commentCount}`,
        `**NSFW**: ${model.nsfw ? "Yes" : "No"}`,
        `**Commercial Use**: ${model.allowCommercialUse}`,
        `**Link**: ${CIVITAI_WEB_BASE}/${model.id}`,
    ];

    if (tags.length > 0) {
        lines.push(`**Tags**: ${tags.join(", ")}`);
    }

    const desc = stripHtml(model.description);
    if (desc) {
        lines.push("", "## Description", "", desc.slice(0, 1000));
        if (desc.length > 1000) lines.push("...(truncated)");
    }

    lines.push("", "## Versions");

    for (const v of model.modelVersions.slice(0, 5)) {
        lines.push(
            "",
            `### ${v.name} (ID: ${v.id})`,
            `- **Base Model**: ${v.baseModel}`,
            `- **Created**: ${new Date(v.createdAt).toLocaleDateString()}`,
            `- **Downloads**: ${v.stats.downloadCount.toLocaleString()}`,
            `- **Rating**: ⭐ ${v.stats.rating.toFixed(1)}`,
        );

        if (v.trainedWords?.length > 0) {
            lines.push(`- **Trigger Words**: \`${v.trainedWords.join("`, `")}\``);
        }

        for (const f of v.files) {
            lines.push(
                `- **File**: ${f.name} (${formatFileSize(f.sizeKB)}, ${f.metadata.format || "?"}, ${f.metadata.fp || "?"})`,
                `  - Download: \`${f.downloadUrl}\``,
            );
        }

        if (v.images.length > 0) {
            lines.push(`- **Images**: ${v.images.length} available`);
            for (const img of v.images.filter((i) => !i.nsfw).slice(0, 3)) {
                lines.push(`  - ![](${img.url})`);
                if (img.meta) {
                    const meta = img.meta as Record<string, unknown>;
                    if (meta.prompt) {
                        const p = String(meta.prompt).slice(0, 200);
                        lines.push(`    - Prompt: \`${p}${String(meta.prompt).length > 200 ? "..." : ""}\``);
                    }
                }
            }
        }
    }

    if (model.modelVersions.length > 5) {
        lines.push("", `*...and ${model.modelVersions.length - 5} more versions*`);
    }

    return lines.join("\n");
}

// ─── Version Detail ──────────────────────────────────────────────

export function formatVersionDetail(
    version: CivitaiModelVersion & { model?: { name: string; type: string } },
): string {
    const lines: string[] = [
        `# Model Version: ${version.name}`,
        "",
        `**Version ID**: ${version.id}`,
        `**Model ID**: ${version.modelId}`,
    ];

    if (version.model) {
        lines.push(`**Model Name**: ${version.model.name}`);
        lines.push(`**Model Type**: ${version.model.type}`);
    }

    lines.push(
        `**Base Model**: ${version.baseModel}`,
        `**Created**: ${new Date(version.createdAt).toLocaleDateString()}`,
        `**Downloads**: ${version.stats.downloadCount.toLocaleString()}`,
        `**Rating**: ⭐ ${version.stats.rating.toFixed(1)} (${version.stats.ratingCount} ratings)`,
    );

    if (version.trainedWords?.length > 0) {
        lines.push(`**Trigger Words**: \`${version.trainedWords.join("`, `")}\``);
    }

    lines.push("", "## Files");
    for (const f of version.files) {
        lines.push(
            `- **${f.name}**`,
            `  - Size: ${formatFileSize(f.sizeKB)}`,
            `  - Format: ${f.metadata.format || "?"} | Precision: ${f.metadata.fp || "?"}`,
            `  - Download: ${f.downloadUrl}`,
        );
        if (f.hashes?.SHA256) {
            lines.push(`  - SHA256: ${f.hashes.SHA256}`);
        }
    }

    if (version.images.length > 0) {
        lines.push("", "## Example Images");
        for (const img of version.images.filter((i) => !i.nsfw).slice(0, 5)) {
            lines.push(`- ${img.url} (${img.width}x${img.height})`);
            if (img.meta) {
                const meta = img.meta as Record<string, unknown>;
                if (meta.prompt) lines.push(`  - **Prompt**: \`${String(meta.prompt).slice(0, 300)}\``);
                if (meta.negativePrompt) lines.push(`  - **Negative**: \`${String(meta.negativePrompt).slice(0, 200)}\``);
                if (meta.sampler) lines.push(`  - **Sampler**: ${meta.sampler}`);
                if (meta.cfgScale) lines.push(`  - **CFG Scale**: ${meta.cfgScale}`);
                if (meta.steps) lines.push(`  - **Steps**: ${meta.steps}`);
            }
        }
    }

    const desc = stripHtml(version.description);
    if (desc) {
        lines.push("", "## Version Notes", "", desc.slice(0, 500));
    }

    return lines.join("\n");
}

// ─── Download Info ───────────────────────────────────────────────

export function formatDownloadInfo(model: CivitaiModel, version: CivitaiModelVersion): string {
    const typeFolder = MODEL_TYPE_FOLDERS[model.type] || model.type.toLowerCase();
    const basePath = COMFYUI_MODELS_PATH || "<YOUR_COMFYUI_MODELS_PATH>";
    const modelsPath = `${basePath}\\${typeFolder}`;

    const lines: string[] = [
        `# Download: ${model.name} - ${version.name}`,
        "",
        `**Model ID**: ${model.id} | **Version ID**: ${version.id}`,
        `**Type**: ${model.type} | **Base**: ${version.baseModel}`,
        "",
    ];

    if (version.trainedWords?.length > 0) {
        lines.push("## Trigger Words", `\`${version.trainedWords.join("`, `")}\``, "");
    }

    lines.push("## Files", "");

    for (const f of version.files) {
        // Use token query param for authenticated downloads
        const url = CIVITAI_API_KEY
            ? `${f.downloadUrl}?token=${CIVITAI_API_KEY}`
            : f.downloadUrl;

        lines.push(
            `### ${f.name}`,
            `- **Size**: ${formatFileSize(f.sizeKB)}`,
            `- **Format**: ${f.metadata.format || "?"} | **Precision**: ${f.metadata.fp || "?"}`,
            "",
            "**PowerShell:**",
            "```powershell",
            `Invoke-WebRequest -Uri "${url}" -OutFile "${modelsPath}\\${f.name}"`,
            "```",
            "",
            "**curl:**",
            "```bash",
            `curl -L "${url}" -o "${modelsPath}/${f.name}" --content-disposition`,
            "```",
            "",
        );
    }

    lines.push(
        "## ComfyUI Path",
        `- **Models Path**: \`${modelsPath}\``,
    );

    return lines.join("\n");
}

// ─── Image Info ──────────────────────────────────────────────────

export function formatImageInfo(images: Array<Record<string, unknown>>, modelId: number): string {
    const lines: string[] = [
        `# Example Images for Model ${modelId}`,
        "",
        `Found ${images.length} images:`,
        "",
    ];

    for (let i = 0; i < images.length; i++) {
        const img = images[i];
        lines.push(
            `## Image ${i + 1}`,
            `- **URL**: ${img.url}`,
            `- **Size**: ${img.width}x${img.height}`,
            `- **NSFW**: ${img.nsfw ?? img.nsfwLevel ?? "Unknown"}`,
        );

        if (img.meta && typeof img.meta === "object") {
            const m = img.meta as Record<string, unknown>;
            if (m.prompt) lines.push(`- **Prompt**: \`${String(m.prompt).slice(0, 500)}\``);
            if (m.negativePrompt) lines.push(`- **Negative**: \`${String(m.negativePrompt).slice(0, 300)}\``);
            if (m.sampler) lines.push(`- **Sampler**: ${m.sampler}`);
            if (m.cfgScale) lines.push(`- **CFG Scale**: ${m.cfgScale}`);
            if (m.steps) lines.push(`- **Steps**: ${m.steps}`);
            if (m.seed) lines.push(`- **Seed**: ${m.seed}`);
            if (m.Model) lines.push(`- **Model**: ${m.Model}`);
            if (m["Clip skip"]) lines.push(`- **Clip Skip**: ${m["Clip skip"]}`);
            if (m["Hires upscaler"]) lines.push(`- **Hires Upscaler**: ${m["Hires upscaler"]}`);
        }
        lines.push("");
    }

    return lines.join("\n");
}
