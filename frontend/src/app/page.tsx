'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import styles from './landing.module.css';

export default function LandingPage() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [lang, setLang] = useState<'en' | 'km'>('en');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    // Check if user already has an active session
    fetch('/api/auth/me')
      .then((res) => {
        if (res.ok) {
          setIsLoggedIn(true);
        }
      })
      .catch(() => {
        // Unauthenticated or network issue
      });
  }, []);

  const toggleFaq = (index: number) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  const isKm = lang === 'km';

  return (
    <div className={`${styles.page} ${isKm ? styles.pageKhmer : ''}`} lang={isKm ? 'km' : 'en'}>
      {/* ================= STICKY NAVBAR ================= */}
      <header className={styles.navbar}>
        <div className={`${styles.container} ${styles.navInner}`}>
          {/* Logo */}
          <Link href="/" className={styles.brandLink}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: '#FFFFFF',
                border: '1px solid #E2D9CD',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
              }}
            >
              <ReceiptIcon size={24} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#1F1916', letterSpacing: '-0.02em' }}>
                Komnottra
              </span>
              <span className={styles.khmerFont} style={{ fontSize: 11, color: '#7A222B', fontWeight: 700 }}>
                កំណត់ត្រា
              </span>
            </div>
          </Link>

          {/* Nav Links */}
          <nav className={styles.navLinks}>
            <a href="#features" className={styles.navLink}>
              {isKm ? 'មុខងារពិសេស' : 'Features'}
            </a>
            <a href="#how-it-works" className={styles.navLink}>
              {isKm ? 'របៀបដំណើរការ' : 'How it works'}
            </a>
            <a href="#pricing" className={styles.navLink}>
              {isKm ? 'តម្លៃសេវា' : 'Pricing'}
            </a>
            <a href="#security" className={styles.navLink}>
              {isKm ? 'សុវត្ថិភាព' : 'Security'}
            </a>
            <a href="#faq" className={styles.navLink}>
              {isKm ? 'សំណួរញឹកញាប់' : 'FAQ'}
            </a>
          </nav>

          {/* Nav Actions */}
          <div className={styles.navRight}>
            <button
              onClick={() => setLang(isKm ? 'en' : 'km')}
              className={`${styles.langToggle} ${styles.khmerFont}`}
              title="Toggle Khmer / English"
            >
              {isKm ? 'English' : 'ខ្មែរ / EN'}
            </button>

            {isLoggedIn ? (
              <Link href="/home" className={styles.startFreeBtn}>
                {isKm ? 'ទៅកាន់ផ្ទាំងគ្រប់គ្រង →' : 'Go to Dashboard →'}
              </Link>
            ) : (
              <>
                <Link href="/login" className={styles.loginBtn}>
                  {isKm ? 'ចូលគណនី' : 'Log in'}
                </Link>
                <Link href="/login" className={styles.startFreeBtn}>
                  {isKm ? 'ចាប់ផ្តើមឥតគិតថ្លៃ' : 'Start free'}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ================= HERO SECTION ================= */}
      <section className={styles.hero}>
        <div className={`${styles.container} ${styles.heroGrid}`}>
          {/* Left Column */}
          <div className={styles.heroLeft}>
            <div className={styles.pillBadge}>
              <span style={{ color: '#E8BA5A' }}>✦</span>
              {isKm
                ? 'បច្ចេកវិទ្យា AI ស្កេនវិក្កយបត្រ · បង្កើតនៅកម្ពុជា'
                : 'AI RECEIPT CAPTURE · MADE IN CAMBODIA'}
            </div>

            <h1 className={styles.heroTitle}>
              {isKm ? (
                <>
                  ស្កេនវិក្កយបត្រ។ <br />
                  <span style={{ color: '#7A222B' }}>គ្រប់គ្រងគណនេយ្យ</span> បានត្រឹមត្រូវ។
                </>
              ) : (
                <>
                  Snap a receipt. <br />
                  <span style={{ color: '#7A222B' }}>Get clean books.</span>
                </>
              )}
            </h1>

            <p className={styles.heroSubtitle}>
              {isKm
                ? 'Komnottra បម្លែងវិក្កយបត្រក្រដាស និងរូបភាពតាម Telegram ទៅជាទិន្នន័យគណនេយ្យទ្វេរបិយប័ណ្ណត្រឹមត្រូវក្នុងរយៈពេលប៉ុន្មានវិនាទី។ បង្កើតឡើងសម្រាប់អាជីវកម្ម អង្គការ និងអ្នកកាន់បញ្ជីនៅកម្ពុជា។'
                : 'Komnottra turns paper receipts and Telegram slips into structured, dual-currency accounting entries in seconds. Built for Cambodian businesses, NGOs, and bookkeepers.'}
            </p>

            <div className={styles.heroActions}>
              <Link href={isLoggedIn ? '/home' : '/login'} className={styles.primaryCta}>
                {isLoggedIn
                  ? isKm
                    ? 'ទៅកាន់ផ្ទាំងគ្រប់គ្រង →'
                    : 'Go to Dashboard →'
                  : isKm
                  ? 'ចាប់ផ្តើមសាកល្បងឥតគិតថ្លៃ →'
                  : 'Start free trial →'}
              </Link>
              <a href="#how-it-works" className={styles.telegramCta}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#0088cc">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.52 2.77-1.16 3.35-1.36 3.73-1.37.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
                </svg>
                {isKm ? 'គាំទ្រ Telegram Bot' : 'Telegram Bot integrated'}
              </a>
            </div>

            <div className={styles.heroKhmerMotto}>
              កំណត់ត្រា — ត្រឹមត្រូវ លឿន ស្រួល
            </div>
          </div>

          {/* Right Column: Live Interactive Mockup Card */}
          <div className={styles.heroRight}>
            <div className={styles.previewApprovalCard}>
              <div className={styles.previewHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={styles.previewHeaderTitle}>Expense Verification</span>
                  <span className={styles.previewBadgeNew}>3 Pending</span>
                </div>
                <span style={{ fontSize: 11, color: '#8C8075', fontWeight: 600 }}>Live OCR</span>
              </div>

              {/* Receipt Items Mockup */}
              <div className={styles.previewReceiptList}>
                {/* Item 1 */}
                <div className={styles.previewReceiptItem}>
                  <div className={styles.previewItemLeft}>
                    <div className={styles.previewIconBox}>☕</div>
                    <div>
                      <div className={styles.previewItemVendor}>Brown Coffee (BKK1)</div>
                      <div className={styles.previewItemDesc}>Coffee & Client Meeting · 10:14 AM</div>
                    </div>
                  </div>
                  <div className={styles.previewItemAmount}>
                    KHR 18,200
                    <div className={styles.previewItemSubAmount}>$4.55 @ 4,000</div>
                  </div>
                </div>

                {/* Item 2 */}
                <div className={styles.previewReceiptItem}>
                  <div className={styles.previewItemLeft}>
                    <div className={styles.previewIconBox}>⛽</div>
                    <div>
                      <div className={styles.previewItemVendor}>TotalEnergies Monivong</div>
                      <div className={styles.previewItemDesc}>Fuel & Transport · Yesterday</div>
                    </div>
                  </div>
                  <div className={styles.previewItemAmount}>
                    $35.00
                    <div className={styles.previewItemSubAmount}>KHR 140,000</div>
                  </div>
                </div>

                {/* Item 3 */}
                <div className={styles.previewReceiptItem}>
                  <div className={styles.previewItemLeft}>
                    <div className={styles.previewIconBox}>🛒</div>
                    <div>
                      <div className={styles.previewItemVendor}>Chip Mong Supermarket</div>
                      <div className={styles.previewItemDesc}>Office Pantry Supplies · 2d ago</div>
                    </div>
                  </div>
                  <div className={styles.previewItemAmount}>
                    KHR 84,500
                    <div className={styles.previewItemSubAmount}>$21.13 @ 4,000</div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className={styles.previewActionsRow}>
                <button
                  type="button"
                  className={styles.previewApproveAllBtn}
                  onClick={() => alert('All receipts approved! Export ready.')}
                >
                  ✓ Approve All
                </button>
                <Link
                  href={isLoggedIn ? '/home' : '/login'}
                  className={styles.previewReviewBtn}
                  style={{ textAlign: 'center', textDecoration: 'none' }}
                >
                  Inspect Extraction
                </Link>
              </div>

              {/* Stats Bar */}
              <div className={styles.previewStatsGrid}>
                <div className={styles.previewStatBox}>
                  <div className={styles.previewStatLabel}>THIS MONTH</div>
                  <div className={styles.previewStatVal}>$1,428.50</div>
                  <div className={styles.previewStatSub}>+12% vs last month</div>
                </div>
                <div className={styles.previewStatBox}>
                  <div className={styles.previewStatLabel}>RECEIPTS CAPTURED</div>
                  <div className={styles.previewStatVal}>142 slips</div>
                  <div className={styles.previewStatSub}>99.4% AI confidence</div>
                </div>
              </div>

              <div className={styles.previewCaption}>
                * Real extraction sample from standard Cambodian tax invoices and thermal receipts.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= BURGUNDY STAT BAR ================= */}
      <section className={styles.burgundyBar}>
        <div className={`${styles.container} ${styles.burgundyGrid}`}>
          <div className={styles.statItem}>
            <div className={styles.statNum}>~2 sec</div>
            <div className={styles.statDesc}>
              {isKm
                ? 'រយៈពេលស្កេនជាមធ្យមពី រូបថតទៅជាទិន្នន័យ'
                : 'Average capture time from receipt photo to structured data'}
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>360×</div>
            <div className={styles.statDesc}>
              {isKm
                ? 'លឿនជាងការវាយបញ្ចូលទិន្នន័យ ដោយដៃក្នុង Excel'
                : 'Faster than manual data entry into Excel spreadsheets'}
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>KHR + USD</div>
            <div className={styles.statDesc}>
              {isKm
                ? 'គណនាទ្វេរបិយប័ណ្ណស្វ័យប្រវត្តិ តាមអត្រាប្តូរប្រាក់ NBC'
                : 'Built-in dual currency with live NBC reference rates'}
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>100%</div>
            <div className={styles.statDesc}>
              {isKm
                ? 'កម្មសិទ្ធិទិន្នន័យពេញលេញ អាចទាញយកចេញគ្រប់ពេល'
                : 'Data ownership & exportable to Excel or CSV at any time'}
            </div>
          </div>
        </div>
      </section>

      {/* ================= SOCIAL PROOF CHIPS ================= */}
      <section className={styles.socialProofSection}>
        <div className={styles.container}>
          <div className={styles.socialProofLabel}>
            {isKm
              ? 'ទុកចិត្តដោយអាជីវកម្ម និងស្ថាប័ននានានៅទូទាំងប្រទេសកម្ពុជា'
              : 'BUILT FOR CAMBODIAN SMES, CAFÉS, RESTAURANTS, LOGISTICS, NGOS & BOOKKEEPERS'}
          </div>
          <div className={styles.chipsRow}>
            <span className={styles.chipItem}>☕ Restaurants & Cafés</span>
            <span className={styles.chipItem}>🚚 Logistics & Couriers</span>
            <span className={styles.chipItem}>🏬 Retail & Wholesale</span>
            <span className={styles.chipItem}>🤝 NGOs & Non-Profits</span>
            <span className={styles.chipItem}>📊 Bookkeeping Agencies</span>
          </div>
          <div className={styles.hackathonNote}>
            🇰🇭 Developed at Techo Startup Center Hackathon · Tailored for Cambodian GDT invoicing and tax practices
          </div>
        </div>
      </section>

      {/* ================= FEATURES SECTION ================= */}
      <section id="features" className={styles.featuresSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'បច្ចេកវិទ្យាស្នូល' : 'CORE CAPABILITIES'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm
                ? 'អ្វីគ្រប់យ៉ាងដែលអ្នកត្រូវការដើម្បីគ្រប់គ្រងចំណាយ'
                : 'Engineered specifically for how business is done in Cambodia'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'មិនបាច់ចំណាយពេលអង្គុយវាយវិក្កយបត្រក្រដាសរាប់ម៉ោងរៀងរាល់ចុងខែទៀតទេ។ Komnottra ជួយសម្រួលការងារតាំងពីការថតរូប រហូតដល់ការនាំចេញរបាយការណ៍។'
                : 'Stop spending Friday afternoons manually typing thermal paper receipts into Excel. Komnottra automates the entire flow from camera snap to ledger export.'}
            </p>
          </div>

          {/* Feature 1: Smart receipt capture */}
          <div className={styles.featureRow}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>01 · BILINGUAL OCR</div>
              <h3 className={styles.featureTitle}>
                {isKm
                  ? 'ថតគ្រប់ទីកន្លែង ទោះជាវិក្កយបត្រជ្រីវជ្រួញក៏ស្កេនបាន'
                  : 'Snap anywhere, anytime — even crumpled thermal paper'}
              </h3>
              <p className={styles.sectionDesc}>
                {isKm
                  ? 'ម៉ាស៊ីន AI ត្រូវបានបង្វឹកជាពិសេសលើពុម្ពអក្សរខ្មែរ និងអង់គ្លេស។ មិនថាវិក្កយបត្រពីហាងកាហ្វេ ស្ថានីយប្រេងឥន្ធនៈ ឬផ្សារទំនើប គឺអានបានលម្អិត។'
                  : 'Our custom OCR engine is trained specifically on Khmer and English typography. It effortlessly reads faded thermal ink, wrinkles, and bilingual receipts.'}
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Instant extraction:</strong> Vendor name, date, invoice number, items, VAT (10%), and total.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Bilingual Khmer & English:</strong> Accurately parses mixed language receipts without manual correction.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Telegram Bot Integration:</strong> Snap and forward photos directly via Telegram while on the road.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>OCR Extraction Breakdown</span>
                <span className={styles.mockupBadge}>99.4% Confidence</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Vendor / <span className={styles.khmerFont}>អាជីវកម្ម</span></span>
                <span className={styles.mockupValue}>Brown Coffee Co., Ltd</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Invoice Date</span>
                <span className={styles.mockupValue}>Nov 06, 2026 · 10:14 AM</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Subtotal</span>
                <span className={styles.mockupValue}>KHR 16,545 ($4.14)</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>VAT (10%)</span>
                <span className={styles.mockupValue}>KHR 1,655 ($0.41)</span>
              </div>
              <div className={styles.mockupHighlightBox}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#7A222B' }}>Total Payable</span>
                  <span style={{ fontSize: 18, fontWeight: 850, color: '#1F1916' }}>KHR 18,200 ($4.55)</span>
                </div>
                <span style={{ fontSize: 11, color: '#8C8075' }}>Detected Currency: KHR · Auto-converted @ 4,000 KHR/USD</span>
              </div>
            </div>
          </div>

          {/* Feature 2: Dual-currency accuracy */}
          <div className={`${styles.featureRow} ${styles.featureRowReverse}`}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>02 · DUAL-CURRENCY LEDGER</div>
              <h3 className={styles.featureTitle}>
                {isKm
                  ? 'KHR និង USD ទន្ទឹមគ្នា ជាមួយអត្រាប្តូរប្រាក់ផ្លូវការ NBC'
                  : 'KHR & USD side-by-side with real-time NBC rates'}
              </h3>
              <p className={styles.sectionDesc}>
                {isKm
                  ? 'កម្ពុជាប្រើប្រាស់រូបិយប័ណ្ណពីរ។ Komnottra រក្សាទុកតម្លៃទាំងប្រាក់រៀល និងដុល្លារ ស្របតាមអត្រាធនាគារជាតិនៃកម្ពុជា (NBC) ជៀសវាងកំហុសពេលទូទាត់។'
                  : 'Cambodia runs on two currencies. Komnottra automatically identifies whether an invoice is in Riel or US Dollars and stores both amounts side-by-side.'}
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Official NBC rates:</strong> Pulls the National Bank of Cambodia daily reference exchange rate automatically.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Exact Bank Matching:</strong> Match dual currency transactions easily with ABA, Wing, or ACLEDA statements.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Zero rounding headaches:</strong> Maintain clean historical books for accurate year-end tax returns.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Currency Reconciliation</span>
                <span className={styles.mockupBadgeBurgundy}>NBC Reference</span>
              </div>
              <div className={styles.mockupGrid2}>
                <div style={{ background: '#FAF7F2', padding: 14, borderRadius: 10, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: '#8C8075', fontWeight: 700 }}>ORIGINAL RECEIPT</div>
                  <div style={{ fontSize: 22, fontWeight: 850, color: '#7A222B', marginTop: 4 }}>$25.00</div>
                  <div style={{ fontSize: 11, color: '#15803D', fontWeight: 600 }}>USD Billed</div>
                </div>
                <div style={{ background: '#FAF7F2', padding: 14, borderRadius: 10, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: '#8C8075', fontWeight: 700 }}>KHR EQUIVALENT</div>
                  <div style={{ fontSize: 22, fontWeight: 850, color: '#1F1916', marginTop: 4 }}>100,000 <span className={styles.khmerFont}>៛</span></div>
                  <div style={{ fontSize: 11, color: '#8C8075', fontWeight: 600 }}>@ 4,000 KHR/USD</div>
                </div>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Bank Statement Match</span>
                <span style={{ color: '#15803D', fontWeight: 700 }}>ABA PAY · Exact Match ✓</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>GDT Tax Declared</span>
                <span className={styles.mockupValue}>KHR 100,000 (Compliant)</span>
              </div>
            </div>
          </div>

          {/* Feature 3: One-click approval & fraud check */}
          <div className={styles.featureRow}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>03 · FRAUD PREVENTION & APPROVALS</div>
              <h3 className={styles.featureTitle}>
                {isKm
                  ? 'ផ្ទៀងផ្ទាត់ និងអនុម័ត មុនពេលបញ្ចូលក្នុងបញ្ជីគណនេយ្យ'
                  : 'Review before it hits your general ledger'}
              </h3>
              <p className={styles.sectionDesc}>
                {isKm
                  ? 'មើលរូបថតវិក្កយបត្រដើមទន្ទឹមនឹងទិន្នន័យស្រង់ចេញ។ ប្រព័ន្ធឆ្លាតវៃនឹងជូនដំណឹងភ្លាមៗ ប្រសិនបើមានវិក្កយបត្រស្ទួន ឬទិន្នន័យមិនប្រក្រតី។'
                  : 'Side-by-side view of the receipt photo and extracted data fields lets finance managers review and approve transactions in under 3 seconds.'}
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Duplicate Detection:</strong> Automatically flags receipts submitted more than once to prevent accidental double-payouts.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Multi-Branch & Categories:</strong> Categorize spending by branch (e.g. Toul Kork, BKK1, Siem Reap) and department.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Audit Trail:</strong> Full log of who captured, edited, and approved every receipt.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Audit & Duplicate Check</span>
                <span className={styles.mockupBadge}>Passed · No Dupes</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Branch / <span className={styles.khmerFont}>សាខា</span></span>
                <span className={styles.mockupValue}>BKK1 Flagship Store</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Category / <span className={styles.khmerFont}>ប្រភេទ</span></span>
                <span className={styles.mockupValue}>Meals & Entertainment</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Submitted By</span>
                <span className={styles.mockupValue}>Sokha (Operations)</span>
              </div>
              <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: '#059669', fontSize: 16 }}>🛡️</span>
                <span style={{ fontSize: 12, color: '#065F46', fontWeight: 600 }}>
                  Duplicate Check: 0 matches found in 90-day archive. Safe to approve.
                </span>
              </div>
            </div>
          </div>

          {/* Feature 4: Seamless exports & integrations */}
          <div className={`${styles.featureRow} ${styles.featureRowReverse}`}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>04 · ONE-CLICK EXPORTS</div>
              <h3 className={styles.featureTitle}>
                {isKm
                  ? 'ទាញចេញជា Excel, CSV ឬភ្ជាប់ទៅកម្មវិធីគណនេយ្យ'
                  : 'Export to Excel, CSV, or your accounting software'}
              </h3>
              <p className={styles.sectionDesc}>
                {isKm
                  ? 'ទាញទិន្នន័យចេញបានភ្លាមៗក្នុងទម្រង់ Excel ដែលរៀបចំស្របតាមតម្រូវការគណនេយ្យ និងពន្ធដារនៅកម្ពុជា។ ងាយស្រួលផ្ញើទៅកាន់អ្នកកាន់បញ្ជី។'
                  : 'Download pre-formatted monthly expense reports with high-resolution receipt images attached. Seamlessly import into QuickBooks, Xero, or custom templates.'}
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Tax-ready reports:</strong> Pre-calculated VAT columns and exchange rates aligned with Cambodian GDT standards.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Permanent Photo Archive:</strong> Every transaction row links directly to the original receipt image in the cloud.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet}>✓</span>
                  <span>
                    <strong>Universal Format:</strong> Export cleanly to .xlsx, .csv, or JSON for seamless ERP integration.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Export Format Selection</span>
                <span className={styles.mockupBadgeBurgundy}>Instant Ready</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, border: '1px solid #C8A85B', background: '#FDF9F0', borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>📊</span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 750, color: '#1F1916' }}>Microsoft Excel (.xlsx)</div>
                      <div style={{ fontSize: 11, color: '#8C8075' }}>Dual-currency columns + VAT breakdown</div>
                    </div>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#7A222B', background: 'rgba(122,34,43,0.08)', padding: '4px 8px', borderRadius: 6 }}>
                    Default
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, border: '1px solid #EFE8DE', background: '#FAF7F2', borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>📄</span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 750, color: '#1F1916' }}>QuickBooks / Xero CSV</div>
                      <div style={{ fontSize: 11, color: '#8C8075' }}>Formatted general ledger upload file</div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: '#8C8075' }}>Download</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, border: '1px solid #EFE8DE', background: '#FAF7F2', borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>🗂️</span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 750, color: '#1F1916' }}>Audit ZIP Archive</div>
                      <div style={{ fontSize: 11, color: '#8C8075' }}>All full-res receipt photos indexed by date</div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: '#8C8075' }}>Download</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section id="how-it-works" className={styles.howItWorksSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'ជំហានងាយៗ ៤' : 'SIMPLE 4-STEP PROCESS'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm
                ? 'ពីវិក្កយបត្រក្រដាស ទៅជាបញ្ជីគណនេយ្យត្រឹមត្រូវ'
                : 'How Komnottra works in four simple steps'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'មិនត្រូវការការបណ្តុះបណ្តាលស្មុគស្មាញទេ។ បុគ្គលិករបស់អ្នកអាចចាប់ផ្តើមប្រើប្រាស់បានភ្លាមៗ។'
                : 'Zero complex setup or accounting expertise required. Your team will be up and running in minutes.'}
            </p>
          </div>

          <div className={styles.howItWorksGrid}>
            {/* Step 1 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>1</div>
              <h4 className={styles.howStepTitle}>
                {isKm ? 'ថត ឬផ្ញើរូប' : 'Snap or Forward'}
              </h4>
              <p className={styles.howStepDesc}>
                {isKm
                  ? 'ថតរូបវិក្កយបត្រតាមទូរស័ព្ទដៃ ឬផ្ញើរូបភាព/PDF ចូលទៅកាន់ Komnottra Telegram Bot ផ្ទាល់។'
                  : 'Take a photo on your phone or forward receipts and invoice PDFs directly to our integrated Telegram bot.'}
              </p>
            </div>

            {/* Step 2 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>2</div>
              <h4 className={styles.howStepTitle}>
                {isKm ? 'AI ស្រង់ទិន្នន័យ' : 'AI Extraction'}
              </h4>
              <p className={styles.howStepDesc}>
                {isKm
                  ? 'ក្នុងរយៈពេល ២ វិនាទី AI នឹងអានឈ្មោះអ្នកលក់ កាលបរិច្ឆេទ មុខទំនិញ ពន្ធ និងប្រាក់រៀល/ដុល្លារ ដោយស្វ័យប្រវត្តិ។'
                  : 'In ~2 seconds, bilingual OCR reads vendor name, items, VAT, and dual-currency totals with high confidence.'}
              </p>
            </div>

            {/* Step 3 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>3</div>
              <h4 className={styles.howStepTitle}>
                {isKm ? 'ផ្ទៀងផ្ទាត់ និងអនុម័ត' : 'Review & Approve'}
              </h4>
              <p className={styles.howStepDesc}>
                {isKm
                  ? 'អ្នកគ្រប់គ្រង ឬគណនេយ្យករ ពិនិត្យមើលរូបដើម និងទិន្នន័យទន្ទឹមគ្នា ហើយចុចអនុម័តត្រឹមតែមួយចុច។'
                  : 'Finance managers review the receipt photo alongside extracted fields and approve with a single tap.'}
              </p>
            </div>

            {/* Step 4 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>4</div>
              <h4 className={styles.howStepTitle}>
                {isKm ? 'ទាញចេញរបាយការណ៍' : 'Export & Close'}
              </h4>
              <p className={styles.howStepDesc}>
                {isKm
                  ? 'ទាញចេញឯកសារ Excel ឬ CSV សម្រាប់បិទបញ្ជីប្រចាំខែ ឬប្រគល់ជូនការិយាល័យពន្ធដារបានយ៉ាងរហ័ស។'
                  : 'Download tax-ready Excel summaries or push directly to QuickBooks/Xero to close your monthly books in minutes.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= BEFORE VS AFTER TABLE ================= */}
      <section className={styles.comparisonSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'ការប្រៀបធៀប' : 'THE KOMNOTTRA ADVANTAGE'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm
                ? 'បញ្ឈប់ការធ្វើដោយដៃ ប្តូរមកប្រើ Komnottra'
                : 'Before vs. After Komnottra'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'សន្សំសំចៃពេលវេលា កាត់បន្ថយកំហុស និងធ្វើឱ្យការងារហិរញ្ញវត្ថុរបស់អ្នកមានតម្លាភាព។'
                : 'See how switching from manual paper-chasing saves hours of stressful work every single week.'}
            </p>
          </div>

          <div className={styles.comparisonCard}>
            <table className={styles.compTable}>
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Aspect</th>
                  <th style={{ width: '37.5%', color: '#8C8075' }}>Without Komnottra (Manual)</th>
                  <th style={{ width: '37.5%', color: '#7A222B' }}>With Komnottra (AI)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={styles.compColFeature}>Data Entry Speed</td>
                  <td className={styles.compColBefore}>
                    10–15 minutes per receipt batch typing into Excel
                  </td>
                  <td className={styles.compColAfter}>
                    ~2 seconds per receipt automated capture
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Dual Currency (KHR / USD)</td>
                  <td className={styles.compColBefore}>
                    Manual exchange rate math, rounding errors
                  </td>
                  <td className={styles.compColAfter}>
                    Automatic NBC official daily reference conversion
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Receipt Storage</td>
                  <td className={styles.compColBefore}>
                    Shoeboxes of faded thermal receipts, lost slips
                  </td>
                  <td className={styles.compColAfter}>
                    Permanent cloud archive searchable by vendor and date
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Duplicate Prevention</td>
                  <td className={styles.compColBefore}>
                    High risk of double-paying same invoice
                  </td>
                  <td className={styles.compColAfter}>
                    Automated duplicate detection flags repeats instantly
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Month-End Closing</td>
                  <td className={styles.compColBefore}>
                    Stressful 2–3 day marathon entering receipts
                  </td>
                  <td className={styles.compColAfter}>
                    15-minute review and one-click Excel export
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================= PRICING ================= */}
      <section id="pricing" className={styles.pricingSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'តម្លៃសេវាកម្ម' : 'TRANSPARENT PRICING'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm
                ? 'គម្រោងសមរម្យសម្រាប់គ្រប់ទំហំអាជីវកម្ម'
                : 'Plans tailored to your business volume'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'ទូទាត់ប្រាក់យ៉ាងងាយស្រួលតាមរយៈ KHQR (Bakong, ABA, ACLEDA, Wing) ឬកាតធនាគារ។ មិនមានការកាត់ប្រាក់បង្កប់។'
                : 'Pay conveniently via KHQR (Bakong / ABA / ACLEDA / Wing) or card. No hidden setup fees.'}
            </p>
          </div>

          <div className={styles.pricingGrid}>
            {/* Free */}
            <div className={styles.priceCard}>
              <div>
                <div className={styles.priceTierName}>Free</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className={styles.priceAmount}>$0</span>
                  <span className={styles.pricePerMonth}>/ month</span>
                </div>
                <ul className={styles.priceFeaturesList}>
                  <li className={styles.priceFeatureItem}>✓ <strong>50 receipts</strong> / month</li>
                  <li className={styles.priceFeatureItem}>✓ 1 team member</li>
                  <li className={styles.priceFeatureItem}>✓ Standard OCR processing</li>
                  <li className={styles.priceFeatureItem}>✓ Telegram Bot access</li>
                  <li className={styles.priceFeatureItem}>✓ CSV & Excel exports</li>
                </ul>
              </div>
              <Link href="/login" className={styles.priceActionBtn}>
                Start Free
              </Link>
            </div>

            {/* Starter */}
            <div className={styles.priceCard}>
              <div>
                <div className={styles.priceTierName}>Starter</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className={styles.priceAmount}>$9</span>
                  <span className={styles.pricePerMonth}>/ month</span>
                </div>
                <ul className={styles.priceFeaturesList}>
                  <li className={styles.priceFeatureItem}>✓ <strong>300 receipts</strong> / month</li>
                  <li className={styles.priceFeatureItem}>✓ 2 team members</li>
                  <li className={styles.priceFeatureItem}>✓ Priority OCR speed</li>
                  <li className={styles.priceFeatureItem}>✓ Dual-currency NBC rates</li>
                  <li className={styles.priceFeatureItem}>✓ 6-month image archive</li>
                  <li className={styles.priceFeatureItem}>✓ Email & Telegram support</li>
                </ul>
              </div>
              <Link href="/login" className={styles.priceActionBtn}>
                Choose Starter
              </Link>
            </div>

            {/* Office (Popular) */}
            <div className={`${styles.priceCard} ${styles.priceCardPopular}`}>
              <div className={styles.popularBadge}>POPULAR</div>
              <div>
                <div className={styles.priceTierName}>Office</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className={styles.priceAmount}>$24</span>
                  <span className={styles.pricePerMonth}>/ month</span>
                </div>
                <ul className={styles.priceFeaturesList}>
                  <li className={styles.priceFeatureItem}>✓ <strong>1,200 receipts</strong> / month</li>
                  <li className={styles.priceFeatureItem}>✓ 5 team members</li>
                  <li className={styles.priceFeatureItem}>✓ Real-time instant OCR</li>
                  <li className={styles.priceFeatureItem}>✓ Duplicate fraud detection</li>
                  <li className={styles.priceFeatureItem}>✓ Role-based approvals</li>
                  <li className={styles.priceFeatureItem}>✓ Unlimited receipt archive</li>
                  <li className={styles.priceFeatureItem}>✓ Priority chat support</li>
                </ul>
              </div>
              <Link href="/login" className={styles.priceActionBtnSolid}>
                Start 14-Day Free Trial
              </Link>
            </div>

            {/* Business */}
            <div className={styles.priceCard}>
              <div>
                <div className={styles.priceTierName}>Business</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className={styles.priceAmount}>$59</span>
                  <span className={styles.pricePerMonth}>/ month</span>
                </div>
                <ul className={styles.priceFeaturesList}>
                  <li className={styles.priceFeatureItem}>✓ <strong>4,000 receipts</strong> / month</li>
                  <li className={styles.priceFeatureItem}>✓ 15 team members</li>
                  <li className={styles.priceFeatureItem}>✓ Multi-branch accounting</li>
                  <li className={styles.priceFeatureItem}>✓ Custom ledger categories</li>
                  <li className={styles.priceFeatureItem}>✓ Dedicated account manager</li>
                  <li className={styles.priceFeatureItem}>✓ REST API sync access</li>
                </ul>
              </div>
              <Link href="/login" className={styles.priceActionBtn}>
                Choose Business
              </Link>
            </div>

            {/* Enterprise */}
            <div className={styles.priceCard}>
              <div>
                <div className={styles.priceTierName}>Enterprise</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span className={styles.priceAmount} style={{ fontSize: 28 }}>Custom</span>
                </div>
                <ul className={styles.priceFeaturesList}>
                  <li className={styles.priceFeatureItem}>✓ <strong>Unlimited</strong> receipts</li>
                  <li className={styles.priceFeatureItem}>✓ Unlimited members</li>
                  <li className={styles.priceFeatureItem}>✓ On-premise or cloud option</li>
                  <li className={styles.priceFeatureItem}>✓ Custom GDT tax integrations</li>
                  <li className={styles.priceFeatureItem}>✓ Dedicated 24/7 SLA</li>
                  <li className={styles.priceFeatureItem}>✓ Custom training for staff</li>
                </ul>
              </div>
              <a href="mailto:support@komnottra.org" className={styles.priceActionBtn}>
                Contact Us
              </a>
            </div>
          </div>

          <div style={{ textAlign: 'center', marginTop: 24, fontSize: 13, color: '#8C8075' }}>
            🇰🇭 We accept <strong>KHQR (Bakong, ABA PAY, ACLEDA, Wing, Prince)</strong> and all major international credit cards.
          </div>
        </div>
      </section>

      {/* ================= SECURITY SECTION (DARK NAVY) ================= */}
      <section id="security" className={styles.securitySection}>
        <div className={styles.container}>
          <div style={{ textAlign: 'center', maxWidth: 720, margin: '0 auto 40px auto' }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: '#E8BA5A', textTransform: 'uppercase', marginBottom: 8 }}>
              DATA SECURITY & PRIVACY
            </div>
            <h2 style={{ fontSize: 36, fontWeight: 850, margin: '0 0 14px 0', letterSpacing: '-0.02em' }}>
              Your financial data stays yours
            </h2>
            <p style={{ fontSize: 15, color: '#CBD5E1', lineHeight: 1.6, margin: 0 }}>
              We understand that invoices and expense slips contain sensitive business and tax intelligence.
              Komnottra is engineered with strict privacy, zero AI data harvesting, and bank-grade safeguards.
            </p>
          </div>

          <div className={styles.securityGrid}>
            <div className={styles.securityCard}>
              <div style={{ fontSize: 24, marginBottom: 12 }}>🔒</div>
              <h4 className={styles.securityCardTitle}>Bank-Grade Encryption</h4>
              <p className={styles.securityCardDesc}>
                All receipt photos and financial records are encrypted using AES-256 at rest and TLS 1.3 in transit.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div style={{ fontSize: 24, marginBottom: 12 }}>🛡️</div>
              <h4 className={styles.securityCardTitle}>Zero AI Model Training</h4>
              <p className={styles.securityCardDesc}>
                Your receipts are never used to train public AI models. Your business data remains strictly isolated.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div style={{ fontSize: 24, marginBottom: 12 }}>👥</div>
              <h4 className={styles.securityCardTitle}>Role-Based Access</h4>
              <p className={styles.securityCardDesc}>
                Granular permission controls ensure drivers/staff can only submit, while managers and accountants approve.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div style={{ fontSize: 24, marginBottom: 12 }}>⚡</div>
              <h4 className={styles.securityCardTitle}>Data Sovereignty & Export</h4>
              <p className={styles.securityCardDesc}>
                Full ownership of your data at all times. Export your entire receipt archive or delete everything with one click.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= TESTIMONIALS ================= */}
      <section className={styles.testimonialsSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'បទពិសោធន៍អ្នកប្រើប្រាស់' : 'VOICES FROM PHNOM PENH'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm
                ? 'ជឿទុកចិត្តដោយក្រុមការងារហិរញ្ញវត្ថុនៅកម្ពុជា'
                : 'Loved by Cambodian finance teams'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'ស្វែងយល់ពីរបៀបដែល Komnottra ជួយអាជីវកម្មសន្សំពេលវេលា និងសម្រួលការងារប្រចាំថ្ងៃ។'
                : 'Here is what operations managers, accountants, and business owners say about Komnottra.'}
            </p>
          </div>

          <div className={styles.testimonialsGrid}>
            <div className={styles.testimonialCard}>
              <p className={styles.testimonialQuote}>
                &ldquo;Komnottra cut our weekly expense reporting time from 6 hours to less than 30 minutes. The automatic KHR/USD handling alone saved us from countless manual mistakes.&rdquo;
              </p>
              <div>
                <div className={styles.testimonialAuthor}>Sokha C.</div>
                <div style={{ fontSize: 12, color: '#8C8075' }}>Operations Manager · Café Chain (Phnom Penh)</div>
              </div>
            </div>

            <div className={styles.testimonialCard}>
              <p className={styles.testimonialQuote}>
                &ldquo;Our delivery drivers simply snap gas and vehicle maintenance slips via Telegram on the road. By evening, everything is already classified into our ledger.&rdquo;
              </p>
              <div>
                <div className={styles.testimonialAuthor}>Vicheka P.</div>
                <div style={{ fontSize: 12, color: '#8C8075' }}>Fleet Coordinator · Nationwide Courier Service</div>
              </div>
            </div>

            <div className={styles.testimonialCard}>
              <p className={styles.testimonialQuote}>
                &ldquo;As a freelance bookkeeper managing 12 SME clients in Cambodia, Komnottra has been a total game-changer. Month-end closing is now completely stress-free.&rdquo;
              </p>
              <div>
                <div className={styles.testimonialAuthor}>Dara M., CPA</div>
                <div style={{ fontSize: 12, color: '#8C8075' }}>Certified Public Accountant · BKK1</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= FAQ SECTION ================= */}
      <section id="faq" className={styles.faqSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              {isKm ? 'សំណួរញឹកញាប់' : 'FREQUENTLY ASKED QUESTIONS'}
            </div>
            <h2 className={styles.sectionMainTitle}>
              {isKm ? 'ចម្ងល់ទូទៅអំពី Komnottra' : 'Frequently Asked Questions'}
            </h2>
            <p className={styles.sectionDesc}>
              {isKm
                ? 'មានចម្ងល់បន្ថែម? ទាក់ទងមកកាន់ក្រុមការងាររបស់យើងតាមរយៈ Telegram ឬអ៊ីមែល។'
                : 'Have more questions? Contact our team on Telegram or via email at support@komnottra.org.'}
            </p>
          </div>

          <div className={styles.faqList}>
            {/* FAQ 1 */}
            <div className={styles.faqItem}>
              <button
                type="button"
                className={styles.faqQuestion}
                onClick={() => toggleFaq(0)}
              >
                <span>Does Komnottra accurately support receipts in Khmer?</span>
                <span>{openFaq === 0 ? '−' : '+'}</span>
              </button>
              {openFaq === 0 && (
                <div className={styles.faqAnswer}>
                  Yes! Our custom OCR model is specifically trained on Khmer typography, bilingual Khmer-English invoices, handwritten notes, and standard thermal printed slips used in Cambodian restaurants, supermarkets, and gas stations.
                </div>
              )}
            </div>

            {/* FAQ 2 */}
            <div className={styles.faqItem}>
              <button
                type="button"
                className={styles.faqQuestion}
                onClick={() => toggleFaq(1)}
              >
                <span>How does the dual-currency (KHR / USD) conversion work?</span>
                <span>{openFaq === 1 ? '−' : '+'}</span>
              </button>
              {openFaq === 1 && (
                <div className={styles.faqAnswer}>
                  Komnottra automatically identifies whether a receipt was issued in Riel or US Dollars. It pulls the official National Bank of Cambodia (NBC) daily reference rate and stores both currencies side-by-side so your books reconcile seamlessly with your Cambodian bank accounts (ABA, Wing, ACLEDA).
                </div>
              )}
            </div>

            {/* FAQ 3 */}
            <div className={styles.faqItem}>
              <button
                type="button"
                className={styles.faqQuestion}
                onClick={() => toggleFaq(2)}
              >
                <span>Can my drivers and staff submit receipts via Telegram?</span>
                <span>{openFaq === 2 ? '−' : '+'}</span>
              </button>
              {openFaq === 2 && (
                <div className={styles.faqAnswer}>
                  Yes. Each Komnottra workspace includes a connected Telegram Bot. Team members can snap receipt photos on the go and send them straight to Telegram without needing access to your full accounting dashboard.
                </div>
              )}
            </div>

            {/* FAQ 4 */}
            <div className={styles.faqItem}>
              <button
                type="button"
                className={styles.faqQuestion}
                onClick={() => toggleFaq(3)}
              >
                <span>How can I pay for paid subscription plans in Cambodia?</span>
                <span>{openFaq === 3 ? '−' : '+'}</span>
              </button>
              {openFaq === 3 && (
                <div className={styles.faqAnswer}>
                  We accept all Cambodian banking apps via KHQR (Bakong, ABA PAY, ACLEDA, Wing, Prince, etc.) as well as international Visa, Mastercard, and American Express credit cards.
                </div>
              )}
            </div>

            {/* FAQ 5 */}
            <div className={styles.faqItem}>
              <button
                type="button"
                className={styles.faqQuestion}
                onClick={() => toggleFaq(4)}
              >
                <span>Is my business financial data secure and private?</span>
                <span>{openFaq === 4 ? '−' : '+'}</span>
              </button>
              {openFaq === 4 && (
                <div className={styles.faqAnswer}>
                  Absolutely. All documents are encrypted with AES-256 at rest and TLS 1.3 in transit. We never share or sell your data, and your receipts are strictly isolated and never used to train public AI models.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ================= BOTTOM CTA BANNER ================= */}
      <section className={styles.bottomCtaSection}>
        <div className={styles.container}>
          <h2 className={styles.bottomCtaTitle}>
            {isKm
              ? 'ត្រៀមខ្លួនរួចរាល់ក្នុងការបញ្ឈប់ភាពរញ៉េរញ៉ៃនៃវិក្កយបត្រក្រដាស?'
              : 'Ready to stop drowning in paper receipts?'}
          </h2>
          <p className={styles.bottomCtaDesc}>
            {isKm
              ? 'ចូលរួមជាមួយអាជីវកម្មជាច្រើននៅកម្ពុជា ដែលសន្សំសំចៃពេលវេលារាប់ម៉ោងរៀងរាល់សប្តាហ៍។ មិនត្រូវការកាតធនាគារដើម្បីចាប់ផ្តើមទេ។'
              : 'Join Cambodian businesses that save hours every week on bookkeeping. No credit card required to start.'}
          </p>
          <div className={styles.bottomCtaButtons}>
            <Link
              href={isLoggedIn ? '/home' : '/login'}
              className={styles.bottomWhiteBtn}
            >
              {isLoggedIn
                ? isKm
                  ? 'ទៅកាន់ផ្ទាំងគ្រប់គ្រង →'
                  : 'Go to Dashboard →'
                : isKm
                ? 'ចាប់ផ្តើមសាកល្បងឥតគិតថ្លៃ →'
                : 'Start Free Trial →'}
            </Link>
            <a href="mailto:support@komnottra.org" className={styles.bottomOutlineBtn}>
              {isKm ? 'ទាក់ទងមកយើងខ្ញុំ' : 'Talk to our team'}
            </a>
          </div>
        </div>
      </section>

      {/* ================= FOOTER ================= */}
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerGrid}`}>
          {/* Brand Col */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ReceiptIcon size={20} />
              </div>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#FFFFFF' }}>
                Komnottra · <span className={styles.khmerFont}>កំណត់ត្រា</span>
              </span>
            </div>
            <p style={{ color: '#A89C8F', lineHeight: 1.6, maxWidth: 280, margin: 0, fontSize: 13 }}>
              Smart AI receipt capture and dual-currency bookkeeping automation. Proudly built for Cambodian businesses.
            </p>
          </div>

          {/* Col 1 */}
          <div>
            <div className={styles.footerColTitle}>Product</div>
            <ul className={styles.footerList}>
              <li><a href="#features">Features</a></li>
              <li><a href="#how-it-works">How it works</a></li>
              <li><a href="#pricing">Pricing</a></li>
              <li><Link href={isLoggedIn ? '/home' : '/login'}>Dashboard</Link></li>
              <li><a href="#telegram">Telegram Bot</a></li>
            </ul>
          </div>

          {/* Col 2 */}
          <div>
            <div className={styles.footerColTitle}>Cambodia</div>
            <ul className={styles.footerList}>
              <li><a href="#features">Dual-Currency (KHR/USD)</a></li>
              <li><a href="#features">NBC Exchange Rates</a></li>
              <li><a href="#features">GDT Tax Invoices</a></li>
              <li><a href="#pricing">KHQR Payments</a></li>
            </ul>
          </div>

          {/* Col 3 */}
          <div>
            <div className={styles.footerColTitle}>Contact & Security</div>
            <ul className={styles.footerList}>
              <li><a href="mailto:support@komnottra.org">support@komnottra.org</a></li>
              <li><a href="#security">Privacy & Encryption</a></li>
              <li><a href="#security">Zero AI Data Training</a></li>
              <li><span>Phnom Penh, Cambodia</span></li>
            </ul>
          </div>
        </div>

        <div className={`${styles.container} ${styles.footerBottom}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              © {new Date().getFullYear()} Komnottra (<span className={styles.khmerFont}>កំណត់ត្រា</span>). All rights reserved.
            </div>
            <div style={{ display: 'flex', gap: 20 }}>
              <a href="#security" style={{ color: '#8C8075', textDecoration: 'none' }}>Privacy</a>
              <a href="#security" style={{ color: '#8C8075', textDecoration: 'none' }}>Terms</a>
              <a href="#security" style={{ color: '#8C8075', textDecoration: 'none' }}>Security</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

