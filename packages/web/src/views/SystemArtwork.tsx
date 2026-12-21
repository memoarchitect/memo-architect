import { useId } from 'react';

/** The gradients of the light illustrations: `top`, `edge` and `shade`, each named after `id`. */
export function ArtDefs({ id }: { id: string }) {
    return (
        <defs>
            <linearGradient id={id + '-top'} x2=".3" y2="1">
                <stop stopColor="#fff"/><stop offset="1" stopColor="#dce9f2"/>
            </linearGradient>
            <linearGradient id={id + '-edge'}>
                <stop stopColor="#a1b5c9"/><stop offset=".45" stopColor="#dfebf4"/><stop offset=".53" stopColor="#9db2c5"/><stop offset="1" stopColor="#657e97"/>
            </linearGradient>
            <radialGradient id={id + '-shade'}>
                <stop stopColor="#183c55" stopOpacity=".42"/><stop offset="1" stopColor="#345775" stopOpacity="0"/>
            </radialGradient>
        </defs>
    );
}

/** Decorative illustration for systems without project photography. */
export function SystemArtwork({ compact = false, variant = 0 }: { compact?: boolean; variant?: number }) {
    const id = useId().replace(/:/g, '');
    const paint = (key: string) => `url(#${id}-${key})`;
    const accent = compact ? 'currentColor' : '#007d90';
    const module = (x: number, y: number, size: number, layers: number) => (
        <g transform={`translate(${x} ${y}) scale(${size})`}>
            <ellipse cy="42" rx="116" ry="62" fill={paint('shade')} />
            {Array.from({ length: layers }, (_, i) => (
                <g key={i} transform={`translate(0 ${-i * 24})`}>
                    <path d="M-88 0v15q0 5 8 9l68 34q12 6 24 0l68-34q8-4 8-9V0Z" fill={i === 1 ? accent : paint('edge')} />
                    <path d="M-80-8-12-42Q0-48 12-42L80-8Q96 0 80 8L12 42Q0 48-12 42L-80 8Q-96 0-80-8Z"
                        fill={paint('top')} stroke="white" strokeWidth="1.5" />
                    <path d="m23 44 18-9" stroke={i === 1 ? 'white' : accent} strokeWidth="3" strokeLinecap="round"/>
                </g>
            ))}
            <g transform={`translate(0 ${-(layers - 1) * 24}) scale(1 .52) rotate(45)`} fill={accent}>
                {[-1, 1].map(a => [-1, 1].map(b =>
                    <rect key={a + ',' + b} x={a * 15 - 12} y={b * 15 - 12} width="24" height="24" rx="6" opacity={a === b ? 1 : .5} />))}
            </g>
        </g>
    );
    return (
        <svg viewBox="0 0 560 360" aria-hidden="true" fill="none">
            <ArtDefs id={id} />
            {compact ? module(280, 192 + (variant % 3) * 21, 1.65, 2 + variant % 3) : (
                <>
                    <g stroke={accent} strokeWidth="2" opacity=".45">
                        <path d="m92 151 188 96 188-96M92 151l188-94 188 94-188 94Z" strokeDasharray="5 6"/>
                        <path d="m92 151 188 50 188-50M280 201 161 284m119-83 119 83"/>
                        <path d="M92 151v56q0 10 12 16l57 30v31l119 54 119-54v-31l57-30q12-6 12-16v-56" opacity=".55"/>
                    </g>
                    {module(92, 136, .71, 2)}
                    {module(468, 136, .71, 2)}
                    {module(280, 176, 1.32, 4)}
                    {module(161, 269, .74, 2)}
                    {module(399, 269, .74, 2)}
                </>
            )}
        </svg>
    );
}
