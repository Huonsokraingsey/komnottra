import styles from '@/styles/dashboard.module.css';

/**
 * A receipt's shop name, or a grey "No shop name" when it wasn't read or filled in.
 * The database keeps it empty (never a stand-in like "Unknown Vendor"); this decides how it looks.
 */
export function ShopName({ name }: { name?: string | null }) {
  const shop = (name ?? '').trim();
  return shop ? <>{shop}</> : <span className={styles.missingValue}>No shop name</span>;
}

/** The shop name as plain text, for labels and messages (aria-label, alt, confirm boxes). */
export const shopLabel = (name?: string | null) => (name ?? '').trim() || 'No shop name';
