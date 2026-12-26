/** Ownlet mark: a share (the dot) wrapped by a ribbon loop. */
export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="13.5" r="6.2" fill="none" stroke="#d8f35c" strokeWidth="2.6" />
      <path d="M12 7.3c-1.6-3-5.3-3.2-5.3-.9 0 1.6 2.6 1.9 5.3.9zm0 0c1.6-3 5.3-3.2 5.3-.9 0 1.6-2.6 1.9-5.3.9z" fill="#fff" />
      <circle cx="12" cy="13.5" r="2" fill="#fff" />
    </svg>
  );
}
export function Brand() {
  return (
    <>
      <span className="mark"><Mark /></span>
      Ownlet
    </>
  );
}
