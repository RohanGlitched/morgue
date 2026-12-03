export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="5" cy="19" r="2.4" fill="var(--c-F)" /><circle cx="10.5" cy="14" r="2.4" fill="var(--c-S)" /><circle cx="10.5" cy="21" r="2" fill="var(--c-F)" />
      <circle cx="16" cy="9" r="2.6" fill="var(--c-W)" /><circle cx="16" cy="16.5" r="2.2" fill="var(--c-F)" /><circle cx="21.5" cy="5.5" r="2" fill="var(--c-P)" />
      <circle cx="21.5" cy="12" r="2.4" fill="var(--c-S)" /><circle cx="21.5" cy="19.5" r="2.2" fill="var(--c-E)" />
    </svg>
  );
}
