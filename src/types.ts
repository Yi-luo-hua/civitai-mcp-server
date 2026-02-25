// Civitai API response types

export interface CivitaiModelFile {
    name: string;
    id: number;
    sizeKB: number;
    type: string;
    metadata: {
        fp?: string;
        size?: string;
        format?: string;
    };
    hashes?: {
        AutoV2?: string;
        SHA256?: string;
    };
    downloadUrl: string;
    primary?: boolean;
}

export interface CivitaiModelImage {
    url: string;
    nsfw: boolean | string;
    width: number;
    height: number;
    hash?: string;
    meta?: Record<string, unknown>;
}

export interface CivitaiModelVersion {
    id: number;
    modelId: number;
    name: string;
    createdAt: string;
    updatedAt: string;
    trainedWords: string[];
    baseModel: string;
    earlyAccessTimeFrame: number;
    description?: string;
    stats: {
        downloadCount: number;
        ratingCount: number;
        rating: number;
    };
    files: CivitaiModelFile[];
    images: CivitaiModelImage[];
    downloadUrl: string;
}

export interface CivitaiModel {
    id: number;
    name: string;
    description?: string;
    type: string;
    poi: boolean;
    nsfw: boolean;
    allowNoCredit: boolean;
    allowCommercialUse: string;
    allowDerivatives: boolean;
    allowDifferentLicense: boolean;
    stats: {
        downloadCount: number;
        favoriteCount: number;
        commentCount: number;
        ratingCount: number;
        rating: number;
    };
    creator: {
        username: string;
        image?: string;
    };
    tags: string[] | Array<{ name: string }>;
    modelVersions: CivitaiModelVersion[];
}

export interface CivitaiModelsResponse {
    items: CivitaiModel[];
    metadata: {
        totalItems?: number;
        currentPage: number;
        pageSize: number;
        totalPages?: number;
        nextPage?: string;
    };
}

export interface CivitaiTag {
    name: string;
    modelCount: number;
    link: string;
}

export interface CivitaiTagsResponse {
    items: CivitaiTag[];
    metadata: {
        totalItems: number;
        currentPage: number;
        pageSize: number;
        totalPages: number;
        nextPage?: string;
    };
}
