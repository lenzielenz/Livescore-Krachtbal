/** Een vlinder in de lijnstijl van de andere iconen (lucide heeft er geen). */
export const Vlinder = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 9v9M12 9c-.5-2.4-1.7-4-3.5-5M12 9c.5-2.4 1.7-4 3.5-5" />
    <path d="M12 11C9.5 7.5 6.3 6 4.3 6.8 1.9 7.8 2.9 13.3 7.3 13.7c-2.5.7-3.3 3-2.1 4.7 1.5 2.1 5.2 1.3 6.8-2.4" />
    <path d="M12 11c2.5-3.5 5.7-5 7.7-4.2 2.4 1 1.4 6.5-3 6.9 2.5.7 3.3 3 2.1 4.7-1.5 2.1-5.2 1.3-6.8-2.4" />
  </svg>
)
