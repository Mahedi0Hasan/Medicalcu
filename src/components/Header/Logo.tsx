export function Logo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#039855" />
      <rect x="14" y="14" width="36" height="36" rx="9" fill="#fff" opacity=".16" />
      <path d="M27 18h10v9h9v10h-9v9H27v-9h-9V27h9z" fill="#fff" />
      <circle cx="46" cy="46" r="9" fill="#fff" />
      <path d="M42 46h8M46 42v8" stroke="#039855" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}
