// ─── Modern Architectural Schematics & Tier Icons ────────────────────────────
//
// Clean, modern, model-agnostic isometric illustrations and Lucide-grade icons
// for System of Systems, System, Subsystem, Component, Hardware, Software,
// Deployment, Function, Operational, and External Systems.
// ─────────────────────────────────────────────────────────────────────────────

import type { ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { loadSavedImage, resolveElementImageUrl } from '../lib/explore-images';
import type { ExploreTier } from '../lib/hierarchy-explore';

/** Modern, unmistakable isometric/engineering illustration for each tier. */
export function TierHeroSchematic({ tier }: { tier: ExploreTier }) {
    switch (tier) {
        case 'sos':
            // Connected multi-system constellation (isometric hub + 3 linked systems)
            return (
                <svg width="260" height="176" viewBox="0 0 260 176" fill="none" aria-hidden="true">
                    <defs>
                        <linearGradient id="sosGlow" x1="0" y1="0" x2="260" y2="176" gradientUnits="userSpaceOnUse">
                            <stop offset="0%" stopColor="var(--item)" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="var(--item)" stopOpacity="0.08" />
                        </linearGradient>
                    </defs>
                    {/* Orbital connection ring */}
                    <ellipse cx="130" cy="96" rx="92" ry="44" fill="url(#sosGlow)" stroke="color-mix(in srgb, var(--item) 45%, #FFFFFF)" strokeWidth="1.5" strokeDasharray="5 5" />
                    {/* Connection arcs */}
                    <path d="M130 56 L62 110 M130 56 L198 110 M62 110 L198 110" stroke="var(--item)" strokeWidth="1.8" strokeOpacity="0.45" />
                    {/* Top central hub system (isometric cube) */}
                    <g transform="translate(102, 16)">
                        <polygon points="28,0 56,14 28,28 0,14" fill="color-mix(in srgb, var(--item) 24%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.6" strokeLinejoin="round" />
                        <polygon points="0,14 28,28 28,54 0,40" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.6" strokeLinejoin="round" />
                        <polygon points="56,14 28,28 28,54 56,40" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.6" strokeLinejoin="round" />
                        <circle cx="42" cy="31" r="3" fill="var(--item)" />
                    </g>
                    {/* Bottom-left constituent system */}
                    <g transform="translate(36, 92)">
                        <polygon points="24,0 48,12 24,24 0,12" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="0,12 24,24 24,48 0,36" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="48,12 24,24 24,48 48,36" fill="color-mix(in srgb, var(--item) 7%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                    </g>
                    {/* Bottom-center constituent system */}
                    <g transform="translate(106, 114)">
                        <polygon points="24,0 48,12 24,24 0,12" fill="color-mix(in srgb, var(--item) 24%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="0,12 24,24 24,46 0,34" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="48,12 24,24 24,46 48,34" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                    </g>
                    {/* Bottom-right constituent system */}
                    <g transform="translate(176, 92)">
                        <polygon points="24,0 48,12 24,24 0,12" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="0,12 24,24 24,48 0,36" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                        <polygon points="48,12 24,24 24,48 48,36" fill="color-mix(in srgb, var(--item) 7%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                    </g>
                </svg>
            );
        case 'system':
            // Modern sleek isometric engineering system enclosure (NOT a browser window!)
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    {/* Soft floor shadow */}
                    <ellipse cx="120" cy="144" rx="74" ry="12" fill="#0F172A" fillOpacity="0.06" />
                    {/* Isometric system chassis */}
                    <polygon points="120,20 194,54 120,88 46,54" fill="#F1F5F9" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="46,54 120,88 120,136 46,102" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="194,54 120,88 120,136 194,102" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    {/* Top accent inlay */}
                    <polygon points="120,32 170,54 120,76 70,54" fill="#FFFFFF" stroke="color-mix(in srgb, var(--item) 45%, #FFFFFF)" strokeWidth="1.2" strokeLinejoin="round" />
                    {/* Front face indicator ring + louvers */}
                    <circle cx="68" cy="84" r="6" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.8" />
                    <circle cx="68" cy="84" r="2.2" fill="var(--item)" />
                    <path d="M84 91 L108 102 M84 99 L108 110 M84 107 L102 115" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
                    {/* Right side modular bay lines */}
                    <path d="M136 96 L180 76 M136 112 L180 92" stroke="color-mix(in srgb, var(--item) 70%, #FFFFFF)" strokeWidth="1.5" strokeLinecap="round" />
                    <circle cx="176" cy="100" r="3" fill="var(--item)" />
                </svg>
            );
        case 'subsystem':
            // Precision isometric modular assembly block
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <ellipse cx="120" cy="140" rx="64" ry="10" fill="#0F172A" fillOpacity="0.06" />
                    <polygon points="120,28 184,58 120,88 56,58" fill="color-mix(in srgb, var(--item) 24%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="56,58 120,88 120,130 56,100" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="184,58 120,88 120,130 184,100" fill="color-mix(in srgb, var(--item) 7%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    {/* Internal core cube */}
                    <polygon points="120,44 148,58 120,72 92,58" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.4" />
                    <circle cx="76" cy="88" r="4" fill="var(--item)" />
                </svg>
            );
        case 'hardware':
            // Modern PCB / compute board with central die & traces
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <rect x="38" y="26" width="164" height="112" rx="14" fill="var(--item)" fillOpacity="0.08" stroke="var(--item)" strokeWidth="1.8" />
                    <rect x="88" y="52" width="64" height="60" rx="8" fill="#FFFFFF" stroke="var(--item)" strokeWidth="2" />
                    <rect x="102" y="66" width="36" height="32" rx="4" fill="var(--item)" fillOpacity="0.16" />
                    {[62, 74, 86, 98].map(y => (
                        <g key={y}>
                            <line x1="72" y1={y} x2="88" y2={y} stroke="var(--item)" strokeWidth="2" strokeLinecap="round" />
                            <line x1="152" y1={y} x2="168" y2={y} stroke="var(--item)" strokeWidth="2" strokeLinecap="round" />
                        </g>
                    ))}
                    {[102, 114, 126, 138].map(x => (
                        <g key={x}>
                            <line x1={x} y1="38" x2={x} y2="52" stroke="color-mix(in srgb, var(--item) 70%, #FFFFFF)" strokeWidth="2" strokeLinecap="round" />
                            <line x1={x} y1="112" x2={x} y2="126" stroke="color-mix(in srgb, var(--item) 70%, #FFFFFF)" strokeWidth="2" strokeLinecap="round" />
                        </g>
                    ))}
                    <circle cx="54" cy="42" r="4.5" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.6" />
                    <circle cx="186" cy="42" r="4.5" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.6" />
                    <circle cx="54" cy="122" r="4.5" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.6" />
                    <circle cx="186" cy="122" r="4.5" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.6" />
                </svg>
            );
        case 'software':
            // Modern isometric stacked software layers with code glyph
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <polygon points="120,92 186,118 120,144 54,118" fill="color-mix(in srgb, var(--item) 24%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.5" strokeLinejoin="round" />
                    <polygon points="120,62 186,88 120,114 54,88" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.6" strokeLinejoin="round" />
                    <polygon points="120,30 186,56 120,82 54,56" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <path d="M110 50 L102 56 L110 62 M130 50 L138 56 L130 62 M122 48 L118 64" stroke="var(--item)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            );
        case 'deployment':
            // Sleek 3-blade compute stack
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    {[28, 66, 104].map((y, idx) => (
                        <g key={y}>
                            <rect x="46" y={y} width="148" height="30" rx="8" fill="#FFFFFF" stroke={idx === 0 ? 'var(--item)' : '#94A3B8'} strokeWidth="1.8" />
                            <circle cx="64" cy={y + 15} r="4" fill={idx === 0 ? 'var(--item)' : '#CBD5E1'} />
                            <rect x="78" y={y + 11} width="66" height="8" rx="4" fill={idx === 0 ? 'color-mix(in srgb, var(--item) 24%, #FFFFFF)' : '#F1F5F9'} />
                            <rect x="156" y={y + 11} width="24" height="8" rx="4" fill="#F1F5F9" />
                        </g>
                    ))}
                </svg>
            );
        case 'function':
            // Precision signal / control-flow emblem
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <circle cx="120" cy="82" r="54" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="color-mix(in srgb, var(--item) 45%, #FFFFFF)" strokeWidth="1.6" />
                    <circle cx="120" cy="82" r="36" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.8" />
                    <path d="M74 82 H96 L106 60 L118 104 L130 70 L140 88 L148 82 H166" stroke="var(--item)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            );
        case 'operational':
            // Clean workflow actors & handoff
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <circle cx="68" cy="58" r="16" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="2" />
                    <path d="M44 106 C44 90 54 82 68 82 C82 82 92 90 92 106" stroke="var(--item)" strokeWidth="2" strokeLinecap="round" />
                    <path d="M104 78 H134" stroke="color-mix(in srgb, var(--item) 70%, #FFFFFF)" strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M128 72 L135 78 L128 84" stroke="color-mix(in srgb, var(--item) 70%, #FFFFFF)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="172" cy="78" r="30" fill="#FFFFFF" stroke="var(--item)" strokeWidth="2" />
                    <path d="M162 78 L169 85 L183 71" stroke="var(--item)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            );
        default:
            // Sleek component cube
            return (
                <svg width="240" height="164" viewBox="0 0 240 164" fill="none" aria-hidden="true">
                    <ellipse cx="120" cy="138" rx="54" ry="9" fill="#0F172A" fillOpacity="0.06" />
                    <polygon points="120,34 172,60 120,86 68,60" fill="color-mix(in srgb, var(--item) 12%, #FFFFFF)" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="68,60 120,86 120,126 68,100" fill="#FFFFFF" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                    <polygon points="172,60 120,86 120,126 172,100" fill="#F1F5F9" stroke="var(--item)" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
            );
    }
}

/** Modern Lucide-grade 22px stroke icons for cards, lists, and external systems. */
export function TierCardIcon({ tier }: { tier: ExploreTier }) {
    switch (tier) {
        case 'sos':
            // Connected nodes / constellation
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="5" r="2.5" />
                    <circle cx="5" cy="18" r="2.5" />
                    <circle cx="19" cy="18" r="2.5" />
                    <path d="M10.5 7.2 6.5 15.6M13.5 7.2 17.5 15.6M7.5 18h9" />
                </svg>
            );
        case 'system':
            // Modern 3D isometric system cube (not a browser window!)
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5z" />
                    <path d="M12 12 20.5 7M12 12v9.5M12 12 3.5 7" />
                </svg>
            );
        case 'subsystem':
            // Nested modular blocks
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="8" height="8" rx="2" />
                    <rect x="13" y="3" width="8" height="8" rx="2" />
                    <rect x="3" y="13" width="8" height="8" rx="2" />
                    <path d="M17 13v8M13 17h8" />
                </svg>
            );
        case 'hardware':
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                    <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
                    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
                </svg>
            );
        case 'software':
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="8 7 3 12 8 17" />
                    <polyline points="16 7 21 12 16 17" />
                    <line x1="14" y1="5" x2="10" y2="19" />
                </svg>
            );
        case 'deployment':
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="5" rx="1.5" />
                    <rect x="3" y="10" width="18" height="5" rx="1.5" />
                    <rect x="3" y="16" width="18" height="5" rx="1.5" />
                    <circle cx="7" cy="6.5" r="0.8" fill="currentColor" />
                    <circle cx="7" cy="12.5" r="0.8" fill="currentColor" />
                </svg>
            );
        case 'function':
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
                </svg>
            );
        case 'operational':
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="7" r="3.5" />
                    <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
                </svg>
            );
        default:
            return (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3z" />
                    <circle cx="12" cy="12" r="2.2" />
                </svg>
            );
    }
}


/** The picture chosen for an element, else the one the model gives it or the definition it is typed by. */
export function posterImage(id: string, targetId: string, model: MemoModelDTO | null = null) {
    const definition = model?.workspaceMembership?.definitionOf?.[targetId];
    return loadSavedImage(id) ?? (targetId !== id ? loadSavedImage(targetId) : null)
        ?? resolveElementImageUrl(model, id) ?? resolveElementImageUrl(model, targetId) ?? resolveElementImageUrl(model, definition);
}

/** Shared poster art for System Explorer and the book library. */
export function ExplorePosterStage({ image, name, tier, children }: {
    image: string | null; name: string; tier: ExploreTier; children?: ReactNode;
}) {
    return <div className="se-poster-stage">
        {image ? <img src={image} alt={name} className="se-poster-img" />
            : <div className="se-poster-illus" aria-hidden="true"><TierHeroSchematic tier={tier} /></div>}
        {children}
    </div>;
}
