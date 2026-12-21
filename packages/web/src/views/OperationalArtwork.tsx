import { useId, type ReactNode } from 'react';
import { ArtDefs } from './SystemArtwork';

// Decorative illustrations for the Operational pages, in the style of SystemArtwork: a person for someone who takes
// part, and people at a place of work for a use case. The colour is the text colour, so a tone class sets it.

function Person({ x, y, size, faint }: { x: number; y: number; size: number; faint?: boolean }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${size})`} opacity={faint ? .55 : 1}>
            <ellipse cy="4" rx="30" ry="11" fill="#183c55" opacity=".2" />
            <path d="M-26 0v-34q0-26 26-26t26 26V0q-26 13-52 0Z" fill="currentColor" />
            <path d="M-26 0v-34q0-26 26-26v66q-14 0-26-6Z" fill="white" opacity=".22" />
            <circle cy="-80" r="19" fill="#f4d3bd" />
            <path d="M-19-82q0-21 19-21t19 21q-8-9-19-9t-19 9Z" fill="#334e68" />
        </g>
    );
}

function Plate({ id, y, size }: { id: string; y: number; size: number }) {
    return (
        <g transform={`translate(280 ${y}) scale(${size})`}>
            <ellipse cy="42" rx="116" ry="58" fill={`url(#${id}-shade)`} />
            <path d="M-88 0v15q0 5 8 9l68 34q12 6 24 0l68-34q8-4 8-9V0Z" fill="currentColor" />
            <path d="M-80-8-12-42Q0-48 12-42L80-8Q96 0 80 8L12 42Q0 48-12 42L-80 8Q-96 0-80-8Z" fill={`url(#${id}-top)`} stroke="white" strokeWidth="1.5" />
        </g>
    );
}

/** What stands on the plate: a screen, a checklist, a folder or a work table. One row of cards shares one. */
const objects: ((id: string) => ReactNode)[] = [
    () => <><path d="M0 0v-46" stroke="#7d95ab" strokeWidth="9" /><rect x="-54" y="-116" width="108" height="72" rx="8" fill="#23415c" /><rect x="-46" y="-108" width="92" height="56" rx="4" fill="white" />
        <path d="M-34-66v-14M-12-66v-30M10-66v-20M32-66v-34" stroke="currentColor" strokeWidth="9" strokeLinecap="round" /></>,
    () => <><rect x="-42" y="-108" width="84" height="112" rx="9" fill="white" stroke="#9db2c5" strokeWidth="2" /><rect x="-18" y="-118" width="36" height="18" rx="6" fill="#7d95ab" />
        <path d="m-24-54 16 17 32-36" stroke="currentColor" strokeWidth="10" strokeLinecap="round" /></>,
    id => <><path d="M-48 0v-86q0-9 9-9h26l12 14h40q9 0 9 9V0Z" fill="currentColor" /><path d="M-48 0v-58h96V0Z" fill={`url(#${id}-top)`} stroke="#9db2c5" /></>,
    id => <><path d="M-60 0v-14l60-26 62 26V0L0 28Z" fill={`url(#${id}-top)`} stroke="#9db2c5" /><path d="M-60-14 0-40l62 26L0 12Z" fill="white" stroke="#9db2c5" />
        <path d="M0-40v-60l40 16" stroke="#7d95ab" strokeWidth="7" /><ellipse cx="44" cy="-78" rx="24" ry="11" fill="currentColor" /></>,
];

/** People at work: `variant` picks the object, `people` how many stand there. */
export function UseCaseArtwork({ variant = 0, mirrored = false, people = 1 }: { variant?: number; mirrored?: boolean; people?: number }) {
    const id = useId().replace(/:/g, '');
    return (
        <svg viewBox="0 0 560 308" aria-hidden="true" fill="none">
            <ArtDefs id={id} />
            <Plate id={id} y={196} size={1.7} />
            <g transform={`translate(${mirrored ? 316 : 246} 196) scale(1.05)`}>{objects[variant % objects.length](id)}</g>
            {people > 1 && <Person x={mirrored ? 156 : 410} y={184} size={.74} faint />}
            {people > 0 && <Person x={mirrored ? 214 : 350} y={214} size={.92} />}
        </svg>
    );
}

export function PersonArtwork({ small = false }: { small?: boolean }) {
    const id = useId().replace(/:/g, '');
    if (small) return <svg viewBox="-34 -110 68 124" aria-hidden="true" fill="none"><Person x={0} y={0} size={1} /></svg>;
    return <svg viewBox="0 0 560 308" aria-hidden="true" fill="none"><ArtDefs id={id} /><Plate id={id} y={206} size={1.3} /><Person x={280} y={206} size={1.45} /></svg>;
}

/** Functions run one after another: a plate for each, the last one bearing what comes out. */
export function FlowArtwork({ steps, variant = 0 }: { steps: number; variant?: number }) {
    const id = useId().replace(/:/g, '');
    const count = steps > 6 ? 4 : Math.min(3, Math.max(2, steps));
    const at = (index: number) => ({ x: 280 + (index - (count - 1) / 2) * 122, y: 172 + (index % 2 ? 26 : -22) });
    return (
        <svg viewBox="0 0 560 308" aria-hidden="true" fill="none">
            <ArtDefs id={id} />
            {Array.from({ length: count }, (_, index) => {
                const { x, y } = at(index);
                return <g key={index}>
                    {index < count - 1 && <path d={`M${x + 20} ${y - 6}L${x + 110} ${y + (index % 2 ? -52 : 44)}`} stroke="currentColor" strokeWidth="5" strokeDasharray="3 9" strokeLinecap="round" />}
                    <g transform={`translate(${x - 280} 0)`}><Plate id={id} y={y} size={.62} /></g>
                    {index === count - 1 && <g transform={`translate(${x} ${y - 4}) scale(.72)`}>{objects[variant % objects.length](id)}</g>}
                </g>;
            })}
        </svg>
    );
}

/** Where a system is used: a building with a door and lit windows. */
export function PlaceArtwork({ variant = 0 }: { variant?: number }) {
    const id = useId().replace(/:/g, '');
    const wide = variant % 2 === 0;
    return (
        <svg viewBox="0 0 560 308" aria-hidden="true" fill="none">
            <ArtDefs id={id} />
            <Plate id={id} y={206} size={1.7} />
            <g transform="translate(280 214)">
                {wide && <path d="M52 0v-74l58-16v68Z" fill={`url(#${id}-edge)`} />}
                <path d="M-64 0v-128l64-18 64 18V0L0 20Z" fill={`url(#${id}-top)`} stroke="#9db2c5" />
                <path d="M0-146 64-128V0L0 20Z" fill="#c9d9e6" opacity=".7" />
                {[-104, -70].map(y => <path key={y} d={`M-50 ${y}l36-9v20l-36 8Z`} fill="currentColor" opacity={y === -104 ? 1 : .55} />)}
                {[-104, -70, -36].map(y => <path key={y} d={`M14 ${y - 8}l36 9v19l-36-8Z`} fill="white" />)}
                <path d="M-44-30l24-6v46l-24-7Z" fill="#23415c" />
            </g>
        </svg>
    );
}
