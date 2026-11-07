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

      const ext = data.extracted || data.data || {};

      setScannedResult({
        payee: ext.vendor || ext.merchant_name || 'Scanned Merchant',
        receiptNo: ext.receiptNo || ext.invoice_number || `REC-${Math.floor(1000 + Math.random() * 9000)}`,
        date: ext.date || new Date().toISOString().split('T')[0],
        total: Number(ext.total || ext.total_amount || 0),
        currency: ext.currency === 'USD' ? 'USD' : 'KHR',
        vat: Number(ext.vat || ext.vat_amount || 0),
        vendorTin: (ext.vendorTin && ext.vendorTin !== '—') ? ext.vendorTin : (ext.tax_id || ''),
        category: ext.category || 'General',
        department: ext.department || 'Administration',
        items: ext.items || (ext.note ? [{ name: ext.note, qty: 1, price: Number(ext.total || ext.total_amount || 0) }] : []),
        confidence: ext.confidence ? (ext.confidence > 1 ? ext.confidence / 100 : ext.confidence) : 0.95,
        imageUrl: ext.imageUrl || data.imageUrl || URL.createObjectURL(file),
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
          Upload or take a photo of any receipt to extract vendor, line items, VAT, and totals in real-time.
        </p>
      </div>

      {errorMessage && (
        <div style={{ background: '#FCE8E6', border: '1px solid #F7A8A3', color: '#C5221F', padding: '12px 16px', borderRadius: '10px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={16} /> {errorMessage}
        </div>
      )}

      {/* Single Clean Scanner Card */}
      {!scannedResult && !isScanning && (
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #EFE8DE',
            borderRadius: '16px',
            padding: '36px 28px',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)',
            display: 'flex',
            flexDirection: 'column',
            gap: '24px',
          }}
        >
          <div style={{ textAlign: 'center', maxWidth: '480px', margin: '0 auto' }}>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: '#F8F5EE',
                border: '1px solid #EFE8DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7A222B',
                margin: '0 auto 14px auto',
              }}
            >
              <Camera size={28} />
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 8px 0', color: '#1F1916' }}>
              Snap or Upload Receipt
            </h2>
            <p style={{ fontSize: '14px', color: '#6B5E55', margin: 0, lineHeight: 1.5 }}>
              Use your device camera to take a photo or select an existing receipt image to scan with AI.
            </p>
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed #D5C8B8',
              borderRadius: '14px',
              padding: '48px 20px',
              textAlign: 'center',
              background: '#FCFAF7',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Upload size={38} color="#7A222B" style={{ margin: '0 auto 12px auto' }} />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#1F1916' }}>
              Tap to capture with camera or browse files
            </div>
            <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '6px' }}>
              Supports JPG, PNG, WebP, HEIC
            </div>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
          />

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                background: '#7A222B',
                color: '#FFFFFF',
                border: 'none',
                padding: '14px 28px',
                borderRadius: '10px',
                fontSize: '15px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 14px rgba(122, 34, 43, 0.25)',
                transition: 'all 0.15s ease',
              }}
            >
              <Camera size={18} /> Open Camera / Files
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
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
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
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', fontSize: '14px', fontWeight: 700, marginTop: '4px', color: '#0D9488', outline: 'none' }}
                    />
                    {scannedResult.vendorTin && (
                      <span style={{ position: 'absolute', right: '10px', top: '13px', fontSize: '11px', color: '#0D9488', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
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
                    step="0.01"
                    value={scannedResult.total}
                    onChange={(e) => setScannedResult({ ...scannedResult, total: Number(e.target.value) || 0 })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', fontSize: '14px', fontWeight: 800, color: '#7A222B', outline: 'none' }}
                  />
                  <select
                    value={scannedResult.currency}
                    onChange={(e) => setScannedResult({ ...scannedResult, currency: e.target.value as 'KHR' | 'USD' })}
                    style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontWeight: 700, outline: 'none' }}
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
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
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
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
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

