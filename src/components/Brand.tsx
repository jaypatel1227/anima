/** Anima lockup: the two-orb mark + lowercase wordmark (Switzer). */
export function Mark({ size = 24 }: { size?: number }) {
  return <img className="brand-mark" src="/anima-mark.svg" width={size} height={size} alt="" />;
}

export function Wordmark({ size = 24 }: { size?: number }) {
  return (
    <span className="brand" style={{ fontSize: Math.round(size * 0.78) }}>
      <Mark size={size} />
      <span className="brand-word">anima</span>
    </span>
  );
}
