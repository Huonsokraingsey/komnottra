import { redirect } from 'next/navigation';

/** The CamDX data page is now the VAT refund page. */
export default function CamdxPage() {
  redirect('/vat');
}
