import { useEffect, useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';

interface ProjectAsset {
    name: string;
    folder: string;
    url: string;
}

const IMAGE_STORAGE_PREFIX = 'memo.explore.heroImage:';

export function resolveElementImageUrl(model: MemoModelDTO | null, elementId: string | undefined): string | null {
    if (!model || !elementId) return null;
    const raw = model.elements[elementId]?.attributes?.image?.trim()
        || model.elements[elementId]?.attributes?.imageUri?.trim();
    if (!raw) return null;
    if (/^(https?:|\/|data:)/i.test(raw)) return raw;
    return `/${raw.replace(/^\.?\//, '')}`;
}

export function loadSavedImage(key: string): string | null {
    try {
        return localStorage.getItem(`${IMAGE_STORAGE_PREFIX}${key}`);
    } catch {
        return null;
    }
}

export function saveImage(key: string, url: string | null): void {
    try {
        if (url) localStorage.setItem(`${IMAGE_STORAGE_PREFIX}${key}`, url);
        else localStorage.removeItem(`${IMAGE_STORAGE_PREFIX}${key}`);
    } catch {
        // ignore storage errors
    }
}

export function useProjectAssets() {
    const [assets, setAssets] = useState<ProjectAsset[]>([]);
    useEffect(() => {
        let cancelled = false;
        fetch('/api/project-assets')
            .then(r => (r.ok ? r.json() : { assets: [] }))
            .then((data: { assets?: ProjectAsset[] }) => {
                if (!cancelled && Array.isArray(data.assets)) setAssets(data.assets);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, []);
    return assets;
}
