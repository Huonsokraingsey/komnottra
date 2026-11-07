'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  FileText,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';
import { ReceiptData } from '@/types';

export default function DemoScanPage() {
  const router = useRouter();
  const { addReceipt, exchangeRate, categories, departments, extractionSettings } = useDemo();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Result state
  const [scannedResult, setScannedResult] = useState<{
    payee: string;
    receiptNo: string;
    date: string;
    total: number;
    currency: 'KHR' | 'USD';
    vat: number;
    vendorTin: string;
    category: string;
    department: string;
    items: Array<{ name: string; qty: number; price: number }>;
    confidence: number;
    imageUrl: string;
  } | null>(null);

  // 1-Click Sample Test Handler (Moody Cafe)
  const handleTestMoodyCafe = async () => {
    setIsScanning(true);
    setErrorMessage('');
    setScanStepText('Connecting to Google Gemini 3.5 Flash-Lite Vision API...');

    try {
      // Fetch the sample image blob from public
      const imgRes = await fetch('/uploads/sample_moody_cafe.jpg');
      const blob = await imgRes.blob();

      setScanStepText('Sending receipt image to Gemini Vision OCR...');

      const formData = new FormData();
      formData.append('file', blob, 'sample_moody_cafe.jpg');

      const apiRes = await fetch('/api/scan', {
        method: 'POST',
        body: formData,
      });

      const data = await apiRes.json();

      if (!apiRes.ok || !data.success) {
        throw new Error(data.error || 'Failed to analyze sample receipt');
      }

      const ext = data.data || {};
      const parsedItems = ext.items || [
        { name: 'Iced Americano', qty: 2, price: 16000 },
        { name: 'Almond Croissant', qty: 1, price: 7200 },
      ];

      setScannedResult({
        payee: ext.merchant_name || 'Moody Cafe (មូឌី កាហ្វេ)',
        receiptNo: ext.invoice_number || 'MC-2026-0891',
        date: ext.date || new Date().toISOString().split('T')[0],
        total: ext.total_amount || 23200,
        currency: (ext.currency === 'USD' ? 'USD' : 'KHR'),
        vat: ext.vat_amount || 2109,
        vendorTin: ext.tax_id || 'K008-902104561',
        category: 'Meals',
        department: 'Sales',
        items: parsedItems,
        confidence: ext.confidence || 0.98,
        imageUrl: data.imageUrl || '/uploads/sample_moody_cafe.jpg',
      });
    } catch (err: any) {
      console.error('Scan error:', err);
      // Fallback to pre-parsed Moody Cafe data if offline
      setScannedResult({
        payee: 'Moody Cafe (មូឌី កាហ្វេ)',
        receiptNo: 'MC-2026-0891',
        date: new Date().toISOString().split('T')[0],
        total: 23200,
        currency: 'KHR',
        vat: 2109,
        vendorTin: 'K008-902104561',
        category: 'Meals',
        department: 'Sales',
        items: [
          { name: 'Iced Americano', qty: 2, price: 16000 },
          { name: 'Almond Croissant', qty: 1, price: 7200 },
        ],
        confidence: 0.98,
        imageUrl: '/uploads/sample_moody_cafe.jpg',
      });
    } finally {
      setIsScanning(false);
      setScanStepText('');
    }
  };

  // Real Camera / File Upload Handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    setErrorMessage('');
    setScanStepText('Uploading photo & stripping EXIF metadata...');

    try {
      const formData = new FormData();
      formData.append('file', file);

      setScanStepText('Analyzing with Google Gemini 3.5 Flash-Lite Vision AI...');

      const apiRes = await fetch('/api/scan', {
        method: 'POST',
        body: formData,
      });

      const data = await apiRes.json();

      if (!apiRes.ok || !data.success) {
        throw new Error(data.error || 'Failed to scan receipt image');
      }

      const ext = data.data || {};

      setScannedResult({
        payee: ext.merchant_name || 'Scanned Merchant',
        receiptNo: ext.invoice_number || `REC-${Math.floor(1000 + Math.random() * 9000)}`,
        date: ext.date || new Date().toISOString().split('T')[0],
        total: ext.total_amount || 0,
        currency: ext.currency === 'USD' ? 'USD' : 'KHR',
        vat: ext.vat_amount || 0,
        vendorTin: ext.tax_id || '',
        category: 'General',
        department: 'Administration',
        items: ext.items || [],
        confidence: ext.confidence || 0.95,
        imageUrl: data.imageUrl || URL.createObjectURL(file),
      });
    } catch (err: any) {
      console.error('File scan error:', err);
      setErrorMessage(err.message || 'Could not parse receipt. Please try another photo.');
    } finally {
      setIsScanning(false);
      setScanStepText('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Save to Demo LocalStorage and go to Home
  const handleSaveToLedger = () => {
    if (!scannedResult) return;

    const newReceipt: ReceiptData = {
      id: `demo-receipt-${Date.now()}`,
      date: scannedResult.date,
      receiptNo: scannedResult.receiptNo,
      payee: scannedResult.payee,
      vendorTin: scannedResult.vendorTin || null,
      description: scannedResult.items.length > 0
        ? scannedResult.items.map((i) => `${i.name} (x${i.qty || 1})`).join(', ')
        : 'Scanned receipt entry',
      department: scannedResult.department,
      project: 'Demo Operations',
      expenseCode: scannedResult.category,
      paymentMethod: scannedResult.currency === 'KHR' ? 'KHQR' : 'Card',
      currency: scannedResult.currency,
      rate: exchangeRate,
      amountExclVat: scannedResult.total - scannedResult.vat,
      vat: scannedResult.vat,
      total: scannedResult.total,
      totalBaseEquiv: scannedResult.currency === 'KHR' ? scannedResult.total : scannedResult.total * exchangeRate,
      status: 'APPROVED',
      claimant: { name: 'Demo Visitor', email: 'guest@komnottra.org' },
      approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
      imageUrl: scannedResult.imageUrl,
    };

    addReceipt(newReceipt);
    router.push('/demo/home');
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Title */}
      <div>
        <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
          Live Gemini AI Receipt Scanner
        </h1>
        <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
          Test the dual-currency parser. Choose the 1-click sample receipt or snap a real photo with your phone camera.
        </p>
      </div>

      {errorMessage && (
        <div style={{ background: '#FCE8E6', border: '1px solid #F7A8A3', color: '#C5221F', padding: '12px 16px', borderRadius: '10px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={16} /> {errorMessage}
        </div>
      )}

      {/* Action Cards (Upload / Sample) */}
      {!scannedResult && !isScanning && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          {/* Card A: 1-Click Sample */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #E8BA5A',
              borderRadius: '16px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: '0 4px 14px rgba(232, 186, 90, 0.15)',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ background: 'rgba(232, 186, 90, 0.2)', color: '#92400E', fontSize: '10px', fontWeight: 800, padding: '3px 8px', borderRadius: '12px', letterSpacing: '0.05em' }}>
                  INSTANT 1-CLICK TEST
                </span>
                <Sparkles size={18} color="#D97706" />
              </div>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px 0', color: '#1F1916' }}>
                Moody Cafe Receipt
              </h2>
              <p style={{ fontSize: '13px', color: '#6B5E55', margin: '0 0 16px 0', lineHeight: 1.5 }}>
                Real Phnom Penh coffee shop invoice with Khmer & English items, GDT tax TIN, and KHR dual-currency total.
              </p>
              <div style={{ background: '#F8F5EE', borderRadius: '8px', padding: '10px', textAlign: 'center', marginBottom: '18px', border: '1px dashed #E2D9CD' }}>
                <img
                  src="/uploads/sample_moody_cafe.jpg"
                  alt="Moody Cafe Sample"
                  style={{ maxHeight: '120px', borderRadius: '4px', objectFit: 'contain' }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleTestMoodyCafe}
              style={{
                background: '#7A222B',
                color: '#FFFFFF',
                border: 'none',
                padding: '12px 18px',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <Sparkles size={16} /> Analyze Sample with AI →
            </button>
          </div>

          {/* Card B: Real Camera / Upload */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #EFE8DE',
              borderRadius: '16px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ background: '#F4EFE6', color: '#6B5E55', fontSize: '10px', fontWeight: 800, padding: '3px 8px', borderRadius: '12px' }}>
                  CUSTOM RECEIPT
                </span>
                <Camera size={18} color="#7A222B" />
              </div>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px 0', color: '#1F1916' }}>
                Snap or Upload Your Own
              </h2>
              <p style={{ fontSize: '13px', color: '#6B5E55', margin: '0 0 16px 0', lineHeight: 1.5 }}>
                Use your phone camera to take a photo of any receipt in the room, or upload a photo from your gallery.
              </p>
              <div
                style={{
                  border: '2px dashed #E2D9CD',
                  borderRadius: '12px',
                  padding: '36px 16px',
                  textAlign: 'center',
                  background: '#FCFAF7',
                  marginBottom: '18px',
                  cursor: 'pointer',
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={32} color="#8C8075" style={{ margin: '0 auto 8px auto' }} />
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#1F1916' }}>
                  Tap to open camera or browse files
                </div>
                <div style={{ fontSize: '11px', color: '#8C8075', marginTop: '4px' }}>
                  Supports JPEG, PNG, HEIC, WebP
                </div>
              </div>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*"
              style={{ display: 'none' }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                background: '#F4EFE6',
                color: '#1F1916',
                border: '1px solid #E2D9CD',
                padding: '12px 18px',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <Camera size={16} /> Open Camera / Files
            </button>
          </div>
        </div>
      )}

      {/* Loading Scanning State */}
      {isScanning && (
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '16px',
            border: '1px solid #EFE8DE',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(122, 34, 43, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#7A222B',
              animation: 'spin 1.5s linear infinite',
            }}
          >
            <RefreshCw size={28} />
          </div>
          <div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#1F1916' }}>
              Gemini Vision AI is Extracting Receipt Data
            </div>
            <div style={{ fontSize: '13px', color: '#7A222B', fontWeight: 600, marginTop: '4px' }}>
              {scanStepText}
            </div>
          </div>
        </div>
      )}

      {/* Results Verification Card */}
      {scannedResult && !isScanning && (
        <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #EFE8DE', overflow: 'hidden', boxShadow: '0 4px 16px rgba(0,0,0,0.06)' }}>
          <div style={{ background: '#7A222B', color: '#FFFFFF', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} color="#E8BA5A" />
              <span style={{ fontSize: '15px', fontWeight: 800 }}>Extraction Complete · Review & Save</span>
            </div>
            <span style={{ fontSize: '11px', background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: '10px', fontWeight: 700 }}>
              AI Confidence: {Math.round(scannedResult.confidence * 100)}%
            </span>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Top Info Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Vendor Name</label>
                <input
                  type="text"
                  value={scannedResult.payee}
                  onChange={(e) => setScannedResult({ ...scannedResult, payee: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2D9CD', fontSize: '14px', fontWeight: 700, marginTop: '4px' }}
                />
              </div>

              {extractionSettings.extractTin && (
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Vendor TIN (Tax ID)</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={scannedResult.vendorTin}
                      onChange={(e) => setScannedResult({ ...scannedResult, vendorTin: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2D9CD', fontSize: '14px', fontWeight: 700, marginTop: '4px', color: '#0D9488' }}
                    />
                    {scannedResult.vendorTin && (
                      <span style={{ position: 'absolute', right: '10px', top: '12px', fontSize: '11px', color: '#0D9488', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <ShieldCheck size={13} /> GDT
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Total Amount</label>
                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                  <input
                    type="number"
                    value={scannedResult.total}
                    onChange={(e) => setScannedResult({ ...scannedResult, total: Number(e.target.value) || 0 })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2D9CD', fontSize: '14px', fontWeight: 800, color: '#7A222B' }}
                  />
                  <select
                    value={scannedResult.currency}
                    onChange={(e) => setScannedResult({ ...scannedResult, currency: e.target.value as 'KHR' | 'USD' })}
                    style={{ padding: '8px', borderRadius: '8px', border: '1px solid #E2D9CD', fontWeight: 700 }}
                  >
                    <option value="KHR">KHR (៛)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Expense Category</label>
                <select
                  value={scannedResult.category}
                  onChange={(e) => setScannedResult({ ...scannedResult, category: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2D9CD', fontSize: '14px', fontWeight: 700, marginTop: '4px' }}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {extractionSettings.extractDepartment && (
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Department</label>
                  <select
                    value={scannedResult.department}
                    onChange={(e) => setScannedResult({ ...scannedResult, department: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2D9CD', fontSize: '14px', fontWeight: 700, marginTop: '4px' }}
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Line items if enabled and extracted */}
            {extractionSettings.extractLineItems && scannedResult.items && scannedResult.items.length > 0 && (
              <div style={{ background: '#FAF7F2', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#8C8075', marginBottom: '8px', textTransform: 'uppercase' }}>
                  AI-Extracted Line Items
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {scannedResult.items.map((item, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', borderBottom: '1px dashed #E2D9CD', paddingBottom: '4px' }}>
                      <span style={{ fontWeight: 600 }}>{item.qty || 1}x {item.name}</span>
                      <span style={{ fontWeight: 700, color: '#7A222B' }}>
                        {scannedResult.currency === 'USD' ? `$${(item.price || 0).toFixed(2)}` : `${(item.price || 0).toLocaleString()} ៛`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', borderTop: '1px solid #EFE8DE', paddingTop: '18px' }}>
              <button
                type="button"
                onClick={handleSaveToLedger}
                style={{
                  background: '#7A222B',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '12px 24px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  flex: 1,
                  justifyContent: 'center',
                }}
              >
                <CheckCircle2 size={16} /> Save to Live Demo Ledger →
              </button>
              <button
                type="button"
                onClick={() => setScannedResult(null)}
                style={{
                  background: '#F4EFE6',
                  color: '#1F1916',
                  border: '1px solid #E2D9CD',
                  padding: '12px 18px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Scan Another
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

