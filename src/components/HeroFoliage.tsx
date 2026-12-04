type LeafTone = 'deep' | 'mid' | 'light' | 'sage';

const leaves: Array<{ transform: string; motion: number; tone: LeafTone }> = [
  { transform: 'translate(24 188) rotate(-38)', motion: 1, tone: 'deep' },
  { transform: 'translate(64 157) rotate(139)', motion: 2, tone: 'sage' },
  { transform: 'translate(99 126) rotate(-34)', motion: 3, tone: 'mid' },
  { transform: 'translate(132 96) rotate(143)', motion: 4, tone: 'light' },
  { transform: 'translate(166 65) rotate(-28)', motion: 5, tone: 'deep' },
  { transform: 'translate(196 37) rotate(145) scale(.82)', motion: 6, tone: 'mid' },
];

function Leaf({ transform, motion, tone }: (typeof leaves)[number]) {
  return (
    <g transform={transform}>
      <g className={`hero-foliage-leaf hero-foliage-leaf--${motion}`}>
        <path className={`hero-foliage-leaf-shape hero-foliage-leaf-shape--${tone}`} d="M2 65C8 39 40 8 83 1 81 36 56 68 17 79 10 76 5 71 2 65Z" />
        <path className="hero-foliage-midrib" d="M7 69C28 49 54 23 81 3" />
        <path className="hero-foliage-veins" d="M22 55 18 37M33 45 30 26M45 34 45 17M56 24 58 10M31 51 48 55M43 39 59 44M54 29 69 33" />
      </g>
    </g>
  );
}

function FoliageCluster({ corner }: { corner: string }) {
  return (
    <svg
      className={`hero-foliage-cluster hero-foliage-cluster--${corner}`}
      viewBox="0 0 250 230"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path className="hero-foliage-stem" d="M-5 234C43 194 88 150 131 111 175 70 215 32 255-7" />
      {leaves.map((leaf) => <Leaf key={`${corner}-${leaf.motion}`} {...leaf} />)}
    </svg>
  );
}

export function HeroFoliage() {
  return (
    <div className="hero-foliage" aria-hidden="true">
      <FoliageCluster corner="top-left" />
      <FoliageCluster corner="top-right" />
      <FoliageCluster corner="bottom-left" />
      <FoliageCluster corner="bottom-right" />
    </div>
  );
}
