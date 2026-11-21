'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Banknote,
  Building2,
  Check,
  Coffee,
  FileSpreadsheet,
  Fuel,
  KeyRound,
  Lock,
  Receipt,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import type { Plan } from '@/types';
import styles from './landing.module.css';
import { CONTACT_EMAIL } from '@/lib/contact';

function receiptsLine(plan: Plan) {
  if (plan.receipts === null) {
    // No number in plans.py: Enterprise is agreed per customer; otherwise it's truly unlimited.
    return plan.price === null ? <><strong>Custom</strong> number of receipts</> : <><strong>Unlimited</strong> receipts</>;
  }
  return (
    <><strong>{plan.receipts.toLocaleString('en-US')} receipts</strong> / month</>
  );
}

function workspacesLine(plan: Plan) {
  // Enterprise has no fixed number: it's agreed with each customer.
  if (plan.workspaces === null) return plan.price === null ? 'Custom number of workspaces' : 'Unlimited workspaces';
  return `${plan.workspaces} workspace${plan.workspaces === 1 ? '' : 's'}`;
}

function usersLine(plan: Plan) {
  if (plan.users === null) return 'Unlimited team members';
  return `${plan.users} team member${plan.users === 1 ? '' : 's'}`;
}

/**
 * One pricing card, drawn from backend/app/core/plans.py. With online payment, paid plans
 * are chosen in the app (Settings, after signing in); otherwise, and for Enterprise, by email.
 */
function PriceCard({ plan, onlinePayment, isLoggedIn }: { plan: Plan; onlinePayment: boolean; isLoggedIn: boolean }) {
  const isFree = plan.price === 0;
  const buyInApp = onlinePayment && plan.price !== null && !isFree;
  return (
    <div className={`${styles.priceCard} ${plan.popular ? styles.priceCardPopular : ''}`}>
      {plan.popular && <div className={styles.popularBadge}>POPULAR</div>}
      <div>
        <div className={styles.priceTierName}>{plan.name}</div>
        <div className={styles.priceRow}>
          {plan.price === null ? (
            <span className={`${styles.priceAmount} ${styles.priceAmountWord}`}>Custom</span>
          ) : (
            <>
              <span className={styles.priceAmount}>${plan.price}</span>
              <span className={styles.pricePerMonth}>/ month</span>
            </>
          )}
        </div>
        <ul className={styles.priceFeaturesList}>
          <li className={styles.priceFeatureItem}><Check size={14} strokeWidth={3} className={styles.priceCheck} aria-hidden="true" /> <span>{receiptsLine(plan)}</span></li>
          <li className={styles.priceFeatureItem}><Check size={14} strokeWidth={3} className={styles.priceCheck} aria-hidden="true" /> <span>{workspacesLine(plan)}</span></li>
          <li className={styles.priceFeatureItem}><Check size={14} strokeWidth={3} className={styles.priceCheck} aria-hidden="true" /> <span>{usersLine(plan)}</span></li>
          {plan.features.map((feature) => (
            <li key={feature} className={styles.priceFeatureItem}><Check size={14} strokeWidth={3} className={styles.priceCheck} aria-hidden="true" /> <span>{feature}</span></li>
          ))}
        </ul>
      </div>
      {isFree ? (
        <Link href="/login" className={styles.priceActionBtn}>
          Start Free
        </Link>
      ) : buyInApp ? (
        <Link href={isLoggedIn ? '/settings#plan' : '/login'} className={styles.priceActionBtn}>
          Choose {plan.name}
        </Link>
      ) : (
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${plan.name} plan`)}`}
          className={styles.priceActionBtn}
        >
          Contact Us
        </a>
      )}
    </div>
  );
}

export default function LandingPage({ plans, onlinePayment }: { plans: Plan[] | null; onlinePayment: boolean }) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    // Check if user already has an active session
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated && data.user) {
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

  return (
    <div className={styles.page}>
      {/* ================= STICKY NAVBAR ================= */}
      <header className={styles.navbar}>
        <div className={`${styles.container} ${styles.navInner}`}>
          {/* Logo */}
          <Link href="/" className={styles.brandLink}>
            <div className={styles.brandMark}>
              <ReceiptIcon size={24} />
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>
                Komnottra
              </span>
              <span className={`${styles.khmerFont} ${styles.brandKhmer}`}>
                កំណត់ត្រា
              </span>
            </div>
          </Link>

          {/* Nav Links */}
          <nav className={styles.navLinks}>
            <a href="#features" className={styles.navLink}>
              Features
            </a>
            <a href="#how-it-works" className={styles.navLink}>
              How it works
            </a>
            <a href="#pricing" className={styles.navLink}>
              Pricing
            </a>
            <a href="#security" className={styles.navLink}>
              Security
            </a>
            <a href="#faq" className={styles.navLink}>
              FAQ
            </a>
          </nav>

          {/* Nav Actions */}
          <div className={styles.navRight}>
            {isLoggedIn ? (
              <Link href="/home" className={styles.startFreeBtn}>
                Go to Dashboard →
              </Link>
            ) : (
              <>
                <Link href="/login" className={styles.loginBtn}>
                  Log in
                </Link>
                <Link href="/login" className={styles.startFreeBtn}>
                  Start free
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
            <h1 className={styles.heroTitle}>
              Snap a receipt. <br />
              <span className={styles.accentBrand}>Get clean books.</span>
            </h1>

            <p className={styles.heroSubtitle}>
              Komnottra turns paper receipts, invoices and payment screenshots into clean, dual-currency records in seconds. Built for Cambodian businesses, NGOs and bookkeepers.
            </p>

            <div className={styles.heroActions}>
              <Link href={isLoggedIn ? '/home' : '/login'} className={styles.primaryCta}>
                {isLoggedIn ? 'Go to Dashboard →' : 'Get started →'}
              </Link>
            </div>

            <div className={styles.heroKhmerMotto}>
              កំណត់ត្រា — ត្រឹមត្រូវ លឿន ស្រួល
            </div>
          </div>

          {/* Right Column: Live Interactive Mockup Card */}
          <div className={styles.heroRight}>
            <div className={styles.previewApprovalCard}>
              <div className={styles.previewHeader}>
                <div className={styles.previewHeadLeft}>
                  <span className={styles.previewHeaderTitle}>Approvals</span>
                  <span className={styles.previewBadgeNew}>3 Pending</span>
                </div>
                <span className={styles.previewExample}>Example</span>
              </div>

              {/* Receipt Items Mockup */}
              <div className={styles.previewReceiptList}>
                {/* Item 1 */}
                <div className={styles.previewReceiptItem}>
                  <div className={styles.previewItemLeft}>
                    <div className={styles.previewIconBox}><Coffee size={16} aria-hidden="true" /></div>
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
                    <div className={styles.previewIconBox}><Fuel size={16} aria-hidden="true" /></div>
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
                    <div className={styles.previewIconBox}><ShoppingCart size={16} aria-hidden="true" /></div>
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

              {/* Stats Bar */}
              <div className={styles.previewStatsGrid}>
                <div className={styles.previewStatBox}>
                  <div className={styles.previewStatLabel}>THIS MONTH</div>
                  <div className={styles.previewStatVal}>$1,428.50</div>
                  <div className={styles.previewStatSub}>≈ 5,714,000 ៛</div>
                </div>
                <div className={styles.previewStatBox}>
                  <div className={styles.previewStatLabel}>RECEIPTS</div>
                  <div className={styles.previewStatVal}>142</div>
                  <div className={styles.previewStatSub}>3 waiting for approval</div>
                </div>
              </div>

              <div className={styles.previewCaption}>
                * Example data for illustration.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= BURGUNDY STAT BAR ================= */}
      <section className={styles.burgundyBar}>
        <div className={`${styles.container} ${styles.burgundyGrid}`}>
          <div className={styles.statItem}>
            <div className={styles.statNum}>ខ្មែរ + EN</div>
            <div className={styles.statDesc}>
              AI reads Khmer, English and mixed receipts
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>KHR + USD</div>
            <div className={styles.statDesc}>
              Both currencies on every receipt, at your exchange rate
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>GDT</div>
            <div className={styles.statDesc}>
              Monthly purchase and sales records in Excel
            </div>
          </div>

          <div className={styles.statItem}>
            <div className={styles.statNum}>Free</div>
            <div className={styles.statDesc}>
              30 receipts every month, no credit card needed
            </div>
          </div>
        </div>
      </section>

      {/* ================= SOCIAL PROOF CHIPS ================= */}
      <section className={styles.socialProofSection}>
        <div className={styles.container}>
          <div className={styles.socialProofLabel}>
            BUILT FOR CAMBODIAN SMES, CAFÉS, RESTAURANTS, LOGISTICS, NGOS & BOOKKEEPERS
          </div>
          <div className={styles.chipsRow}>
            <span className={styles.chipItem}>Restaurants & Cafés</span>
            <span className={styles.chipItem}>Logistics & Couriers</span>
            <span className={styles.chipItem}>Retail & Wholesale</span>
            <span className={styles.chipItem}>NGOs & Non-Profits</span>
            <span className={styles.chipItem}>Bookkeeping Agencies</span>
          </div>
          <div className={styles.hackathonNote}>
            Tailored for Cambodian GDT invoicing and tax practices
          </div>
        </div>
      </section>

      {/* ================= FEATURES SECTION ================= */}
      <section id="features" className={styles.featuresSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              WHAT IT DOES
            </div>
            <h2 className={styles.sectionMainTitle}>
              Built for how business is done in Cambodia
            </h2>
            <p className={styles.sectionDesc}>
              Stop typing thermal paper receipts into Excel. Komnottra takes you from a photo to a tax-ready spreadsheet.
            </p>
          </div>

          {/* Feature 1: Smart receipt capture */}
          <div className={styles.featureRow}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>01 · KHMER & ENGLISH AI READING</div>
              <h3 className={styles.featureTitle}>
                Snap a photo, upload from your gallery, or use your webcam
              </h3>
              <p className={styles.sectionDesc}>
                AI reads Khmer, English and mixed receipts, including thermal slips, tax invoices and payment screenshots. You check the result before anything is saved.
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Fields filled in for you:</strong> Vendor, date, receipt number, vendor TIN, VAT, total and every line item.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Many at once:</strong> Upload a whole batch of photos and review them one by one.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Works on your phone:</strong> Take the photo straight from your phone&apos;s camera.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>What the AI reads</span>
                <span className={styles.mockupBadge}>Example</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Vendor / <span className={styles.khmerFont}>អាជីវកម្ម</span></span>
                <span className={styles.mockupValue}>Brown Coffee Co., Ltd</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Invoice Date</span>
                <span className={styles.mockupValue}>06 Nov 2026</span>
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
                <div className={styles.mockupTotalRow}>
                  <span className={styles.mockupTotalLabel}>Total</span>
                  <span className={styles.mockupTotalValue}>KHR 18,200 ($4.55)</span>
                </div>
                <span className={styles.mockupNote}>Currency detected: KHR · Converted at your rate of 4,000 KHR/USD</span>
              </div>
            </div>
          </div>

          {/* Feature 2: Dual currency */}
          <div className={`${styles.featureRow} ${styles.featureRowReverse}`}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>02 · RIEL & DOLLARS</div>
              <h3 className={styles.featureTitle}>
                KHR and USD side by side
              </h3>
              <p className={styles.sectionDesc}>
                Cambodia runs on two currencies. Komnottra detects whether a receipt is in Riel or US Dollars and shows both amounts everywhere.
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Your exchange rate:</strong> Set it once for your business and every receipt is converted with it.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Items check:</strong> Warns you when the line items don&apos;t add up to the receipt total.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Income too:</strong> Record sales as well as expenses, each in its own colour.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Both currencies</span>
                <span className={styles.mockupBadgeBurgundy}>Example</span>
              </div>
              <div className={styles.mockupGrid2}>
                <div className={styles.currencyBox}>
                  <div className={styles.currencyBoxLabel}>ON THE RECEIPT</div>
                  <div className={`${styles.currencyBoxValue} ${styles.accentBrand}`}>$25.00</div>
                  <div className={`${styles.currencyBoxSub} ${styles.textSuccess}`}>Billed in USD</div>
                </div>
                <div className={styles.currencyBox}>
                  <div className={styles.currencyBoxLabel}>IN RIEL</div>
                  <div className={styles.currencyBoxValue}>100,000 <span className={styles.khmerFont}>៛</span></div>
                  <div className={styles.currencyBoxSub}>@ 4,000 KHR/USD</div>
                </div>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Exchange rate</span>
                <span className={styles.mockupValue}>4,000 · set by the owner</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Items check</span>
                <span className={styles.mockupOk}><Check size={14} strokeWidth={3} aria-hidden="true" /> Items add up to the total</span>
              </div>
            </div>
          </div>

          {/* Feature 3: Approvals */}
          <div className={styles.featureRow}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>03 · REVIEW & APPROVALS</div>
              <h3 className={styles.featureTitle}>
                Nothing counts until an owner approves it
              </h3>
              <p className={styles.sectionDesc}>
                Staff submit receipts. Owners see the photo next to the extracted data, fix anything that&apos;s off, then approve or reject.
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Owner and member roles:</strong> Members submit receipts; owners approve them and manage the team.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Categories & departments:</strong> Use your own lists to sort spending the way your business does.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Who did what:</strong> Every receipt records who submitted it and who approved it.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Approval queue</span>
                <span className={styles.mockupBadge}>Example</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Department</span>
                <span className={styles.mockupValue}>Operations</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Category / <span className={styles.khmerFont}>ប្រភេទ</span></span>
                <span className={styles.mockupValue}>Meals</span>
              </div>
              <div className={styles.mockupRow}>
                <span className={styles.mockupLabel}>Submitted by</span>
                <span className={styles.mockupValue}>Sokha (Member)</span>
              </div>
              <div className={styles.statusWaiting}>
                <span className={styles.statusWaitingIcon}>⏳</span>
                <span className={styles.statusWaitingText}>
                  Waiting for an owner to approve
                </span>
              </div>
            </div>
          </div>

          {/* Feature 4: Exports */}
          <div className={`${styles.featureRow} ${styles.featureRowReverse}`}>
            <div className={styles.featureContent}>
              <div className={styles.featureIndex}>04 · EXCEL EXPORTS</div>
              <h3 className={styles.featureTitle}>
                Excel reports ready for your tax filing
              </h3>
              <p className={styles.sectionDesc}>
                Download your approved receipts as Excel files, laid out for the GDT monthly records and your own bookkeeping.
              </p>
              <ul className={styles.featureList}>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>GDT monthly records:</strong> Purchase record for expenses, sales record for income.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Expense ledger:</strong> All receipts with VAT, both currencies, category and department.
                  </span>
                </li>
                <li className={styles.featureListItem}>
                  <span className={styles.checkBullet} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  <span>
                    <strong>Photo archive:</strong> The original photo of every receipt stays in Komnottra.
                  </span>
                </li>
              </ul>
            </div>

            <div className={styles.featureMockupCard}>
              <div className={styles.mockupHeader}>
                <span className={styles.mockupTitle}>Export</span>
                <span className={styles.mockupBadgeBurgundy}>Excel (.xlsx)</span>
              </div>
              <div className={styles.exportList}>
                <div className={`${styles.exportRow} ${styles.exportRowDefault}`}>
                  <div className={styles.exportRowMain}>
                    <span className={styles.exportIcon}><FileSpreadsheet size={18} aria-hidden="true" /></span>
                    <div>
                      <div className={styles.exportName}>Expense ledger</div>
                      <div className={styles.exportDesc}>Both currencies + VAT breakdown</div>
                    </div>
                  </div>
                  <span className={styles.exportBadge}>
                    Default
                  </span>
                </div>

                <div className={styles.exportRow}>
                  <div className={styles.exportRowMain}>
                    <span className={styles.exportIcon}><Receipt size={18} aria-hidden="true" /></span>
                    <div>
                      <div className={styles.exportName}>GDT Purchase Record</div>
                      <div className={styles.exportDesc}>Approved expenses for one month</div>
                    </div>
                  </div>
                  <span className={styles.exportAction}>Download</span>
                </div>

                <div className={styles.exportRow}>
                  <div className={styles.exportRowMain}>
                    <span className={styles.exportIcon}><Banknote size={18} aria-hidden="true" /></span>
                    <div>
                      <div className={styles.exportName}>GDT Sales Record</div>
                      <div className={styles.exportDesc}>Approved income for one month</div>
                    </div>
                  </div>
                  <span className={styles.exportAction}>Download</span>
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
              FOUR STEPS
            </div>
            <h2 className={styles.sectionMainTitle}>
              How Komnottra works
            </h2>
            <p className={styles.sectionDesc}>
              No accounting software to learn. Sign in with Google, name your business, and start scanning.
            </p>
          </div>

          <div className={styles.howItWorksGrid}>
            {/* Step 1 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>1</div>
              <h4 className={styles.howStepTitle}>
                Snap or upload
              </h4>
              <p className={styles.howStepDesc}>
                Take a photo with your phone or webcam, or upload photos and PDF invoices, one or many at a time.
              </p>
            </div>

            {/* Step 2 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>2</div>
              <h4 className={styles.howStepTitle}>
                AI reads it
              </h4>
              <p className={styles.howStepDesc}>
                In a few seconds the vendor, date, line items, VAT and total are filled in, in Riel or Dollars.
              </p>
            </div>

            {/* Step 3 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>3</div>
              <h4 className={styles.howStepTitle}>
                Review & approve
              </h4>
              <p className={styles.howStepDesc}>
                Check the photo next to the fields, fix anything, and an owner approves it.
              </p>
            </div>

            {/* Step 4 */}
            <div className={styles.howStepCard}>
              <div className={styles.howStepNum}>4</div>
              <h4 className={styles.howStepTitle}>
                Export to Excel
              </h4>
              <p className={styles.howStepDesc}>
                Download your expense ledger or the GDT monthly purchase and sales records.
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
              BEFORE & AFTER
            </div>
            <h2 className={styles.sectionMainTitle}>
              Paper receipts vs. Komnottra
            </h2>
            <p className={styles.sectionDesc}>
              What changes when you stop typing receipts by hand.
            </p>
          </div>

          <div className={styles.comparisonCard}>
            <table className={styles.compTable}>
              <thead>
                <tr>
                  <th className={styles.compColTask}>Task</th>
                  <th className={styles.compColHand}>By hand</th>
                  <th className={styles.compColUs}>With Komnottra</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={styles.compColFeature}>Data entry</td>
                  <td className={styles.compColBefore}>
                    Typing every receipt into Excel
                  </td>
                  <td className={styles.compColAfter}>
                    AI fills in the fields; you just check them
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Riel & Dollars</td>
                  <td className={styles.compColBefore}>
                    Converting by hand, rounding mistakes
                  </td>
                  <td className={styles.compColAfter}>
                    Both amounts shown automatically at your rate
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Keeping receipts</td>
                  <td className={styles.compColBefore}>
                    Boxes of fading thermal paper, lost slips
                  </td>
                  <td className={styles.compColAfter}>
                    Every original photo kept with its record
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Approvals</td>
                  <td className={styles.compColBefore}>
                    Chasing staff for slips and signatures
                  </td>
                  <td className={styles.compColAfter}>
                    Staff submit, owners approve in one place
                  </td>
                </tr>
                <tr>
                  <td className={styles.compColFeature}>Month-end</td>
                  <td className={styles.compColBefore}>
                    Days of building the GDT records
                  </td>
                  <td className={styles.compColAfter}>
                    Download the monthly Excel records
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
              PRICING
            </div>
            <h2 className={styles.sectionMainTitle}>
              Start free, upgrade when you need more
            </h2>
            <p className={styles.sectionDesc}>
              Plans are monthly, from the day you start. Receipts are shared by all your workspaces and reset
              on that day each month.{' '}
              {onlinePayment
                ? 'Pay by KHQR with any Cambodian bank app, and upgrade any time for just the difference.'
                : 'To upgrade, email us and we’ll set up your plan.'}
            </p>
          </div>

          {plans && plans.length > 0 ? (
            <div className={styles.pricingGrid}>
              {plans.map((plan) => (
                <PriceCard key={plan.key} plan={plan} onlinePayment={onlinePayment} isLoggedIn={isLoggedIn} />
              ))}
            </div>
          ) : (
            <div className={styles.sectionHeadingCenter}>
              <p className={styles.sectionDesc}>
                Plans start free. Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> for pricing.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ================= SECURITY SECTION (DARK NAVY) ================= */}
      <section id="security" className={styles.securitySection}>
        <div className={styles.container}>
          <div className={styles.securityHead}>
            <div className={styles.securityPreTitle}>
              DATA & PRIVACY
            </div>
            <h2 className={styles.securityTitle}>
              Your financial data stays yours
            </h2>
            <p className={styles.securityDesc}>
              Receipts hold sensitive business and tax information. Here is how Komnottra looks after it.
            </p>
          </div>

          <div className={styles.securityGrid}>
            <div className={styles.securityCard}>
              <div className={styles.securityIcon}><Lock size={22} aria-hidden="true" /></div>
              <h4 className={styles.securityCardTitle}>Encrypted connection</h4>
              <p className={styles.securityCardDesc}>
                Everything between your device and Komnottra travels over HTTPS.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div className={styles.securityIcon}><Building2 size={22} aria-hidden="true" /></div>
              <h4 className={styles.securityCardTitle}>Private to your business</h4>
              <p className={styles.securityCardDesc}>
                Each business has its own workspace. Only the people you invite can see its receipts.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div className={styles.securityIcon}><Users size={22} aria-hidden="true" /></div>
              <h4 className={styles.securityCardTitle}>Owner & member roles</h4>
              <p className={styles.securityCardDesc}>
                Members submit receipts. Only owners approve them, change settings and manage the team.
              </p>
            </div>

            <div className={styles.securityCard}>
              <div className={styles.securityIcon}><KeyRound size={22} aria-hidden="true" /></div>
              <h4 className={styles.securityCardTitle}>Sign in with Google</h4>
              <p className={styles.securityCardDesc}>
                No new password to remember, and Komnottra never stores one.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= FAQ SECTION ================= */}
      <section id="faq" className={styles.faqSection}>
        <div className={styles.container}>
          <div className={styles.sectionHeadingCenter}>
            <div className={styles.sectionPreTitle}>
              FAQ
            </div>
            <h2 className={styles.sectionMainTitle}>
              Frequently Asked Questions
            </h2>
            <p className={styles.sectionDesc}>
              Have more questions? Email us at {CONTACT_EMAIL}.
            </p>
          </div>

          <div className={styles.faqList}>
            {[
              {
                q: 'Does Komnottra read receipts in Khmer?',
                a: 'Yes. The AI reads Khmer, English and mixed receipts, including thermal slips, tax invoices and payment screenshots. You always see the result next to the photo and can correct anything before it is saved.',
              },
              {
                q: 'How does the KHR / USD conversion work?',
                a: 'Komnottra detects whether a receipt is in Riel or US Dollars. The workspace owner sets the exchange rate once, and every receipt shows both amounts using that rate.',
              },
              {
                q: 'Can my staff submit receipts?',
                a: 'Yes. Invite them by email as members. Members scan and submit receipts; owners review, approve or reject them, and manage the team. The Free plan includes one person; paid plans have unlimited team members.',
              },
              {
                q: 'How do I upgrade my plan?',
                a: onlinePayment
                  ? 'Sign in, open Settings and choose a plan, then pay by scanning the KHQR with ABA, ACLEDA, Wing or any Cambodian bank app. Your plan starts straight away. Plans are paid monthly from the day they start, and your receipts reset on that day each month. Upgrading mid-month costs only the difference for the days left; a cheaper plan starts from your next billing date. For Enterprise, email ' + CONTACT_EMAIL + '.'
                  : `Email ${CONTACT_EMAIL} with your business name and the plan you want, and we will set it up for you. Plans are paid monthly from the day they start, and your receipts reset on that day each month. Upgrading mid-month costs only the difference for the days left.`,
              },
              {
                q: 'What can I export?',
                a: 'An Excel expense ledger with VAT and both currencies, plus the GDT monthly purchase record (expenses) and sales record (income) for approved receipts.',
              },
            ].map((item, i) => (
              <div key={item.q} className={styles.faqItem}>
                <button type="button" className={styles.faqQuestion} onClick={() => toggleFaq(i)}>
                  <span>{item.q}</span>
                  <span>{openFaq === i ? '−' : '+'}</span>
                </button>
                {openFaq === i && <div className={styles.faqAnswer}>{item.a}</div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= BOTTOM CTA BANNER ================= */}
      <section className={styles.bottomCtaSection}>
        <div className={styles.container}>
          <h2 className={styles.bottomCtaTitle}>
            Ready to stop drowning in paper receipts?
          </h2>
          <p className={styles.bottomCtaDesc}>
            Start on the Free plan. No credit card needed.
          </p>
          <div className={styles.bottomCtaButtons}>
            <Link
              href={isLoggedIn ? '/home' : '/login'}
              className={styles.bottomWhiteBtn}
            >
              {isLoggedIn ? 'Go to Dashboard →' : 'Start free →'}
            </Link>
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.bottomOutlineBtn}>
              Talk to our team
            </a>
          </div>
        </div>
      </section>

      {/* ================= FOOTER ================= */}
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerGrid}`}>
          {/* Brand Col */}
          <div>
            <div className={styles.footerBrand}>
              <div className={styles.footerBrandMark}>
                <ReceiptIcon size={20} />
              </div>
              <span className={styles.footerBrandName}>
                Komnottra · <span className={styles.khmerFont}>កំណត់ត្រា</span>
              </span>
            </div>
            <p className={styles.footerTagline}>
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
            </ul>
          </div>

          {/* Col 2 */}
          <div>
            <div className={styles.footerColTitle}>Cambodia</div>
            <ul className={styles.footerList}>
              <li><a href="#features">Riel & Dollars (KHR/USD)</a></li>
              <li><a href="#features">Khmer & English receipts</a></li>
              <li><a href="#features">GDT monthly records</a></li>
            </ul>
          </div>

          {/* Col 3 */}
          <div>
            <div className={styles.footerColTitle}>Contact & Security</div>
            <ul className={styles.footerList}>
              <li><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></li>
              <li><a href="#security">Data & privacy</a></li>
              <li><a href="#faq">FAQ</a></li>
              <li><span>Phnom Penh, Cambodia</span></li>
            </ul>
          </div>
        </div>

        <div className={`${styles.container} ${styles.footerBottom}`}>
          <div className={styles.footerBottomRow}>
            <div>
              © {new Date().getFullYear()} Komnottra (<span className={styles.khmerFont}>កំណត់ត្រា</span>). All rights reserved.
            </div>
            <div className={styles.footerLinks}>
              <a href="#security" className={styles.footerLink}>Data & privacy</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
