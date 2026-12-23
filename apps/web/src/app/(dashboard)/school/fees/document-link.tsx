/**
 * Opens a fee document in a new tab. Opens rather than downloads: an office
 * looks at one before deciding to print it.
 */
export function DocumentLink({
  kind,
  id,
  about,
  children,
}: {
  kind: 'invoice' | 'receipt' | 'fee-card';
  id: string;
  /** Which one, for a screen reader hearing several of the same link. */
  about?: string;
  children: string;
}) {
  return (
    <a
      href={`/school/documents?kind=${kind}&id=${id}`}
      target="_blank"
      rel="noreferrer"
      aria-label={about ? `${children} ${about}` : undefined}
      className="whitespace-nowrap text-sm font-medium text-navy-900 hover:text-navy-700"
    >
      {children}
    </a>
  );
}
